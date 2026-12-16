import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import cookieParser from 'cookie-parser';
import express, { type ErrorRequestHandler, type Request } from 'express';
import helmet from 'helmet';
import { z, ZodError } from 'zod';
import { eventSchema, leadSchema, leadStates, roles, siteSchema, withSiteDefaults, type Site, type User } from '../lib/site';
import { blogContent, blogSeo, publishedBlogPosts } from '../lib/blog';
import { serviceSlugs } from '../lib/service-model';
import { caseStudiesKey } from '../lib/case-studies';
import { can, draftPermissions, editPermissions, effectivePermissions, permissionLabels, permissions, type Permission } from '../lib/permissions';
import { editableImage, originUrl } from '../lib/urls';
import { adminEntrySchema, resolveAdminEntry } from '../lib/admin-entry';
import { bookingAnswersSchema, bookingTimeZone, snapshotBookingAnswers, validBookingPhone, visitorTimeZoneSchema, type BookingAnswer } from '../lib/contact';
import { mediaUploadRouter,serveMedia } from './media';
import { HttpError } from './http-error';
import { functionRuntime, siteOrigin, vercelRuntime } from '../lib/deployment';
import { readState,published,invalidatePublished } from './site-state';
import { consultationSlots, mysqlSlot } from './booking';
import { bookingEmailRouter, bookingEmailRouting, managedEmailStatus } from './booking-email-settings';
import { enqueueBookingNotification } from './booking-email-delivery';
import type { BookingSmtp } from './managed-smtp';
import { enquiryEmailSchema, enquiryEmailStatus, enqueueEnquiryEmail, recordResendDelivery } from './enquiry-email';
import {
  gmailAddressSchema, gmailAppPasswordSchema, gmailEncryptionConfigured, gmailMailboxStatus, saveEnquiryMailbox,
  sealGmailAppPassword, type GmailMailbox,
} from './gmail-mailbox';
import { gmailTransport } from './gmail-smtp';
import { confirmationConfigured, confirmationRequestSchema, confirmationStatusSql, confirmationTokenSchema,
  enqueueBookingConfirmation, enqueueContactConfirmation, enquiryConfirmation, recordConfirmationDelivery, resendContactConfirmation, verifyContactConfirmation } from './contact-confirmation';
import type { ContactConfirmation, ContactConfirmationStatus } from '../lib/contact-confirmation';
import { resendEventSchema,resendEventTypes,resendWebhookKey,verifyResendSignature } from './resend';
import { gpsLocationSchema } from '../lib/location';
import { customerLocationListing, saveCustomerLocation, submissionLocation, visitCountry } from './customer-location';
import { audit, execute, jsonFromDb, rows, transaction } from './db';
import { passwordHash } from './password';
import { accessFor, allow, auth, limit, requirePermission, sameOrigin, signOut, type UserRow } from './security';
import { adminEmailSchema, mountAdminLogin, mountAdminProtection } from './admin-auth';
import { clientIp } from './client-address';
import { securityOperationsStatus } from './security-operations';
import { emitSecurityEvent, enforceBlockedIp, recordDatabaseFailure, securityRequestMonitor, securityRouter } from './security-monitor';

type State = { draft: Site | string; published: Site | string; version: number; published_at: Date | null };
type Lead = { id: string; name: string; email: string; website: string; service: string; goal: string; status: string; created_at: Date;
  phone: string | null; channels: string[] | string | null; slot_at: Date | null; visitor_timezone:string|null; answers:BookingAnswer[]|string|null };
type LeadLocation = Pick<import('../lib/location').ApproximateLocation,'city'|'region'|'country'|'countryCode'>;

const accessSchema = z.array(z.custom<Permission>((value) => typeof value === 'string' && Object.hasOwn(permissionLabels, value)))
  .max(permissions.length).nullable().optional();
const userSchema = z.object({
  email: adminEmailSchema, name: z.string().trim().min(1).max(120), role: z.enum(roles),
  password: z.string().min(14).max(128), permissions: accessSchema,
});
const changeSchema = z.object({ version: z.number().int().positive(), site: siteSchema });
const versionSchema = z.object({ version: z.number().int().positive() });
const publishSchema = versionSchema.extend({ site: siteSchema.optional() });
const newestLead = 'created_at DESC, id DESC';
const administrator = allow('admin');
const uuid = z.uuid();
const idNumber = z.coerce.number().int().min(1).max(4294967295);
const statusSchema = z.enum(leadStates);
const locatedLeadSchema=leadSchema.extend({gps:gpsLocationSchema.optional()});
const consultationSchema = locatedLeadSchema.extend({
  phone:z.string().trim().max(50).default(''), channels:z.array(z.string().trim().min(1).max(120)).min(1).max(12),
  slot:z.iso.datetime().nullable().default(null),
  visitorTimeZone:visitorTimeZoneSchema, answers:bookingAnswersSchema,
});
const enquiryMailboxSchema=enquiryEmailSchema.extend({gmailAppPassword:gmailAppPasswordSchema.optional()});
const enquiryColumns='e.*,c.phone,c.channels,c.slot_at,c.visitor_timezone,c.answers';
const enquiryFrom='FROM enquiries e LEFT JOIN consultation_requests c ON e.id=c.enquiry_id';
const enquiryProjection=enquiryColumns+' '+enquiryFrom;

