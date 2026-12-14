import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes,randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import sharp from 'sharp';
import { mediaPartSize } from '../../lib/media-upload';
import { testAccount,testDatabase,seedTestAdmin } from './database';

const listener=createServer().listen(0,'127.0.0.1');
await once(listener,'listening');
const address=listener.address();
assert.ok(address&&typeof address==='object');
await new Promise<void>((resolve)=>listener.close(()=>resolve()));
const origin='http://127.0.0.1:'+address.port;
const secret=randomBytes(32).toString('hex');
const database=await testDatabase();
let frontend:ReturnType<typeof spawn>|undefined;
let closed:Promise<unknown>|undefined;
const logs:string[]=[];
const nodes=['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(address.port)];
async function launch() {
  frontend=spawn(process.execPath,nodes,{
    env:{...process.env,SITE_ORIGIN:origin,RML_RUNTIME:'serverless',CRON_SECRET:secret,
      BOOKING_SMTP_KEY:bookingKey,INTERNAL_API_URL:'http://127.0.0.1:1',NEXT_TELEMETRY_DISABLED:'1'},
    stdio:['ignore','pipe','pipe'],
  });
  closed=once(frontend,'close');
  frontend.stdout?.on('data',(chunk)=>logs.push(String(chunk)));
  frontend.stderr?.on('data',(chunk)=>logs.push(String(chunk)));
  for (let attempt=0;attempt<100;attempt++) {
    if (frontend.exitCode!==null) throw new Error('Next.js stopped before the API was ready.');
    try { if ((await fetch(origin+'/api/health')).ok) return; } catch { /* Wait for the fixture. */ }
    await new Promise((resolve)=>setTimeout(resolve,100));
  }
  throw new Error('Serverless API health was unavailable.');
}
async function stop() {
  if (!frontend) return;
  if (frontend.exitCode===null) frontend.kill('SIGTERM');
  await closed;
  frontend=undefined;
}
let cookie='';
const bookingKey=randomBytes(32).toString('base64');
function call(path:string,method='GET',input?:unknown,extra:Record<string,string>={}) {
  const raw=Buffer.isBuffer(input);
  return fetch(origin+path,{method,redirect:'manual',headers:{
    origin,cookie,...(input===undefined?{}:{'Content-Type':raw?'application/octet-stream':'application/json'}),...extra,
  },...(input===undefined?{}:{body:raw?new Uint8Array(input):JSON.stringify(input)})});
}
async function expected(path:string,status:number,method='GET',input?:unknown,extra?:Record<string,string>) {
  const response=await call(path,method,input,extra);
  if (response.status!==status) assert.fail(`${method} ${path}: ${response.status} (expected ${status}) ${(await response.text()).slice(0,200)}`);
  return response;
}
async function parts(file:Buffer,kind:'image'|'video',name:string) {
  const {id}=await (await expected('/api/admin/media/uploads',201,'POST',{kind,name,size:file.length})).json();
  await expected('/api/media/'+id,404);
  for(let offset=0;offset<file.length;offset+=mediaPartSize) {
    await expected(`/api/admin/media/uploads/${id}/parts/${offset/mediaPartSize}`,204,'PUT',file.subarray(offset,offset+mediaPartSize));
  }
  const complete=await (await expected(`/api/admin/media/uploads/${id}/finish`,201,'POST')).json();
  assert.deepEqual(complete,{id,url:'/api/media/'+id});
  assert.deepEqual(await (await expected(`/api/admin/media/uploads/${id}/finish`,201,'POST')).json(),complete);
  return complete as {id:string;url:string};
}
try {
  const { migrateDatabase }=await import('../../server/migrations');
  const { rows }=await import('../../server/db');
  await migrateDatabase();
  if (process.env.DB_DIALECT==='tidb'||process.env.DB_SSL==='true'||process.env.DB_SSL_CA) {
    const [tls]=await rows<{Value:string}>("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
    assert.ok(tls?.Value,'The database session must negotiate TLS.');
  }
  await seedTestAdmin();
  await launch();
  for (const path of ['/','/about','/blog','/contact','/google-ads','/facebook-ads-2','/web-analytics','/admin','/contact/confirm-email','/contact/booking-confirmed']) {
    const html=await (await expected(path,200)).text();
    assert.match(html,/<html[ >]/,path);
  }
  await expected('/preview',404);
  await expected('/api/admin/content',401);
  await expected('/api/tasks/email',401);
  await expected('/api/tasks/maintenance',204,'GET',undefined,{authorization:'Bearer '+secret});
  const login=await expected('/api/admin/login',200,'POST',testAccount);
  cookie=login.headers.get('set-cookie')?.split(';')[0]||'';
  assert.match(cookie,/^rml_session=/);
  assert.match(login.headers.get('set-cookie')||'',/HttpOnly/i);
  for (const path of ['/api/admin/me','/api/admin/booking-email','/api/admin/enquiries','/api/admin/security/summary',
    '/api/admin/analytics','/api/admin/media','/admin/canvas','/preview']) await expected(path,200);
  await expected('/api/admin/entry',403,'PATCH',{entry:'another-login'},{origin:'https://different.example'});

  const original=await (await expected('/api/admin/content',200)).json();
  const site=original.site;
  const slug='serverless-smoke-article';
  assert.ok(site.blog.posts.length);
  site.blog.posts.push({...site.blog.posts[0],id:randomUUID(),slug,title:'Serverless smoke article',sample:false,status:'published'});
  site.servicePages['google-ads'].offerings[0].title='Serverless smoke offering';
  const published=await (await expected('/api/admin/publish',200,'POST',{version:original.version,site})).json();
  assert.equal(published.site.servicePages['google-ads'].offerings[0].title,'Serverless smoke offering');
  assert.ok(published.site.blog.posts.some((post:{slug:string})=>post.slug===slug));
  const {items}=await (await expected('/api/admin/revisions',200)).json();
  assert.ok(items.length>0);
  const edited=published.site;
  edited.blog.posts.find((post:{slug:string})=>post.slug===slug).title='Updated smoke article';
  const revised=await (await expected('/api/admin/content',200,'PUT',{version:published.version,site:edited})).json();
  assert.ok(revised.site.blog.posts.some((post:{title:string})=>post.title==='Updated smoke article'));
  revised.site.blog.posts=revised.site.blog.posts.filter((post:{slug:string})=>post.slug!==slug);
  await expected('/api/admin/publish',200,'POST',{version:revised.version,site:revised.site});

  const image=await sharp(randomBytes(1330*1330*3),{raw:{width:1330,height:1330,channels:3}}).png().toBuffer();
  assert.ok(image.length>4*1024*1024);
  const imageFile=await parts(image,'image','serverless-image.png');
  const optimized=await expected(imageFile.url,200);
  assert.equal(optimized.headers.get('content-type'),'image/webp');
  assert.equal((await sharp(Buffer.from(await optimized.arrayBuffer())).metadata()).width,1330);
  const video=Buffer.alloc(mediaPartSize*3+257,0x4f);
  video.write('ftyp',4);
  const videoFile=await parts(video,'video','serverless-video.mp4');
  const range=await expected(videoFile.url,206,'GET',undefined,{range:`bytes=${mediaPartSize-10}-${mediaPartSize+33}`});
  assert.deepEqual(Buffer.from(await range.arrayBuffer()),video.subarray(mediaPartSize-10,mediaPartSize+34));
  const full=await expected(videoFile.url,200);
  assert.equal(full.headers.get('content-type'),'video/mp4');
  assert.deepEqual(Buffer.from(await full.arrayBuffer()),video);
  await expected(videoFile.url,304,'GET',undefined,{'if-none-match':full.headers.get('etag')!});
  await expected('/api/admin/media/'+imageFile.id,204,'PATCH',{archived:true});
  await expected(imageFile.url,200);
  await expected('/api/admin/media/'+imageFile.id,204,'PATCH',{archived:false});

  const data={id:randomUUID(),name:'Fixture contact',email:'fixture@example.test',website:'',service:'Google Ads',goal:'Leads'};
  await expected('/api/enquiries',202,'POST',data);
  const {slots}=await (await expected('/api/consultations',200)).json();
  await expected('/api/consultations',202,'POST',{...data,id:randomUUID(),phone:'+12025550128',slot:slots[0],channels:['Google Ads'],
    visitorTimeZone:'Asia/Dhaka',answers:{'business-goal':['Leads'],'monthly-budget':'$1K–$5K','decision-maker':'Yes'}});
  await expected('/api/tasks/email',204,'POST',undefined,{authorization:'Bearer '+secret,origin:''});
  const [buckets]=await rows<{count:number}>('SELECT COUNT(*) AS count FROM function_rate_limits');
  assert.ok(Number(buckets.count)>0);

  await stop();
  await launch();
  await expected('/api/admin/me',200);
  const persisted=await expected(videoFile.url,200);
  assert.deepEqual(Buffer.from(await persisted.arrayBuffer()),video);
  await expected('/api/admin/logout',204,'POST');
  cookie='';
  await expected('/api/admin/me',401);
  assert.ok(!logs.some((line)=>/Error:|API request failed|ValidationError/.test(line)),logs.join(''));
  console.log('Built serverless-mode smoke passed. Express routes, media, scheduling, authorization and persistence worked with the loopback API disabled.');
} catch(error) {
  console.error(logs.join(''));
  throw error;
} finally {
  try { await stop(); } finally { await database.dispose(); }
}
