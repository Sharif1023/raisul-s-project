import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { PoolConnection } from 'mysql2/promise';
import { z } from 'zod';
import { contactConfirmationLink, type ContactConfirmation, type ContactConfirmationStatus } from '../lib/contact-confirmation';
import { bookingMessage, type BookingReceipt } from './booking-messages';
import { bookingEmailRouting } from './booking-email-settings';
import { sealSmtpSecret, type SmtpAccount } from './managed-smtp';
import { siteOrigin } from '../lib/deployment';
import { editableImage } from '../lib/urls';
import { queueRowLock, execute, rows, transaction } from './db';
import { GmailMailboxUnavailableError, readGmailMailbox } from './gmail-mailbox';
import { retryableSmtpError, sendGmailMessage, type GmailAccount } from './gmail-smtp';
import { resendSendingConfig, ResendSendError, sendWithResend, type ResendEvent, type ResendMessage } from './resend';

const maxAttempts = 5;
const linkLifetimeHours = 24;
const requestsPerDay = 4;
const recipientCooldownSeconds = 120;
const brand = "Raisul's Marketing Lab";
const referenceSchema = z.uuid();
export const confirmationRequestSchema = z.object({ reference: referenceSchema });
export const confirmationTokenSchema = confirmationRequestSchema.extend({ token: z.string().regex(/^[a-f0-9]{64}$/) });

type Provider = 'resend' | 'gmail';

function linkConfiguration() {
  const secret = process.env.CONTACT_CONFIRMATION_SECRET?.trim();
  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) return null;
  const origin = siteOrigin();
  if (!URL.canParse(origin)) return null;
  const site = new URL(origin);
  const localHttp = site.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(site.hostname);
  if (!(site.protocol === 'https:' || localHttp) || site.username || site.password || site.origin.length > 255) return null;
  return { origin: site.origin, secret: Buffer.from(secret, 'hex') };
}

export function confirmationConfigured(provider:Provider|'managed'='resend') {
  return Boolean(linkConfiguration() && (provider!=='resend' || resendSendingConfig()));
}

const digest = (value: string) => createHash('sha256').update(value).digest();
const makeToken = (secret: Buffer, reference: string, generation: string) =>
  createHmac('sha256', secret).update(`contact-confirmation:${reference}:${generation}`).digest('hex');

export const confirmationStatusSql = `CASE
  WHEN ec.verified_at IS NOT NULL THEN 'verified'
  WHEN (ec.provider='managed' OR ec.booking_payload IS NOT NULL OR ec.accepted_at IS NOT NULL) AND ec.token_hash IS NULL THEN 'unavailable'
  WHEN ec.expires_at <= UTC_TIMESTAMP() THEN 'expired'
  WHEN ec.failed_at IS NOT NULL THEN 'failed'
  WHEN ec.accepted_at IS NOT NULL THEN 'pending'
  WHEN ec.next_attempt IS NOT NULL THEN 'queued'
  WHEN ec.rate_limited_at IS NOT NULL THEN 'rate-limited'
  WHEN ec.reference_id IS NOT NULL THEN 'unavailable'
END`;

export async function enquiryConfirmation(enquiryId: string, email: string) {
  const [confirmation] = await rows<ContactConfirmation>(`SELECT ec.reference_id AS reference,${confirmationStatusSql} AS status
    FROM enquiry_email_confirmations ec JOIN enquiries e ON e.id=ec.enquiry_id WHERE ec.enquiry_id=? AND BINARY e.email=BINARY ?`,
  [enquiryId, email]);
  return confirmation;
}

async function allowRecipient(email: string, db: PoolConnection) {
  const recipient = digest(email.toLowerCase());
  await execute(`INSERT INTO enquiry_confirmation_limits (recipient_hash,window_started_at) VALUES (?,UTC_TIMESTAMP())
    ON DUPLICATE KEY UPDATE recipient_hash=recipient_hash`, [recipient], db);
  const result = await execute(`UPDATE enquiry_confirmation_limits
    SET request_count=IF(window_started_at<=TIMESTAMPADD(DAY,-1,UTC_TIMESTAMP()),1,request_count+1),
      window_started_at=IF(window_started_at<=TIMESTAMPADD(DAY,-1,UTC_TIMESTAMP()),UTC_TIMESTAMP(),window_started_at),
      last_requested_at=UTC_TIMESTAMP()
    WHERE recipient_hash=?
      AND (last_requested_at IS NULL OR last_requested_at<=TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP()))
      AND (request_count<? OR window_started_at<=TIMESTAMPADD(DAY,-1,UTC_TIMESTAMP()))`,
  [recipient, -recipientCooldownSeconds, requestsPerDay], db);
  return result.affectedRows === 1;
}