function actor(req: Request) { return req.adminUser!; }
async function loginEntry() {
  const [setting]=await rows<{login_slug:string}>('SELECT login_slug FROM admin_settings WHERE id=1');
  return resolveAdminEntry(setting?.login_slug);
}

function assertContentAccess(site: Site, stored: State['draft'], user: User) {
  if (user.role === 'admin') return;
  const current = siteSchema.parse(jsonFromDb(stored));
  const serviceValues = (value: Site, seo: boolean) => Object.values(value.servicePages)
    .map(({ seo: metadata, ...content }) => seo ? metadata : content);
  const aboutContent = ({seo:_seo,...content}:Site['aboutPage']) => content;
  const caseStudiesContent = ({seo:_seo,...content}:Site['caseStudiesPage']) => content;
  const settingsByPermission = (value: Site) => ({
    content: [value.fields, value.layout, value.blocks, value.reviews, value.contactPage, aboutContent(value.aboutPage),
      caseStudiesContent(value.caseStudiesPage), serviceValues(value, false), blogContent(value.blog)],
    appearance: value.appearance,
    seo: [value.seo, value.consultation, value.aboutPage.seo, value.caseStudiesPage.seo, serviceValues(value, true), blogSeo(value.blog)],
    tracking: value.tracking,
  });
  const before = settingsByPermission(current);
  const after = settingsByPermission(site);
  for (const permission of editPermissions) {
    if (!can(user, permission) && !isDeepStrictEqual(before[permission], after[permission])) {
      throw new HttpError(403, `Your account needs permission to ${permissionLabels[permission].toLowerCase()}.`);
    }
  }
}

const enquiryFilterSchema=z.object({status:statusSchema.optional(),q:z.string().trim().max(120).default(''),
  from:z.iso.date().optional(),to:z.iso.date().optional()});
function enquiryFilters({status,q,from,to}:z.infer<typeof enquiryFilterSchema>) {
  if(from&&to&&from>to)throw new HttpError(400,'The ending date must be on or after the starting date.');
  const where:string[]=[];
  const params:string[]=[];
  if (status) { where.push('e.status=?');params.push(status); }
  if (from) { where.push('e.created_at >= ?');params.push(from); }
  if (to) { where.push('e.created_at < TIMESTAMPADD(DAY,1,?)');params.push(to); }
  if (q) {
    where.push(`(LOCATE(?,e.name)>0 OR LOCATE(?,e.email)>0 OR LOCATE(?,e.service)>0
      OR LOCATE(?,e.subject)>0 OR LOCATE(?,e.goal)>0 OR LOCATE(?,CAST(c.answers AS CHAR))>0)`);
    params.push(q,q,q,q,q,q);
  }
  return { where:where.length?'WHERE '+where.join(' AND '):'',params };
}
function publicPageKeys(site:Site) {
  return ['home','about',...serviceSlugs,caseStudiesKey,'contact','blog',...publishedBlogPosts(site.blog).map((post)=>'blog/'+post.slug)];
}

export function csvCell(value: unknown) {
  const raw = value instanceof Date ? value.toISOString() : String(value ?? '');
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
}

async function emailSettingsStatus() {
  const [gmail,smtp]=await Promise.all([gmailMailboxStatus(),managedEmailStatus()]);
  const legacy=await enquiryEmailStatus(gmail);
  const visitorConfirmationConfigured=smtp.selected
    ? smtp.state==='active'&&confirmationConfigured('managed')
    : gmail.configured ? gmail.active&&confirmationConfigured('gmail') : confirmationConfigured();
  return {...legacy,
    provider:smtp.selected?'managed':legacy.provider,
    configured:smtp.selected?smtp.state==='active':legacy.configured,
    smtp,gmail,visitorConfirmationConfigured};
}

async function verifyGmailConnection(mailbox:GmailMailbox) {
  await gmailTransport(mailbox).verify();
}

