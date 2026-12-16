import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer as smtpServer } from 'node:net';
import { once } from 'node:events';
import sharp from 'sharp';
import type { Site } from '../../lib/site';
import { newBlogPost } from '../../lib/blog';
import { testAccount, seedTestAdmin, testDatabase } from './database';

type Draft = { site: Site; version: number; changed: boolean };
const waitFor = async (check: () => Promise<boolean>, timeout = 12000) => {
  const end = Date.now() + timeout;
  while (!await check()) {
    if (Date.now() >= end) throw new Error('Timed out waiting for test worker.');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};

test('database-backed API regressions in a disposable schema', { timeout: 90000 }, async (t) => {
  process.env.SITE_ORIGIN = 'http://localhost:3000';
  process.env.TRUSTED_CLIENT_IP_HEADER = 'x-real-ip';
  // Never send test notifications to a configured external relay.
  for (const key of ['SMTP_HOST','SMTP_USER','SMTP_PASSWORD','SMTP_FROM','RESEND_API_KEY','RESEND_FROM','RESEND_WEBHOOK_SECRET']) delete process.env[key];
  const database = await testDatabase();
  let server: import('node:http').Server | undefined;
  t.after(async () => {
    try {
      if (server) await new Promise<void>((resolve, reject) => server!.close((error) => error ? reject(error) : resolve()));
    } finally { await database.dispose(); }
  });
  const { migrateDatabase, loadMigrations } = await import('../../server/migrations');
  const { rows, execute } = await import('../../server/db');
  const migrations = await loadMigrations();
  await migrateDatabase({migrations:migrations.slice(0,1)});
  await seedTestAdmin();
  const { createApp } = await import('../../server/app');
  server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const request = (path: string, method = 'GET', data?: unknown, cookie = '', extra: Record<string, string> = {}) => fetch(base + path, {
    method, headers: { origin: process.env.SITE_ORIGIN!, ...(cookie ? { cookie } : {}),
      ...(data !== undefined ? { 'content-type': 'application/json' } : {}), ...extra },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  });
  const login = async (email: string, password = testAccount.password) => {
    const response = await request('/api/admin/login', 'POST', { email, password });
    assert.equal(response.status, 200);
    const header = response.headers.get('set-cookie')!;
    assert.match(header, /HttpOnly/i);
    assert.match(header, /SameSite=Strict/i);
    return header.split(';')[0];
  };
  let admin = '';
  let editor = '', analyst = '', editorId = 0;
  let draft: Draft;
  let bookingId = '';

  await t.test('migration replay preserves content and serializes concurrent startup', async () => {
    await execute('UPDATE site_state SET version=7 WHERE id=1');
    const before = await rows('SELECT draft,published,version FROM site_state WHERE id=1');
    // Mimic an existing installation with tables/content but no migration ledger.
    await execute('DELETE FROM schema_migrations');
    const applied = await Promise.all([migrateDatabase(), migrateDatabase()]);
    assert.deepEqual(applied.flat(), migrations.map(({version})=>version));
    assert.deepEqual(await rows('SELECT draft,published,version FROM site_state WHERE id=1'), before);
    const records = await rows<{ count: number }>('SELECT COUNT(*) AS count FROM schema_migrations');
    assert.equal(Number(records[0].count), migrations.length);
  });

  admin = await login(testAccount.email);
  await t.test('health, origin enforcement, authentication and isolated client rate limits', async () => {
    assert.equal((await request('/api/health')).status, 200);
    assert.equal((await request('/api/admin/content')).status, 401);
    assert.equal((await request('/api/admin/logout', 'POST', undefined, admin, { origin: 'https://outside.example' })).status, 403);
    const one = await request('/api/consultations', 'GET', undefined, '', { 'x-forwarded-for': '198.51.100.11' });
    const two = await request('/api/consultations', 'GET', undefined, '', { 'x-forwarded-for': '198.51.100.22' });
    assert.match(one.headers.get('ratelimit')!, /r=119/);
    assert.match(two.headers.get('ratelimit')!, /r=119/);
  });

  await t.test('team roles enforce content, publish and enquiry permissions', async () => {
    for (const role of ['editor', 'analyst']) {
      const response = await request('/api/admin/team', 'POST', { name: `Test ${role}`, email: `${role}@example.test`, role, password: testAccount.password }, admin);
      assert.equal(response.status, 201);
      if (role === 'editor') editorId = (await response.json()).id;
    }
    editor = await login('editor@example.test'); analyst = await login('analyst@example.test');
    assert.equal((await request('/api/admin/content', 'GET', undefined, editor)).status, 200);
    assert.equal((await request('/api/admin/content', 'GET', undefined, analyst)).status, 403);
    assert.equal((await request('/api/admin/enquiries', 'GET', undefined, analyst)).status, 200);
    assert.equal((await request('/api/admin/team', 'GET', undefined, editor)).status, 403);
    draft = await (await request('/api/admin/content', 'GET', undefined, admin)).json();
    assert.equal((await request('/api/admin/publish', 'POST', { version: draft.version }, editor)).status, 403);
    const changed = structuredClone(draft.site); changed.tracking.analytics = true;
    assert.equal((await request('/api/admin/content', 'PUT', { version: draft.version, site: changed }, editor)).status, 403);
  });

  await t.test('draft isolation, concurrent save protection, publication and revisions', async () => {
    const published = (await (await request('/api/site')).json()).site;
    const site = structuredClone(draft.site); site.seo.title = 'Regression first publication';
    const saves = await Promise.all([request('/api/admin/content', 'PUT', { version: draft.version, site }, admin), request('/api/admin/content', 'PUT', { version: draft.version, site }, admin)]);
    assert.deepEqual(saves.map((response) => response.status).sort(), [200, 409]);
    assert.equal((await (await request('/api/site')).json()).site.seo.title, published.seo.title);
    assert.equal((await request('/api/admin/publish', 'POST', { version: draft.version }, admin)).status, 409);
    draft = await (await request('/api/admin/content', 'GET', undefined, admin)).json();
    draft = await (await request('/api/admin/publish', 'POST', { version: draft.version }, admin)).json();
    assert.equal((await (await request('/api/site')).json()).site.seo.title, site.seo.title);
    const revision = (await (await request('/api/admin/revisions', 'GET', undefined, admin)).json()).items[0].id;
    const second = structuredClone(site); second.seo.title = 'Regression second publication';
    draft = await (await request('/api/admin/publish', 'POST', { version: draft.version, site: second }, admin)).json();
    assert.equal((await request(`/api/admin/revisions/${revision}/restore`, 'POST', { version: draft.version }, admin)).status, 200);
    draft = await (await request('/api/admin/content', 'GET', undefined, admin)).json();
    assert.equal(draft.site.seo.title, site.seo.title);
    assert.equal((await (await request('/api/site')).json()).site.seo.title, second.seo.title);
  });

  await t.test('custom Publish access is applied and revoked for an existing session', async () => {
    const patch = (permissions: string[]) => request(`/api/admin/team/${editorId}`, 'PATCH', { name: 'Test editor', role: 'editor', active: true, permissions }, admin);
    assert.equal((await patch(['content', 'appearance', 'seo', 'publish'])).status, 204);
    assert.equal((await request('/api/admin/publish', 'POST', { version: draft.version }, editor)).status, 200);
    draft = await (await request('/api/admin/content', 'GET', undefined, admin)).json();
    assert.equal((await patch(['content', 'appearance', 'seo'])).status, 204);
    assert.equal((await request('/api/admin/publish', 'POST', { version: draft.version }, editor)).status, 403);
  });

  await t.test('About, Case Studies, reviews, footer and social content respect permissions and draft publication', async () => {
    const cookies: Record<string,string>={};
    for (const permission of ['content','seo']) {
      const email=permission+'-only@example.test';
      assert.equal((await request('/api/admin/team','POST',{name:permission+' only',email,role:'editor',password:testAccount.password,permissions:[permission]},admin)).status,201);
      cookies[permission]=await login(email);
    }
    draft=await (await request('/api/admin/content','GET',undefined,admin)).json();
    const site=structuredClone(draft.site);
    site.aboutPage.title='Published About regression';
    site.aboutPage.homeLinkLabel='Read my full story';
    site.caseStudiesPage.title='Case Studies draft regression';
    site.caseStudiesPage.studies[0].visible=false;
    site.caseStudiesPage.studies[1].images=[
      {id:'case-second-image',image:'/assets/service/google-case-480.webp',alt:'Campaign detail',caption:'Second image',fullImage:'',viewLabel:''},
      ...site.caseStudiesPage.studies[1].images,
    ];
    site.reviews.title='Client feedback regression';
    site.reviews.items[0]={...site.reviews.items[0],quote:'Real feedback supplied for a disposable test.',name:'Test client',sample:false,rating:4};
    site.fields['n4.0.0.0.1.t0']='Shared footer updated';
    site.contactPage.socials.facebook='https://facebook.com/regression';
    const previous=(await (await request('/api/site')).json()).site;
    const saved=await request('/api/admin/content','PUT',{version:draft.version,site},cookies.content);
    assert.equal(saved.status,200); draft=await saved.json();
    assert.equal((await (await request('/api/site')).json()).site.aboutPage.title,previous.aboutPage.title);
    assert.equal((await (await request('/api/site')).json()).site.reviews.title,previous.reviews.title);
    assert.deepEqual((await (await request('/api/site')).json()).site.caseStudiesPage,previous.caseStudiesPage);
    const metadata=structuredClone(draft.site); metadata.aboutPage.seo.title='About metadata regression';
    assert.equal((await request('/api/admin/content','PUT',{version:draft.version,site:metadata},cookies.content)).status,403);
    const caseMetadata=structuredClone(draft.site); caseMetadata.caseStudiesPage.seo.index=false;
    assert.equal((await request('/api/admin/content','PUT',{version:draft.version,site:caseMetadata},cookies.content)).status,403);
    const forbidden=structuredClone(draft.site); forbidden.aboutPage.storyBody='Unauthorized body';
    assert.equal((await request('/api/admin/content','PUT',{version:draft.version,site:forbidden},cookies.seo)).status,403);
    const forbiddenReview=structuredClone(draft.site); forbiddenReview.reviews.title='Unauthorized review edit';
    assert.equal((await request('/api/admin/content','PUT',{version:draft.version,site:forbiddenReview},cookies.seo)).status,403);
    const forbiddenCase=structuredClone(draft.site); forbiddenCase.caseStudiesPage.studies[1].images.reverse();
    assert.equal((await request('/api/admin/content','PUT',{version:draft.version,site:forbiddenCase},cookies.seo)).status,403);
    metadata.caseStudiesPage.seo.index=false;
    const savedSeo=await request('/api/admin/content','PUT',{version:draft.version,site:metadata},cookies.seo);
    assert.equal(savedSeo.status,200); draft=await savedSeo.json();
    assert.equal((await request('/api/admin/publish','POST',{version:draft.version},admin)).status,200);
    const published=(await (await request('/api/site')).json()).site;
    assert.equal(published.aboutPage.title,site.aboutPage.title);
    assert.equal(published.aboutPage.seo.title,metadata.aboutPage.seo.title);
    assert.deepEqual(published.caseStudiesPage,metadata.caseStudiesPage);
    assert.deepEqual(published.reviews,site.reviews);
    assert.equal(published.fields['n4.0.0.0.1.t0'],'Shared footer updated');
    assert.equal(published.contactPage.socials.facebook,'https://facebook.com/regression');
  });

  const lead = () => ({ id: randomUUID(), name: 'Regression Visitor', email: 'visitor@example.test', website: 'https://example.test', service: 'Google Ads', goal: 'Local regression only' });
  await t.test('enquiry validation and duplicate requests do not create duplicate email jobs', async () => {
    assert.equal((await request('/api/admin/enquiry-email', 'PUT', { recipient: 'receiver@example.test', enabled: true }, admin)).status, 200);
    const value = lead();
    assert.equal((await request('/api/enquiries', 'POST', { ...value, name: 'A' })).status, 400);
    assert.equal((await request('/api/enquiries', 'POST', { ...value, honey: 'bot' })).status, 202);
    assert.equal((await rows<{ count: number }>('SELECT COUNT(*) AS count FROM enquiries'))[0].count, 0);
    for (let attempt = 0; attempt < 2; attempt++) assert.equal((await request('/api/enquiries', 'POST', value)).status, 202);
    assert.equal((await rows<{ count: number }>('SELECT COUNT(*) AS count FROM enquiries'))[0].count, 1);
    assert.equal((await rows<{ count: number }>('SELECT COUNT(*) AS count FROM enquiry_email_jobs'))[0].count, 1);
  });

  await t.test('SMTP worker retries a temporary failure and delivers to a local relay', async () => {
    let rejected = false, delivered = 0;
    const relay = smtpServer((socket) => {
      socket.setEncoding('utf8'); socket.write('220 localhost test relay\r\n');
      let buffer = '', data = false;
      socket.on('data', (chunk) => {
        buffer += chunk;
        while (buffer.includes('\r\n')) {
          if (data) {
            const end = buffer.indexOf('\r\n.\r\n'); if (end < 0) return;
            buffer = buffer.slice(end + 5); data = false; delivered++; socket.write('250 queued\r\n'); continue;
          }
          const end = buffer.indexOf('\r\n'), line = buffer.slice(0, end); buffer = buffer.slice(end + 2);
          if (/^(EHLO|HELO)/.test(line)) socket.write('250 localhost\r\n');
          else if (/^MAIL/.test(line) && !rejected) { rejected = true; socket.write('451 retry shortly\r\n'); }
          else if (/^DATA/.test(line)) { data = true; socket.write('354 end with dot\r\n'); }
          else if (/^QUIT/.test(line)) socket.end('221 bye\r\n');
          else socket.write('250 ok\r\n');
        }
      });
    }).listen(0, '127.0.0.1');
    await once(relay, 'listening');
    const relayAddress = relay.address(); assert.ok(relayAddress && typeof relayAddress !== 'string');
    Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(relayAddress.port), SMTP_FROM: 'sender@example.test', SMTP_SECURE: 'false', SMTP_REQUIRE_TLS: 'false' });
    const { startEnquiryEmailDelivery } = await import('../../server/enquiry-email');
    const stop = startEnquiryEmailDelivery();
    try {
      await waitFor(async () => {
        const [job] = await rows<{ attempts: number; seconds: number }>('SELECT attempts,TIMESTAMPDIFF(SECOND,UTC_TIMESTAMP(),next_attempt) AS seconds FROM enquiry_email_jobs');
        return rejected && job.attempts === 1 && job.seconds <= 40;
      });
      await execute('UPDATE enquiry_email_jobs SET next_attempt=UTC_TIMESTAMP() WHERE delivered_at IS NULL');
      await waitFor(async () => !!(await rows<{ delivered_at: Date | null }>('SELECT delivered_at FROM enquiry_email_jobs'))[0].delivered_at);
      assert.equal(delivered, 1); assert.equal(rejected, true);
      assert.equal((await rows<{ attempts: number }>('SELECT attempts FROM enquiry_email_jobs'))[0].attempts, 2);
    } finally { await stop(); await new Promise<void>((resolve) => relay.close(() => resolve())); }
  });

  await t.test('concurrent booking reserves one slot and retry is idempotent', async () => {
    const slots = (await (await request('/api/consultations')).json()).slots;
    assert.ok(slots.length > 0);
    const attempts = [lead(), lead()].map((value) => ({ ...value, channels: ['Google Ads'], phone: '+12025550128', slot: slots[0], visitorTimeZone:'America/New_York', answers:{'business-goal':['Sales'],'monthly-budget':'$1K–$5K','decision-maker':'Yes'} }));
    const results = await Promise.all(attempts.map((value) => request('/api/consultations', 'POST', value)));
    assert.deepEqual(results.map((response) => response.status).sort(), [202, 409]);
    const winner = attempts[results.findIndex((response) => response.status === 202)]; bookingId = winner.id;
    assert.equal((await request('/api/consultations', 'POST', winner)).status, 202);
    assert.equal((await rows<{ count: number }>('SELECT COUNT(*) AS count FROM consultation_requests'))[0].count, 1);
    assert.ok(!(await (await request('/api/consultations')).json()).slots.includes(slots[0]));
    assert.equal((await request(`/api/admin/enquiries/${bookingId}/release-slot`, 'POST', undefined, analyst)).status, 204);
    assert.ok((await (await request('/api/consultations')).json()).slots.includes(slots[0]));
  });

  await t.test('enquiry status, safe CSV export and deletion obey permissions', async () => {
    assert.equal((await request(`/api/admin/enquiries/${bookingId}`, 'PATCH', { status: 'qualified' }, analyst)).status, 204);
    const value = { ...lead(), name: '=Regression CSV' };
    assert.equal((await request('/api/enquiries', 'POST', value)).status, 202);
    const csv = await request('/api/admin/leads.csv', 'GET', undefined, analyst);
    assert.equal(csv.status, 200); assert.match(await csv.text(), /"'=Regression CSV"/);
    assert.equal((await request(`/api/admin/enquiries/${bookingId}`, 'DELETE', undefined, analyst)).status, 403);
    assert.equal((await request(`/api/admin/enquiries/${bookingId}`, 'DELETE', undefined, admin)).status, 204);
  });

  await t.test('media upload, optimization, archiving and existing public URL remain functional', async () => {
    const image = await sharp({ create: { width: 8, height: 6, channels: 3, background: '#447799' } }).png().toBuffer();
    const upload = await fetch(base + '/api/admin/media?name=Regression', { method: 'POST', headers: { cookie: admin, origin: process.env.SITE_ORIGIN!, 'content-type': 'image/png' }, body: image });
    assert.equal(upload.status, 201); const media = await upload.json();
    const response = await request(media.url); assert.equal(response.status, 200);
    const metadata = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
    assert.equal(metadata.format, 'webp'); assert.equal(metadata.width, 8);
    assert.equal((await request(`/api/admin/media/${media.id}`, 'PATCH', { archived: true }, admin)).status, 204);
    assert.equal((await request(media.url)).status, 200);
    assert.equal((await request(`/api/admin/media/${media.id}`, 'PATCH', { archived: false }, admin)).status, 204);
  });

  await t.test('published analytics settings, reports and admin entry still work', async () => {
    const contentOnly=await login('content-only@example.test');
    const seoOnly=await login('seo-only@example.test');
    draft = await (await request('/api/admin/content', 'GET', undefined, admin)).json();
    const site:Site=structuredClone(draft.site);
    assert.equal(site.blog.posts.filter((post)=>post.sample).length,6);
    const baselinePosts=site.blog.posts.length;
    site.blog.posts.push({...newBlogPost(),slug:'analytics-regression',title:'Analytics regression',excerpt:'Test article.',body:'Full test article.',published:true,
      bodyRich:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'Full test article.',marks:[
        {type:'bold'},{type:'textStyle',attrs:{color:'#d01752'}},
      ]}]}]}});
    const saved=await request('/api/admin/content','PUT',{version:draft.version,site},contentOnly);
    assert.equal(saved.status,200);
    draft=await saved.json();
    assert.equal((await (await request('/api/site')).json()).site.blog.posts.length,baselinePosts);
    const metadata:Site=structuredClone(draft.site);
    const added=metadata.blog.posts.find((post)=>post.slug==='analytics-regression')!;
    const reloaded:Draft=await (await request('/api/admin/content','GET',undefined,contentOnly)).json();
    assert.deepEqual(reloaded.site.blog.posts.find((post)=>post.slug===added.slug)?.bodyRich,added.bodyRich);
    assert.ok(added.bodyRich);
    added.seo.title='Per-post metadata';
    assert.equal((await request('/api/admin/content','PUT',{version:draft.version,site:metadata},contentOnly)).status,403);
    const savedSeo=await request('/api/admin/content','PUT',{version:draft.version,site:metadata},seoOnly);
    assert.equal(savedSeo.status,200);
    draft=await savedSeo.json();
    metadata.tracking.analytics=false;
    metadata.tracking.pageViews=true;
    assert.equal((await request('/api/admin/publish', 'POST', {version:draft.version,site:metadata}, admin)).status,200);
    const publishedBlog:Site['blog']=(await (await request('/api/site')).json()).site.blog;
    assert.equal(publishedBlog.posts.find((post)=>post.slug===added.slug)?.seo.title,'Per-post metadata');
    assert.deepEqual(publishedBlog.posts.find((post)=>post.slug===added.slug)?.bodyRich,added.bodyRich);
    const viewId=randomUUID();
    for (const context of ['contact','contact','blog','blog/analytics-regression']) {
      assert.equal((await request('/api/track', 'POST', {event:'page_view',context,campaign:'regression',viewId:context==='contact'?viewId:randomUUID()})).status,204);
    }
    assert.equal((await request('/api/track','POST',{event:'page_view',context:'missing-page',viewId:randomUUID()})).status,400);
    const report = await (await request('/api/admin/analytics', 'GET', undefined, analyst)).json();
    assert.equal(Number(report.totals.find((row: { event: string }) => row.event === 'page_view').count), 3);
    assert.equal(report.pages.find((row:{page:string})=>row.page==='contact').count,1);
    assert.equal(report.pages.find((row:{page:string})=>row.page==='blog').count,1);
    assert.equal(report.pages.find((row:{page:string})=>row.page==='blog/analytics-regression').count,1);
    assert.equal(report.pages.find((row:{page:string})=>row.page==='about').count,0);
    assert.deepEqual(report.countries,[]);
    assert.equal((await request('/api/admin/entry', 'PATCH', { entry: 'review-console' }, admin)).status, 200);
    assert.equal((await request('/internal/admin-entry/review-console')).status, 204);
    assert.equal((await request('/internal/admin-entry/admin')).status, 404);
  });

  await t.test('Related work with an image and bare link publishes immediately without a description',async()=>{
    const draft:Draft=await (await request('/api/admin/content','GET',undefined,admin)).json();
    const slug='google-ads';
    const item={title:'Published work sample',body:'',image:'/assets/images/logo.png',alt:'Sample image',href:'www.example.test/work'};
    const site=structuredClone(draft.site);
    site.servicePages[slug].examples.push(item);
    const saved=await request('/api/admin/content','PUT',{version:draft.version,site},admin);
    assert.equal(saved.status,200,await saved.clone().text().then((value)=>value.slice(0,240)));
    const current:Draft=await saved.json();
    const published=await request('/api/admin/publish','POST',{version:current.version},admin);
    assert.equal(published.status,200);
    const payload:{site:Site}=await (await request('/api/site')).json();
    assert.deepEqual(payload.site.servicePages[slug].examples.at(-1),{...item,href:'https://www.example.test/work'});
  });

  await t.test('offering image upload, replacement and removal publish to the selected service only',async()=>{
    const original:Draft=await (await request('/api/admin/content','GET',undefined,admin)).json();
    const site=structuredClone(original.site);
    const other=structuredClone(site.servicePages['google-ads'].offerings);
    async function upload(name:string) {
      const image=await sharp({create:{width:32,height:20,channels:3,background:'#355ec1'}}).png().toBuffer();
      const result=await fetch(base+'/api/admin/media?name='+name,{
        method:'POST',headers:{cookie:admin,origin:process.env.SITE_ORIGIN!,'content-type':'image/png'},body:image,
      });
      assert.equal(result.status,201);
      return (await result.json()).url as string;
    }
    const first=await upload('first-offering');
    const second=await upload('replacement-offering');
    let version=original.version;
    for(const image of [first,second,'']){
      const entry=site.servicePages['facebook-ads-2'].offerings[0];
      site.servicePages['facebook-ads-2'].offerings[0]={...entry,image,alt:image?'Campaign planning screenshot':'',visible:image!==second};
      const saved=await request('/api/admin/content','PUT',{version,site},admin);
      assert.equal(saved.status,200);
      const publishing=await request('/api/admin/publish','POST',{version:(await saved.json()).version},admin);
      assert.equal(publishing.status,200);
      version=(await publishing.json()).version;
      const live:{site:Site}=await (await request('/api/site')).json();
      assert.equal(live.site.servicePages['facebook-ads-2'].offerings[0].image,image);
      assert.equal(live.site.servicePages['facebook-ads-2'].offerings[0].visible,image!==second);
      assert.deepEqual(live.site.servicePages['google-ads'].offerings,other);
    }
  });

  await t.test('a legacy About login address falls back safely without rewriting saved settings', async () => {
    assert.equal((await request('/api/admin/entry', 'PATCH', { entry: 'about' }, admin)).status, 400);
    await execute('UPDATE admin_settings SET login_slug=? WHERE id=1', ['about']);
    try {
      assert.equal((await request('/internal/admin-entry/about')).status, 404);
      assert.equal((await request('/internal/admin-entry/admin')).status, 204);
      const entry = await request('/api/admin/entry', 'GET', undefined, admin);
      assert.equal(entry.status, 200);
      assert.equal((await entry.json()).entry, 'admin');
      const [saved] = await rows<{ login_slug: string }>('SELECT login_slug FROM admin_settings WHERE id=1');
      assert.equal(saved.login_slug, 'about');
      assert.equal((await request('/api/admin/me', 'GET', undefined, admin)).status, 200);
      assert.equal((await request('/api/admin/entry', 'GET', undefined, analyst)).status, 403);
    } finally {
      await execute('UPDATE admin_settings SET login_slug=? WHERE id=1', ['review-console']);
    }
  });

  await t.test('password change invalidates sessions and accepts only the new password', async () => {
    const next = 'Changed local regression password 5678';
    assert.equal((await request('/api/admin/password', 'POST', { current: testAccount.password, next }, admin)).status, 204);
    assert.equal((await request('/api/admin/me', 'GET', undefined, admin)).status, 401);
    assert.equal((await request('/api/admin/login', 'POST', testAccount)).status, 401);
    admin = await login(testAccount.email, next);
    assert.equal((await request('/api/admin/me', 'GET', undefined, admin)).status, 200);
  });

  await t.test('real ALTER migrations run once and partial DDL cannot retry silently', async () => {
    const baseline = migrations;
    const upgrade = { version: baseline.at(-1)!.version+1, name: 'regression_column', sql: 'ALTER TABLE media_links ADD COLUMN regression_note VARCHAR(80) NULL;' };
    assert.deepEqual(await migrateDatabase({ migrations: [...baseline, upgrade] }), [upgrade.version]);
    assert.deepEqual(await migrateDatabase({ migrations: [...baseline, upgrade] }), []);
    const columns = await rows<{ Field: string }>('SHOW COLUMNS FROM media_links');
    assert.ok(columns.some((column) => column.Field === 'regression_note'));
    await assert.rejects(migrateDatabase({ migrations: [...baseline, { ...upgrade, sql: 'SELECT 1;' }] }), /differs from the database history/);
    const interrupted = { version: upgrade.version+1, name: 'regression_partial', sql: 'ALTER TABLE media_links ADD COLUMN regression_partial INT NULL; SELECT * FROM regression_missing_table;' };
    await assert.rejects(migrateDatabase({ migrations: [...baseline, upgrade, interrupted] }), new RegExp(`Migration ${interrupted.version} failed`));
    await assert.rejects(migrateDatabase({ migrations: [...baseline, upgrade, interrupted] }), /interrupted or failed/);
    const [record] = await rows<{ applied_at: Date | null }>('SELECT applied_at FROM schema_migrations WHERE version=?',[interrupted.version]);
    assert.equal(record.applied_at, null);
  });
});