async function schedule(reference: string, email: string, logo: string, db: PoolConnection,
  managed?:{ id:string; account:SmtpAccount; receipt?:BookingReceipt }, receipt?:BookingReceipt): Promise<ContactConfirmationStatus> {
  if (managed) {
    // A booking receipt is queued even if verification links are unavailable or rate limited.
    const config=linkConfiguration();
    const generation=randomUUID();
    const canVerify=!!config && await allowRecipient(email,db);
    if (!canVerify && !managed.receipt) return config?'rate-limited':'unavailable';
    const token=canVerify ? digest(makeToken(config.secret,reference,generation)) : null;
    const logoUrl=canVerify ? confirmationLogo(logo,config.origin) : null;
    await execute(`UPDATE enquiry_email_confirmations SET generation=?,token_hash=?,
      expires_at=IF(? IS NULL,NULL,TIMESTAMPADD(HOUR,?,UTC_TIMESTAMP())),next_attempt=UTC_TIMESTAMP(),
      attempts=0,sender=?,link_origin=?,logo_url=?,provider='managed',smtp_in_flight=FALSE,
      provider_email_id=NULL,accepted_at=NULL,failed_at=NULL,rate_limited_at=NULL,last_error=NULL,
      smtp_snapshot=?,booking_payload=?,managed_queued_at=UTC_TIMESTAMP(3) WHERE reference_id=?`,
    [generation,token,token,linkLifetimeHours,managed.account.sender,canVerify?config.origin:null,logoUrl,
      sealSmtpSecret(JSON.stringify(managed.account),'customer:'+managed.id),
      managed.receipt?JSON.stringify(managed.receipt):null,reference],db);
    return token?'queued':'unavailable';
  }
  const config = linkConfiguration();
  if (!config && !receipt) return 'unavailable';
  let mailbox:GmailAccount|null;
  try { mailbox=await readGmailMailbox(db); }
  catch(error) {
    if(!(error instanceof GmailMailboxUnavailableError))throw error;
    return 'unavailable';
  }
  const from=mailbox?.address??resendSendingConfig()?.from;
  if(!from)return 'unavailable';
  const canVerify=!!config && await allowRecipient(email, db);
  if (!canVerify && !receipt) {
    await execute('UPDATE enquiry_email_confirmations SET rate_limited_at=UTC_TIMESTAMP() WHERE reference_id=?', [reference], db);
    return 'rate-limited';
  }
  const generation = randomUUID();
  const token=canVerify?digest(makeToken(config.secret,reference,generation)):null;
  const logoUrl=canVerify?confirmationLogo(logo,config.origin):null;
  await execute(`UPDATE enquiry_email_confirmations SET generation=?,token_hash=?,
    expires_at=IF(? IS NULL,NULL,TIMESTAMPADD(HOUR,?,UTC_TIMESTAMP())),
    next_attempt=UTC_TIMESTAMP(),attempts=0,sender=?,link_origin=?,logo_url=?,provider=?,smtp_in_flight=FALSE,provider_email_id=NULL,accepted_at=NULL,
    failed_at=NULL,rate_limited_at=NULL,booking_payload=? WHERE reference_id=?`,
  [generation,token,token,linkLifetimeHours,from,canVerify?config.origin:null,logoUrl,mailbox?'gmail':'resend',
    receipt?JSON.stringify(receipt):null,reference],db);
  return token?'queued':'unavailable';
}

function confirmationLogo(logo:string,origin:string) {
  const path=logo&&editableImage.safeParse(logo).success?logo:'/assets/images/logo.png';
  const resolved=new URL(path,origin).href;
  return resolved.length<=1800?resolved:new URL('/assets/images/logo.png',origin).href;
}

export async function enqueueBookingConfirmation(booking:BookingReceipt, logo:string, account:SmtpAccount|null, error:string|null, db:PoolConnection) {
  const reference=randomUUID();
  await execute("INSERT INTO enquiry_email_confirmations (enquiry_id,reference_id,provider) VALUES (?,?,'managed')",[booking.id,reference],db);
  if (account) return { reference,status:await schedule(reference,booking.email,logo,db,{id:booking.id,account,receipt:booking}) };
  await execute(`UPDATE enquiry_email_confirmations SET failed_at=UTC_TIMESTAMP(),last_error=?,managed_queued_at=UTC_TIMESTAMP(3)
    WHERE enquiry_id=?`,[error,booking.id],db);
  return { reference,status:'unavailable' as const };
}