export function createApp({verifyGmail=verifyGmailConnection,bookingSmtp}:{
  verifyGmail?: (mailbox:GmailMailbox)=>Promise<void>;
  bookingSmtp?: BookingSmtp;
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  if (vercelRuntime) app.set('trust proxy',1);
  else if (process.env.TRUSTED_CLIENT_IP_HEADER) app.set('trust proxy','loopback');
  app.use(helmet({ contentSecurityPolicy: false, strictTransportSecurity: siteOrigin().startsWith('https:') ? undefined : false }));
  app.use(securityRequestMonitor);
  app.post('/api/webhooks/resend',limit(600,60000),express.raw({type:'application/json',limit:'64kb',inflate:false}),async (req,res)=>{
    const key=resendWebhookKey();
    if(!key)throw new HttpError(503,'Resend delivery events are not configured.');
    if(!Buffer.isBuffer(req.body)||!verifyResendSignature(req.body,key,{
      id:req.get('svix-id'),timestamp:req.get('svix-timestamp'),signature:req.get('svix-signature'),
    }))throw new HttpError(400,'Invalid webhook signature.');
    let payload;
    try { payload=JSON.parse(req.body.toString('utf8')); }
    catch { throw new HttpError(400,'Invalid webhook payload.'); }
    if(resendEventTypes.includes(payload?.type)) {
      const event=resendEventSchema.safeParse(payload);
      if(event.success) {
        if(event.data.data.tags?.confirmation_id) await recordConfirmationDelivery(event.data);
        else await recordResendDelivery(event.data);
      }
      else if(payload?.data?.tags?.enquiry_id||payload?.data?.tags?.confirmation_id)throw new HttpError(400,'Invalid enquiry delivery event.');
    }
    res.status(200).json({ok:true});
  });
  if (functionRuntime) app.all(['/api/tasks/email','/api/tasks/maintenance'],async (req,res)=>{
    const {validTaskAuthorization,runFunctionTasks}=await import('./function-tasks');
    res.set('Cache-Control','private, no-store');
    if (!['GET','POST'].includes(req.method)) { res.sendStatus(405);return; }
    if (!validTaskAuthorization(req.get('authorization'))) { res.sendStatus(401);return; }
    await runFunctionTasks(req.path.endsWith('/maintenance'));
    res.sendStatus(204);
  });

  app.use(cookieParser(), sameOrigin, enforceBlockedIp);
  app.use(['/api/admin/content','/api/admin/publish'],express.json({limit:'4mb'}));
  app.use(express.json({limit:'1400kb'}));
  app.use('/api/admin', (_req, res, next) => { res.set('Cache-Control','private, no-store'); next(); });

  app.get('/api/health', async (_req, res) => { await rows('SELECT 1'); res.json({ ok: true }); });
  app.get('/api/site', async (_req, res) => { res.json({ site: await published() }); });
  app.get('/internal/admin-entry/:entry', async (req,res)=>{
    res.set('Cache-Control','private, no-store').status(req.params.entry===await loginEntry()?204:404).end();
  });

  app.post('/api/enquiries', limit(45, 600000), async (req, res) => {
    const input = locatedLeadSchema.parse(req.body);
    const site=await published();
    if (!site.consultation.online) throw new HttpError(403, 'Online enquiries are currently paused.');
    let confirmation:ContactConfirmation|undefined;
    if (!input.honey) {
      const location=await submissionLocation(req,input.gps);
      try {
        confirmation=await transaction(async (db)=>{
          await execute('INSERT INTO enquiries (id,name,email,website,service,goal,subject,created_at) VALUES (?,?,?,?,?,?,?,UTC_TIMESTAMP())',
            [input.id,input.name,input.email,input.website,input.service,input.goal,input.subject],db);
          await saveCustomerLocation(input.id,'enquiry',location,db);
          const routing=await bookingEmailRouting(db);
          await enqueueEnquiryEmail(input.id,db,routing.account);
          return enqueueContactConfirmation(input.id,input.email,site.fields['shared.logo'],db,routing.account);
        });
      } catch (error) {
        if ((error as {code?:string}).code!=='ER_DUP_ENTRY') throw error;
        confirmation=await enquiryConfirmation(input.id,input.email);
      }
    }
    res.set('Cache-Control','no-store').status(202).json({ ok: true, confirmation });
  });
  app.get('/api/consultations',limit(120,60000),async (_req,res)=>{
    const site=await published();
    const offered=site.consultation.online?consultationSlots(site.contactPage.schedule):[];
    const booked=offered.length ? await rows<{slot_at:Date}>('SELECT slot_at FROM consultation_requests WHERE slot_at BETWEEN ? AND ?',
      [mysqlSlot(offered[0]),mysqlSlot(offered.at(-1)!)]) : [];
    const busy=new Set(booked.map(({slot_at})=>slot_at.toISOString()));
    const slots=offered.filter((slot)=>!busy.has(slot));
    res.set('Cache-Control','no-store').json({slots,timeZone:bookingTimeZone});
  });
  app.post('/api/consultations',limit(35,600000),async (req,res)=>{
    const input=consultationSchema.parse(req.body);
    const site=await published();
    if (!site.consultation.online) throw new HttpError(403,'Online enquiries are currently paused.');
    if (input.honey) { res.status(202).json({slot:input.slot,visitorTimeZone:input.visitorTimeZone});return; }
    const existing=async()=> (await rows<{slot_at:Date|null;visitor_timezone:string}>('SELECT slot_at,visitor_timezone FROM consultation_requests WHERE enquiry_id=?',[input.id]))[0];
    const saved=await existing();
    if (saved) {
      const confirmation=await enquiryConfirmation(input.id,input.email);
      res.set('Cache-Control','no-store').status(202).json({slot:saved.slot_at,visitorTimeZone:saved.visitor_timezone,confirmation});
      return;
    }
    if (input.slot && !consultationSlots(site.contactPage.schedule).includes(input.slot)) {
      throw new HttpError(409,'That time is no longer available. Choose another time.');
    }
    if ((site.contactPage.bookingDetails.requirePhone||input.phone) && !validBookingPhone(input.phone)) {
      throw new HttpError(400,'Enter a valid phone number, including the country code if applicable.');
    }
    if (input.channels.some((channel)=>!site.contactPage.channels.includes(channel))) {
      throw new HttpError(400,'The available platform choices changed. Refresh the contact page to continue.');
    }
    let answers:BookingAnswer[];
    try { answers=snapshotBookingAnswers(site.contactPage.questions,input.answers); }
    catch(error) { throw new HttpError(400,(error as Error).message); }
    const location=await submissionLocation(req,input.gps);
    let confirmation:ContactConfirmation;
    try {
      confirmation=await transaction(async (db)=>{
        await execute('INSERT INTO enquiries (id,name,email,website,service,goal,subject,created_at) VALUES (?,?,?,?,?,?,?,UTC_TIMESTAMP())',
          [input.id,input.name,input.email,input.website,input.service,input.goal,input.subject],db);
        await execute('INSERT INTO consultation_requests (enquiry_id,phone,channels,slot_at,visitor_timezone,answers) VALUES (?,?,?,?,?,?)',
          [input.id,input.phone,JSON.stringify([...new Set(input.channels)]),mysqlSlot(input.slot),input.visitorTimeZone,JSON.stringify(answers)],db);
        await saveCustomerLocation(input.id,'consultation',location,db);
        const routing=await bookingEmailRouting(db);
        const booking={...input,channels:[...new Set(input.channels)],answers};
        if(input.slot&&routing.managed) {
          await enqueueBookingNotification(booking,routing.account,routing.error,db);
          return enqueueBookingConfirmation(booking,site.fields['shared.logo'],routing.account,routing.error,db);
        }
        await enqueueEnquiryEmail(input.id,db,routing.account);
        return enqueueContactConfirmation(input.id,input.email,site.fields['shared.logo'],db,routing.account,input.slot?booking:undefined);
      });
    } catch (error) {
      if ((error as {code?:string}).code!=='ER_DUP_ENTRY') throw error;
      const retry=await existing();
      if (retry) {
        const confirmation=await enquiryConfirmation(input.id,input.email);
        res.set('Cache-Control','no-store').status(202).json({slot:retry.slot_at,visitorTimeZone:retry.visitor_timezone,confirmation});
        return;
      }
      throw new HttpError(409,'That time was just taken. Choose another time or send your enquiry without booking.');
    }
    res.set('Cache-Control','no-store').status(202).json({slot:input.slot,visitorTimeZone:input.visitorTimeZone,confirmation});
  });
  app.post('/api/contact-confirmation/verify', limit(60,600000), async (req,res)=>{
    const input=confirmationTokenSchema.safeParse(req.body);
    const status=input.success ? await verifyContactConfirmation(input.data.reference,input.data.token) : 'invalid';
    res.set('Cache-Control','no-store').status(status==='invalid'?400:status==='expired'?410:200).json({status});
  });
  app.post('/api/contact-confirmation/resend', limit(20,600000), async (req,res)=>{
    const input=confirmationRequestSchema.safeParse(req.body);
    const status=input.success ? await resendContactConfirmation(input.data.reference,(await published()).fields['shared.logo']) : 'invalid';
    res.set('Cache-Control','no-store').status(status==='invalid'?400:status==='rate-limited'?429:status==='queued'?202:200).json({status});
  });
  app.post('/api/track', limit(720, 60000), async (req, res) => {
    const site=await published();
    const input = eventSchema.parse(req.body);
    if (!(input.event==='page_view'?site.tracking.pageViews:site.tracking.analytics)) { res.sendStatus(204); return; }
    const context=input.event==='page_view'?input.context||'home':input.context;
    if(input.event==='page_view'&&!publicPageKeys(site).includes(context))throw new HttpError(400,'Unknown public page.');
    const country=input.event==='page_view'?await visitCountry(req):null;
    await execute('INSERT INTO site_events (event,context,campaign,view_id,country_code,created_at) VALUES (?,?,?,?,?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE id=id',
      [input.event,context,input.campaign,input.event==='page_view'?input.viewId??null:null,country]);
    res.sendStatus(204);
  });
  app.get('/api/media/:id',serveMedia);

  mountAdminLogin(app);
  app.use('/api/admin', auth);
  app.get('/api/admin/security/locations',administrator,async (request,response)=>{
    response.json(await customerLocationListing(request.query));
  });
  mountAdminProtection(app);
  app.get('/api/admin/security/operations',administrator,async (_request,response)=>{
    response.json(await securityOperationsStatus());
  });
  app.use('/api/admin/security',securityRouter());
  app.get('/api/admin/me', (req, res) => { res.json({ user: actor(req) }); });
  app.use('/api/admin/booking-email',administrator,bookingEmailRouter(bookingSmtp));
  app.get('/api/admin/enquiry-email', administrator, async (_req,res)=>{
    res.json(await emailSettingsStatus());
  });
  app.put('/api/admin/enquiry-email/preferences', administrator, limit(20,600000), async (req,res)=>{
    const {recipient,enabled}=enquiryEmailSchema.parse(req.body);
    if(enabled&&!recipient)throw new HttpError(400,'Enter a notification recipient.');
    await transaction(async (db)=>{
      await execute(`INSERT INTO enquiry_email_settings (id,recipient,enabled,notification_recipient) VALUES (1,'',?,?)
        ON DUPLICATE KEY UPDATE enabled=?,notification_recipient=?`,[enabled,recipient,enabled,recipient],db);
      await audit(actor(req).id,'enquiry_email_settings',enabled?'enabled':'disabled',db);
    });
    res.json(await emailSettingsStatus());
  });
  app.put('/api/admin/enquiry-email', administrator, limit(20,600000), async (req,res)=>{
    const {recipient,enabled,gmailAppPassword}=enquiryMailboxSchema.parse(req.body);
    let sealedPassword:Buffer|null=null;
    if (gmailAppPassword) {
      const address=gmailAddressSchema.parse(recipient);
      if (!gmailEncryptionConfigured()) throw new HttpError(503,'Set GMAIL_MAILBOX_KEY on the server before connecting Gmail.');
      const mailbox={address,appPassword:gmailAppPassword};
      try { await verifyGmail(mailbox); }
      catch (error) {
        if ((error as {code?:string})?.code==='EAUTH') {
          throw new HttpError(400,'Gmail rejected the sign-in. Check the address and its Google App Password.');
        }
        throw new HttpError(503,'Could not verify Gmail right now. Please try again.');
      }
      sealedPassword=sealGmailAppPassword(mailbox);
    }
    await transaction(async (db)=>{
      if (!await saveEnquiryMailbox(recipient,enabled,sealedPassword,db)) {
        throw new HttpError(400,'Enter an App Password for the new Gmail address before saving.');
      }
      await audit(actor(req).id,'enquiry_email_settings',enabled?'enabled':'disabled',db);
    });
    invalidatePublished();
    res.json(await emailSettingsStatus());
  });
  app.post('/api/admin/logout', async (req, res) => { await signOut(req, res); res.sendStatus(204); });
  app.get('/api/admin/entry', administrator, async (_req,res)=>{
    res.json({entry:await loginEntry()});
  });
  app.patch('/api/admin/entry', administrator, async (req,res)=>{
    const {entry}=z.object({entry:adminEntrySchema}).parse(req.body);
    await transaction(async (db)=>{
      await execute('INSERT INTO admin_settings (id,login_slug) VALUES (1,?) ON DUPLICATE KEY UPDATE login_slug=?',[entry,entry],db);
      await audit(actor(req).id,'admin_entry_changed',entry,db);
    });
    res.json({entry});
  });
  app.get('/api/admin/content', requirePermission(...draftPermissions), async (_req, res) => {
    const state = await readState();
    const site = withSiteDefaults(jsonFromDb<Site>(state.draft));
    res.json({ site, version: state.version, publishedAt: state.published_at,
      changed: !isDeepStrictEqual(site, withSiteDefaults(jsonFromDb<Site>(state.published))) });
  });
  app.put('/api/admin/content', requirePermission(...editPermissions), async (req, res) => {
    const { version, site } = changeSchema.parse(req.body);
    const saved = await transaction(async (db) => {
      const [state] = await rows<State>('SELECT version,draft,published,published_at FROM site_state WHERE id=1 FOR UPDATE', [], db);
      if (state?.version !== version) throw new HttpError(409, 'The draft was changed. Reload it before saving.');
      assertContentAccess(site, state.draft, actor(req));
      await execute('UPDATE site_state SET draft = ?, version = version + 1 WHERE id = 1', [JSON.stringify(site)], db);
      await audit(actor(req).id, 'draft_saved', String(version + 1), db);
      return { site, version: version + 1, publishedAt: state.published_at,
        changed: !isDeepStrictEqual(site, withSiteDefaults(jsonFromDb<Site>(state.published))) };
    });
    res.json(saved);
  });
  app.post('/api/admin/publish', requirePermission('publish'), async (req, res) => {
    const { version, site } = publishSchema.parse(req.body);
    const result = await transaction(async (db) => {
      const [state] = await rows<State>('SELECT version,draft FROM site_state WHERE id=1 FOR UPDATE', [], db);
      if (state?.version !== version) throw new HttpError(409, 'The draft changed. Reload before publishing.');
      const draft = site ?? siteSchema.parse(jsonFromDb(state.draft));
      if (site) assertContentAccess(site, state.draft, actor(req));
      const data = JSON.stringify(draft);
      const snapshot = await execute('INSERT INTO site_revisions (snapshot,user_id) VALUES (?,?)', [data, actor(req).id], db);
      await execute('UPDATE site_state SET draft=?, published=?, version=version+1, published_at=UTC_TIMESTAMP() WHERE id=1', [data, data], db);
      await audit(actor(req).id, 'published', String(snapshot.insertId), db);
      const [updated] = await rows<Pick<State, 'published_at'>>('SELECT published_at FROM site_state WHERE id=1', [], db);
      return { site: draft, version: version + 1, publishedAt: updated.published_at, changed: false };
    });
    invalidatePublished();
    res.json(result);
  });
  app.get('/api/admin/revisions', requirePermission('revisions'), async (_req, res) => {
    res.json({ items: await rows('SELECT r.id,r.created_at,u.name FROM site_revisions r LEFT JOIN team_users u ON u.id=r.user_id ORDER BY r.id DESC LIMIT 60') });
  });
  app.post('/api/admin/revisions/:id/restore', requirePermission('revisions'), async (req, res) => {
    const id = idNumber.parse(req.params.id);
    const { version } = versionSchema.parse(req.body);
    await transaction(async (db) => {
      const [state] = await rows<State>('SELECT version,draft FROM site_state WHERE id=1 FOR UPDATE', [], db);
      if (state?.version !== version) throw new HttpError(409, 'The draft changed. Reload before restoring.');
      const [revision] = await rows<{ snapshot: Site | string }>('SELECT snapshot FROM site_revisions WHERE id=?', [id], db);
      if (!revision) throw new HttpError(404, 'Revision not found.');
      const draft = siteSchema.parse(jsonFromDb(revision.snapshot));
      assertContentAccess(draft, state.draft, actor(req));
      await execute('UPDATE site_state SET draft=?, version=version+1 WHERE id=1', [JSON.stringify(draft)], db);
      await audit(actor(req).id, 'revision_restored_to_draft', String(id), db);
    });
    res.json({ version: version + 1 });
  });

  app.get('/api/admin/media', requirePermission('media'), async (req, res) => {
    const page = z.coerce.number().int().min(1).max(10000).default(1).parse(req.query.page);
    const name = z.string().max(120).default('').parse(req.query.q);
    const items = await rows(`SELECT id,name,width,height,size_bytes,archived,created_at,CONCAT('/api/media/',id) AS url,mime_type FROM media_files WHERE upload_pending=FALSE AND LOCATE(?,name)>0
      UNION ALL SELECT id,name,NULL,NULL,NULL,archived,created_at,url,NULL FROM media_links WHERE LOCATE(?,name)>0
      ORDER BY archived,created_at DESC,id LIMIT 49 OFFSET ?`, [name,name,(page-1)*48]);
    res.json({ items: items.slice(0, 48), more: items.length > 48 });
  });
  app.use('/api/admin/media',mediaUploadRouter());
  app.post('/api/admin/media/links', requirePermission('media'), limit(60, 600000), async (req, res) => {
    const { name, url } = z.object({
      name: z.string().trim().min(1).max(160),
      url: editableImage.refine((value) => value.length > 0, 'Enter an image URL.'),
    }).parse(req.body);
    const id = randomUUID();
    await transaction(async (db) => {
      await execute('INSERT INTO media_links (id,name,url) VALUES (?,?,?)', [id,name,url], db);
      await audit(actor(req).id, 'media_link_added', id, db);
    });
    res.status(201).json({ id, url });
  });
  app.patch('/api/admin/media/:id', requirePermission('media'), async (req, res) => {
    const id = uuid.parse(req.params.id);
    const { archived } = z.object({ archived: z.boolean() }).parse(req.body);
    await transaction(async (db) => {
      const result = await execute('UPDATE media_files SET archived=? WHERE id=? AND upload_pending=FALSE', [archived,id], db);
      if (!result.affectedRows) {
        const link = await execute('UPDATE media_links SET archived=? WHERE id=?', [archived,id], db);
        if (!link.affectedRows) throw new HttpError(404, 'Media item not found.');
      }
      await audit(actor(req).id, archived ? 'media_archived' : 'media_restored', id, db);
    });
    res.sendStatus(204);
  });

  app.get('/api/admin/enquiries', requirePermission('enquiries'), async (req, res) => {
    const options = enquiryFilterSchema.extend({page:z.coerce.number().int().min(1).max(20000).default(1)}).parse(req.query);
    const showLocations=actor(req).role==='admin';
    const locationProjection=showLocations?',l.ip_location':'';
    const locationJoin=showLocations?' LEFT JOIN customer_locations l ON l.enquiry_id=e.id':'';
    const projection=`${enquiryColumns},${confirmationStatusSql} AS emailConfirmation,ec.verified_at AS emailVerifiedAt${locationProjection}
      ${enquiryFrom} LEFT JOIN enquiry_email_confirmations ec ON ec.enquiry_id=e.id${locationJoin}`;
    const filter=enquiryFilters(options);
    const [items,counts,[matching]]=await Promise.all([
      rows<Lead&{ip_location?:LeadLocation|string|null;emailConfirmation:ContactConfirmationStatus|null;emailVerifiedAt:Date|null}>(
        `SELECT ${projection} ${filter.where} ORDER BY ${newestLead} LIMIT 30 OFFSET ?`,[...filter.params,(options.page-1)*30]),
      rows<{status:string;count:number}>('SELECT status,COUNT(*) AS count FROM enquiries GROUP BY status'),
      rows<{count:number}>(`SELECT COUNT(*) AS count ${enquiryFrom} ${filter.where}`,filter.params),
    ]);
    const leads=items.map(({ip_location,...item})=>{
      const area=jsonFromDb(ip_location??null);
      const location=[...new Set([area?.city,area?.region,area?.country??area?.countryCode].filter(Boolean))].join(', ');
      return {...item,channels:jsonFromDb(item.channels),answers:jsonFromDb(item.answers)||[],
        ...(showLocations?{approximateLocation:location||null}:{})};
    });
    res.json({items:leads, counts, total:Number(matching.count), more:options.page*30<Number(matching.count)});
  });
  app.get('/api/admin/leads.csv', requirePermission('enquiryExport'), async (req, res) => {
    const options=enquiryFilterSchema.parse(req.query);
    const filter=enquiryFilters(options);
    const records = await rows<Lead>(`SELECT ${enquiryProjection} ${filter.where} ORDER BY ${newestLead} LIMIT 10000`,filter.params);
    const columns = ['name','email','website','service','goal','status','created_at','phone','channels','slot_at','visitor_timezone','answers'] as const;
    const csv = [columns.join(','), ...records.map((lead) => columns.map((key) => csvCell(
      key==='channels' ? jsonFromDb(lead.channels)?.join(', ') : key==='answers'?jsonFromDb(lead.answers)?.map((answer)=>answer.label+': '+answer.value).join(' | '):lead[key],
    )).join(','))].join('\r\n');
    await audit(actor(req).id, 'enquiries_exported', String(records.length));
    res.attachment('raisul-enquiries.csv').type('text/csv').send(csv);
  });
  app.patch('/api/admin/enquiries/:id', requirePermission('enquiryStatus'), async (req, res) => {
    const id = uuid.parse(req.params.id);
    const { status } = z.object({ status: statusSchema }).parse(req.body);
    await transaction(async (db) => {
      const result = await execute('UPDATE enquiries SET status = ? WHERE id=?', [status,id], db);
      if (!result.affectedRows) throw new HttpError(404, 'Enquiry not found.');
      await audit(actor(req).id, 'lead_status', id + ':' + status, db);
    });
    res.sendStatus(204);
  });
  app.post('/api/admin/enquiries/:id/release-slot',requirePermission('enquiryStatus'),async (req,res)=>{
    const id=uuid.parse(req.params.id);
    await transaction(async (db)=>{
      const result=await execute('UPDATE consultation_requests SET slot_at=NULL WHERE enquiry_id=? AND slot_at IS NOT NULL',[id],db);
      if(!result.affectedRows)throw new HttpError(404,'No consultation time is reserved for this enquiry.');
      await audit(actor(req).id,'consultation_slot_released',id,db);
    });
    res.sendStatus(204);
  });
  app.delete('/api/admin/enquiries/:id', requirePermission('enquiryDelete'), async (req, res) => {
    const id = uuid.parse(req.params.id);
    await transaction(async (db) => {
      const result = await execute('DELETE FROM enquiries WHERE id=?', [id], db);
      if (!result.affectedRows) throw new HttpError(404, 'Enquiry not found.');
      await audit(actor(req).id, 'lead_deleted', id, db);
    });
    res.sendStatus(204);
  });
  app.get('/api/admin/analytics', requirePermission('analytics'), async (req, res) => {
    const days = z.coerce.number().int().min(1).max(90).default(30).parse(req.query.days);
    const [totals,daily,campaigns,leads,pageCounts,countries,site] = await Promise.all([
      rows('SELECT event,COUNT(*) AS count FROM site_events WHERE created_at>=TIMESTAMPADD(DAY,?,UTC_DATE()) GROUP BY event', [1-days]),
      rows("SELECT DATE_FORMAT(created_at,'%Y-%m-%d') AS day,COUNT(*) AS count FROM site_events WHERE event='page_view' AND created_at>=TIMESTAMPADD(DAY,?,UTC_DATE()) GROUP BY day ORDER BY day", [1-days]),
      rows("SELECT campaign,COUNT(*) AS count FROM site_events WHERE campaign<>'' AND event='page_view' AND created_at>=TIMESTAMPADD(DAY,?,UTC_DATE()) GROUP BY campaign ORDER BY count DESC LIMIT 12", [1-days]),
      rows('SELECT status,COUNT(*) AS count FROM enquiries WHERE created_at>=TIMESTAMPADD(DAY,?,UTC_DATE()) GROUP BY status', [1-days]),
      rows<{page:string;count:number|string}>("SELECT COALESCE(NULLIF(context,''),'home') AS page,COUNT(*) AS count FROM site_events WHERE event='page_view' AND created_at>=TIMESTAMPADD(DAY,?,UTC_DATE()) GROUP BY page", [1-days]),
      rows<{country:string;count:number|string}>("SELECT country_code AS country, COUNT(*) AS count FROM site_events WHERE event='page_view' AND country_code IS NOT NULL AND created_at>=TIMESTAMPADD(DAY,?,UTC_DATE()) GROUP BY country_code ORDER BY count DESC,country_code LIMIT 20", [1-days]),
      published(),
    ]);
    const counts=new Map(pageCounts.map(({page,count})=>[page,Number(count)]));
    const pages=publicPageKeys(site).map((page)=>({page,count:counts.get(page)??0}));
    res.json({ totals,daily,campaigns,leads,pages,countries,trackingEnabled:site.tracking.pageViews });
  });

  app.get('/api/admin/team', administrator, async (_req, res) => {
    const accounts = await rows<UserRow & { active: number; created_at: Date }>(
      'SELECT u.id,u.name,u.email,u.role,u.active,u.created_at,p.permissions AS custom_permissions FROM team_users u LEFT JOIN team_permissions p ON p.user_id=u.id ORDER BY u.id',
    );
    res.json({ items: accounts.map((record) => ({
      ...accessFor(record), active: record.active, created_at: record.created_at,
      customPermissions: record.role !== 'admin' && record.custom_permissions !== null,
    })) });
  });
  app.post('/api/admin/team', administrator, async (req, res) => {
    const account = userSchema.parse(req.body);
    const hash = await passwordHash(account.password);
    const id = await transaction(async (db) => {
      const result = await execute('INSERT INTO team_users (email,name,role,password_hash) VALUES (?,?,?,?)', [account.email,account.name,account.role,hash], db);
      if (account.role !== 'admin' && account.permissions != null) {
        await execute('INSERT INTO team_permissions (user_id,permissions) VALUES (?,?)', [result.insertId,JSON.stringify(effectivePermissions(account.role, account.permissions))], db);
      }
      await audit(actor(req).id, 'team_user_created', String(result.insertId), db);
      return result.insertId;
    });
    res.status(201).json({ id });
  });
  app.patch('/api/admin/team/:id', administrator, async (req, res) => {
    const id = idNumber.parse(req.params.id);
    const patch = z.object({ name: userSchema.shape.name, role: userSchema.shape.role, active: z.boolean(), password: userSchema.shape.password.optional(), permissions: accessSchema }).parse(req.body);
    if (id === actor(req).id) throw new HttpError(400, 'Use Account to change your own password. Another administrator can change your role.');
    const hash = patch.password ? await passwordHash(patch.password) : null;
    const changes=await transaction(async (db) => {
      await rows('SELECT id FROM site_state WHERE id=1 FOR UPDATE', [], db);
      const [user] = await rows<{ role: User['role']; active: number }>('SELECT role,active FROM team_users WHERE id = ? FOR UPDATE', [id], db);
      if (!user) throw new HttpError(404, 'Account not found.');
      const [before]=await rows<{permissions:Permission[]|string}>('SELECT permissions FROM team_permissions WHERE user_id=?',[id],db);
      if (user.role === 'admin' && user.active && (!patch.active || patch.role !== 'admin')) {
        const [owners] = await rows<{ count: number }>("SELECT COUNT(*) AS count FROM team_users WHERE role='admin' AND active=TRUE", [], db);
        if (Number(owners.count) <= 1) throw new HttpError(400, 'At least one administrator must stay active.');
      }
      await execute('UPDATE team_users SET name = ?, role = ?, active = ?, password_hash = COALESCE(?,password_hash) WHERE id = ?', [patch.name,patch.role,patch.active,hash,id], db);
      if (patch.role !== 'admin' && patch.permissions != null) {
        const access = JSON.stringify(effectivePermissions(patch.role, patch.permissions));
        await execute('INSERT INTO team_permissions (user_id,permissions) VALUES (?,?) ON DUPLICATE KEY UPDATE permissions = ?', [id, access, access], db);
      } else if (patch.permissions === null || patch.role !== user.role) {
        await execute('DELETE FROM team_permissions WHERE user_id=?', [id], db);
      }
      if (hash || !patch.active || patch.role !== user.role) {
        await execute('DELETE FROM admin_sessions WHERE user_id=?',[id],db);
        await execute('DELETE FROM admin_login_challenges WHERE user_id=?',[id],db);
      }
      const [after]=await rows<{permissions:Permission[]|string}>('SELECT permissions FROM team_permissions WHERE user_id=?',[id],db);
      const oldPermissions=effectivePermissions(user.role,before?jsonFromDb(before.permissions):null);
      const newPermissions=effectivePermissions(patch.role,after?jsonFromDb(after.permissions):null);
      const events:('password_changed'|'role_changed'|'permissions_changed')[]=[];
      if(hash)events.push('password_changed');
      if(patch.role!==user.role)events.push('role_changed');
      if(!isDeepStrictEqual([...oldPermissions].sort(),[...newPermissions].sort()))events.push('permissions_changed');
      await audit(actor(req).id, 'team_user_updated', String(id), db);
      for(const kind of events)await audit(actor(req).id,kind,String(id),db);
      return events;
    });
    for(const kind of changes)await emitSecurityEvent({kind,severity:'critical',actorId:actor(req).id,targetId:id,ip:clientIp(req)??undefined,route:'team'});
    res.sendStatus(204);
  });
  app.get('/api/admin/audit', requirePermission('audit'), async (_req,res) => {
    res.json({ items: await rows('SELECT a.id,a.action,a.subject,a.created_at,u.name FROM audit_log a LEFT JOIN team_users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 150') });
  });

  app.use((_req,res) => { res.status(404).json({ error: 'Endpoint not found.' }); });
  const failure: ErrorRequestHandler = (error,_req,res,_next) => {
    if (error instanceof HttpError) { res.status(error.status).json({ error:error.message }); return; }
    if (error instanceof ZodError) {
      res.status(400).json({ error: error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ').slice(0,600) }); return;
    }
    if (error?.code === 'ER_DUP_ENTRY') { res.status(409).json({ error: 'That record already exists.' }); return; }
    if (error?.status === 413 || error?.status === 400) { res.status(error.status).json({ error: 'Invalid request body or file size.' }); return; }
    res.locals.securityDatabaseFailure=recordDatabaseFailure(error);
    console.error('API request failed.');
    res.status(500).json({ error:'Something went wrong. Please try again.' });
  };
  app.use(failure);
  return app;
}