export async function enqueueContactConfirmation(enquiryId: string, email: string, logo: string, db: PoolConnection,
  account?:SmtpAccount|null, receipt?:BookingReceipt) {
  const reference = randomUUID();
  await execute('INSERT INTO enquiry_email_confirmations (enquiry_id,reference_id) VALUES (?,?)', [enquiryId, reference], db);
  return { reference, status: await schedule(reference, email, logo, db,account?{id:enquiryId,account}:undefined,receipt) };
}

export async function resendContactConfirmation(reference: string, logo: string) {
  return transaction(async (db) => {
    const [record] = await rows<{ id:string; email:string; status:ContactConfirmationStatus; provider:string; queued:number }>(`SELECT
      e.id,e.email,ec.provider,ec.next_attempt IS NOT NULL AS queued,${confirmationStatusSql} AS status
      FROM enquiry_email_confirmations ec JOIN enquiries e ON e.id=ec.enquiry_id
      WHERE ec.reference_id=? AND e.created_at>TIMESTAMPADD(DAY,-30,UTC_TIMESTAMP()) FOR UPDATE`, [reference], db);
    if (!record) return 'invalid';
    // Keep the current link stable while the worker is sending or retrying it.
    if (record.status === 'verified' || record.status === 'queued') return record.status;
    if (record.provider==='managed') {
      if (record.queued) return record.status;
      const routing=await bookingEmailRouting(db);
      if (!routing.account) return 'unavailable';
      return schedule(reference,record.email,logo,db,{id:record.id,account:routing.account});
    }
    return schedule(reference, record.email, logo, db);
  });
}

export async function verifyContactConfirmation(reference: string, token: string) {
  const hash = digest(token);
  return transaction(async (db) => {
    const [record] = await rows<{ token_hash: Buffer | null; verified_at: Date | null; expired: number }>(
      `SELECT token_hash,verified_at,expires_at<=UTC_TIMESTAMP() AS expired FROM enquiry_email_confirmations
       WHERE reference_id=? FOR UPDATE`, [reference], db);
    if (!record?.token_hash || !timingSafeEqual(record.token_hash, hash)) return 'invalid';
    if (record.verified_at) return 'already-verified';
    if (record.expired) return 'expired';
    const result = await execute(`UPDATE enquiry_email_confirmations SET verified_at=UTC_TIMESTAMP(),
      next_attempt=IF(provider='managed',next_attempt,NULL),smtp_in_flight=IF(provider='managed',smtp_in_flight,FALSE)
      WHERE reference_id=? AND expires_at>UTC_TIMESTAMP()`, [reference], db);
    return result.affectedRows === 1 ? 'verified' : 'expired';
  });
}

export async function pruneContactConfirmationQueue() {
  await execute("UPDATE enquiry_email_confirmations SET next_attempt=NULL WHERE provider<>'managed' AND booking_payload IS NULL AND next_attempt IS NOT NULL AND expires_at<=UTC_TIMESTAMP()");
  await execute('DELETE FROM enquiry_confirmation_limits WHERE window_started_at<TIMESTAMPADD(DAY,-2,UTC_TIMESTAMP())');
}

type QueuedConfirmation = {
  enquiry_id: string; reference_id: string; generation: string; token_hash: Buffer|null; attempts: number;
  sender: string; link_origin: string; logo_url: string; email: string; booking_payload:string|null; created_at:Date; expired:number|null;
};

async function claimConfirmation(provider:Provider,from?:string) {
  return transaction(async (db) => {
    const [job] = await rows<QueuedConfirmation>(`SELECT ec.enquiry_id,ec.reference_id,ec.generation,ec.token_hash,ec.attempts,
      ec.sender,ec.link_origin,ec.logo_url,e.email,ec.booking_payload,e.created_at,ec.expires_at<=UTC_TIMESTAMP() AS expired FROM enquiry_email_confirmations ec JOIN enquiries e ON e.id=ec.enquiry_id
      WHERE ec.next_attempt<=UTC_TIMESTAMP() AND (ec.expires_at>UTC_TIMESTAMP() OR ec.booking_payload IS NOT NULL) AND ec.provider=? AND ec.smtp_in_flight=FALSE
        AND (? IS NULL OR (ec.sender=? AND EXISTS (SELECT 1 FROM enquiry_email_settings WHERE id=1 AND recipient=?)))
      ORDER BY ec.next_attempt,ec.enquiry_id LIMIT 1 ${queueRowLock}`, [provider,from??null,from??null,from??null], db);
    if (!job) return;
    await execute(`UPDATE enquiry_email_confirmations SET attempts=attempts+1,
      next_attempt=TIMESTAMPADD(MINUTE,?,UTC_TIMESTAMP()),smtp_in_flight=? WHERE enquiry_id=?`,
    [provider==='gmail'?2:1,provider==='gmail',job.enquiry_id],db);
    return { ...job, attempts: job.attempts + 1 };
  });
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);

function composeConfirmation(job: QueuedConfirmation, token: string): ResendMessage {
  const url = new URL(`${contactConfirmationLink(job.reference_id)}&token=${token}`, job.link_origin).href;
  const safeUrl = escapeHtml(url);
  const subject = 'We received your enquiry. Please confirm your email';
  const introduction = 'Thank you for contacting us. We received your enquiry and will be in touch using the email address you provided.';
  const instructions = 'Confirm your email address so we can be sure our reply reaches you. Confirmation links are valid for up to 24 hours.';
  const footer = 'If you did not send an enquiry, you can ignore this email.';
  return {
    from: job.sender, to: [job.email], subject, tags: [{ name: 'confirmation_id', value: job.generation }],
    text: [brand, introduction, instructions, url, footer].join('\n\n'),
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${subject}</title></head><body style="margin:0;background:#f1f5f9;color:#111827;font:16px/1.6 Arial,sans-serif">
      <div style="padding:32px 14px"><div style="box-sizing:border-box;max-width:580px;margin:auto;padding:30px 24px;background:#fff;border:1px solid #dce5ef;border-radius:16px">
      <img src="${escapeHtml(job.logo_url)}" alt="${escapeHtml(brand)}" width="144" style="display:block;max-width:100%;height:auto">
      <h1 style="font-size:25px;line-height:1.25;margin:24px 0 12px">Your enquiry has been received</h1>
      <p>${introduction}</p><p>${instructions}</p>
      <p style="margin:24px 0"><a href="${safeUrl}" style="display:inline-block;background:#184cba;color:#fff;border-radius:8px;padding:12px 20px;font-weight:bold;text-decoration:none">Confirm my email</a></p>
      <p style="font-size:14px;overflow-wrap:anywhere;word-break:break-all">You can also open <a href="${safeUrl}" style="color:#184cba">this confirmation link</a>.</p>
      <p style="margin-bottom:0;color:#4b5563;font-size:14px">${footer}</p>
      </div></div></body></html>`,
  };
}

export function managedConfirmationMessage(job:Omit<QueuedConfirmation,'token_hash'> & {
  token_hash:Buffer|null; booking_payload:string|null; expired:number|null; created_at:Date;
}) {
  const signing=linkConfiguration();
  const token=signing&&job.token_hash&&!job.expired ? makeToken(signing.secret,job.reference_id,job.generation) : null;
  const validToken=token&&job.token_hash&&timingSafeEqual(job.token_hash,digest(token))?token:null;
  if (job.booking_payload) {
    const link=validToken ? new URL(`${contactConfirmationLink(job.reference_id)}&token=${validToken}`,job.link_origin).href : undefined;
    return bookingMessage(JSON.parse(job.booking_payload) as BookingReceipt,job.sender,'customer',job.created_at,link);
  }
  if (!validToken || !job.token_hash) return null;
  const message=composeConfirmation({...job,token_hash:job.token_hash},validToken);
  return {...message,to:job.email};
}

export async function recordConfirmationDelivery(event: ResendEvent) {
  if (event.type === 'email.delivered') return;
  const generation = referenceSchema.safeParse(event.data.tags?.confirmation_id);
  if (!generation.success) return;
  await execute(`UPDATE enquiry_email_confirmations ec JOIN enquiries e ON e.id=ec.enquiry_id
    SET ec.failed_at=UTC_TIMESTAMP(),ec.provider_email_id=?,ec.next_attempt=NULL
    WHERE ec.generation=? AND e.email=? AND ec.provider='resend' AND ec.verified_at IS NULL AND ec.attempts>0
      AND (ec.provider_email_id IS NULL OR ec.provider_email_id=?)`,
  [event.data.email_id, generation.data, event.data.to[0], event.data.email_id]);
}

function confirmationWorker(request:typeof fetch,sendGmail:typeof sendGmailMessage,batch:number) {
  let stopped = false;
  async function deliver(secret:Buffer|undefined,provider:Provider,send:(job:QueuedConfirmation,message:ResendMessage)=>Promise<string|null>,from?:string) {
    for (let count = 0; count < batch && !stopped; count++) {
      const job = await claimConfirmation(provider,from);
      if (!job) return;
      const token = secret && job.token_hash && !job.expired ? makeToken(secret, job.reference_id, job.generation) : null;
      const validToken=token&&job.token_hash&&timingSafeEqual(job.token_hash,digest(token))?token:null;
      let emailId: string|null;
      try {
        // A rotated signing key must not send a link whose digest no longer matches.
        if (job.attempts > maxAttempts || (!job.booking_payload&&!validToken)) throw new ResendSendError(false);
        if(job.booking_payload) {
          const message=managedConfirmationMessage(job);
          if(!message)throw new ResendSendError(false);
          emailId=await send(job,{from:job.sender,to:[job.email],reply_to:message.replyTo,subject:message.subject,
            text:message.text,html:message.html,tags:[{name:'confirmation_id',value:job.generation}]});
        } else emailId=await send(job,composeConfirmation(job,validToken!));
      } catch (error) {
        const retry = job.attempts < maxAttempts && (provider==='resend'
          ?(!(error instanceof ResendSendError)||error.retryable):retryableSmtpError(error));
        await execute(`UPDATE enquiry_email_confirmations SET next_attempt=IF(?,TIMESTAMPADD(MINUTE,?,UTC_TIMESTAMP()),NULL),
          failed_at=IF(?,NULL,UTC_TIMESTAMP()),booking_payload=IF(?,booking_payload,NULL),smtp_in_flight=FALSE
          WHERE generation=? AND attempts=? AND verified_at IS NULL AND failed_at IS NULL`,
        [retry, 2 ** job.attempts, retry,retry, job.generation, job.attempts]);
        continue;
      }
      await execute(`UPDATE enquiry_email_confirmations SET provider_email_id=?,accepted_at=UTC_TIMESTAMP(),next_attempt=NULL,booking_payload=NULL,smtp_in_flight=FALSE
        WHERE generation=? AND attempts=? AND failed_at IS NULL`, [emailId, job.generation, job.attempts]);
    }
  }
  async function drain() {
    const config = linkConfiguration();
    let mailbox:GmailAccount|null=null;
    try { mailbox=await readGmailMailbox(); }
    catch(error) { if(!(error instanceof GmailMailboxUnavailableError))throw error; }
    // Gmail SMTP has no idempotency API. An expired in-flight lease is an
    // ambiguous delivery and can only be retried through a fresh visitor request.
    await execute(`UPDATE enquiry_email_confirmations SET failed_at=UTC_TIMESTAMP(),next_attempt=NULL,booking_payload=NULL,smtp_in_flight=FALSE
      WHERE provider='gmail' AND verified_at IS NULL AND next_attempt IS NOT NULL
        AND ((smtp_in_flight=TRUE AND next_attempt<=UTC_TIMESTAMP()) OR
          (smtp_in_flight=FALSE AND sender<>? AND EXISTS (SELECT 1 FROM enquiry_email_settings WHERE id=1 AND recipient=?)))`,
    [mailbox?.address??null,mailbox?.address??null]);
    if(mailbox) {
      const connected=mailbox;
      await deliver(config?.secret,'gmail',async(job,message)=>{
        await sendGmail(connected,message,`confirmation-${job.generation}`);
        return null;
      },connected.address);
    }
    const resend=resendSendingConfig();
    if(resend)await deliver(config?.secret,'resend',(job,message)=>
      sendWithResend(request,resend.apiKey,job.generation,JSON.stringify(message),'contact-confirmation'));
  }
  return { drain,stop:()=>{stopped=true;} };
}
export async function runContactConfirmationBatch() {
  await confirmationWorker(fetch,sendGmailMessage,2).drain();
}
export function startContactConfirmationDelivery(request:typeof fetch=fetch,sendGmail=sendGmailMessage) {
  const worker=confirmationWorker(request,sendGmail,10);
  let stopped=false;
  let inFlight:Promise<void>|undefined;
  function tick() {
    if (stopped || inFlight) return;
    inFlight = worker.drain().catch(() => console.error('Contact confirmation worker could not process the queue.'))
      .finally(() => { inFlight = undefined; });
  }
  const timer = setInterval(tick, 2500);
  timer.unref();
  tick();
  return async () => { stopped = true; worker.stop(); clearInterval(timer); await inFlight; };
}
