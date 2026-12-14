import type { PoolConnection } from 'mysql2/promise';
import nodemailer from 'nodemailer';
import { enqueueManagedNotification } from './booking-email-delivery';
import { bookingMessage } from './booking-messages';
import type { SmtpAccount } from './managed-smtp';
import { z } from 'zod';
import { bookingTimeZone,bookingTimeZoneLabel,validBookingTimeZone,type BookingAnswer } from '../lib/contact';
import { queueRowLock, execute,jsonFromDb,rows,transaction } from './db';
import { GmailMailboxUnavailableError,gmailMailboxStatus,readGmailMailbox } from './gmail-mailbox';
import { retryableSmtpError,sendGmailMessage,type GmailAccount } from './gmail-smtp';
import { resendConfig,ResendSendError,sendWithResend,type ResendEvent,type ResendMessage } from './resend';

const emailAddress=z.email().max(254);
export const enquiryEmailSchema=z.object({
  recipient:z.string().trim().toLowerCase().pipe(z.union([emailAddress,z.literal('')])),
  enabled:z.boolean(),
});

const maxAttempts=6;
const localDate=new Intl.DateTimeFormat('en-GB',{timeZone:bookingTimeZone,dateStyle:'medium',timeStyle:'short'});
type Provider='resend'|'smtp'|'gmail';
type Settings={recipient:string;enabled:number;mailbox?:string};
type Job={enquiry_id:string;attempts:number;recipient:string|null;request_payload:string|null};
type Enquiry={
  name:string;email:string;website:string;service:string;goal:string;subject:string;created_at:Date;contact_id:string|null;
  phone:string|null;channels:string[]|string|null;slot_at:Date|null;visitor_timezone:string|null;answers:BookingAnswer[]|string|null;
};

export function smtpConfig() {
  const host=process.env.SMTP_HOST?.trim();
  const from=process.env.SMTP_FROM?.trim()||'';
  const port=Number(process.env.SMTP_PORT||587);
  const user=process.env.SMTP_USER;
  const pass=process.env.SMTP_PASSWORD;
  if (!host||!emailAddress.safeParse(from).success||!Number.isInteger(port)||port<1||port>65535||Boolean(user)!==Boolean(pass)) return null;
  const secure=process.env.SMTP_SECURE ? process.env.SMTP_SECURE==='true' : port===465;
  return {from,host,port,secure,requireTLS:!secure&&process.env.SMTP_REQUIRE_TLS!=='false',
    ...(user&&pass?{auth:{user,pass}}:{})};
}

function legacyProvider() {
  const wantsResend=['RESEND_API_KEY','RESEND_FROM','RESEND_WEBHOOK_SECRET'].some((key)=>!!process.env[key]?.trim());
  const smtp=wantsResend?null:smtpConfig();
  return smtp?{name:'smtp' as const,config:smtp}:{name:'resend' as const,config:resendConfig()};
}

export async function enquiryEmailStatus(mailbox?:Awaited<ReturnType<typeof gmailMailboxStatus>>) {
  const [[settings],[counts],gmail]=await Promise.all([
    rows<Settings>('SELECT COALESCE(notification_recipient,recipient) AS recipient,enabled FROM enquiry_email_settings WHERE id=1'),
    rows<{waiting:number;accepted:number;delivered:number;relayAccepted:number;failed:number}>(`SELECT
      COUNT(CASE WHEN delivered_at IS NULL AND failed_at IS NULL THEN 1 END) AS waiting,
      COUNT(CASE WHEN delivered_at IS NULL AND failed_at IS NULL AND provider_email_id IS NOT NULL THEN 1 END) AS accepted,
      COUNT(CASE WHEN delivered_at IS NOT NULL AND provider='resend' THEN 1 END) AS delivered,
      COUNT(CASE WHEN delivered_at IS NOT NULL AND provider_email_id IS NULL THEN 1 END) AS relayAccepted,
      COUNT(failed_at) AS failed FROM enquiry_email_jobs`),
    mailbox??gmailMailboxStatus(),
  ]);
  const legacy=legacyProvider();
  return {recipient:settings?.recipient||'',enabled:!!settings?.enabled,
    provider:gmail.configured?'gmail' as const:legacy.name,configured:gmail.configured?gmail.active:!!legacy.config,
    waiting:Number(counts.waiting),accepted:Number(counts.accepted),delivered:Number(counts.delivered),
    relayAccepted:Number(counts.relayAccepted),failed:Number(counts.failed)};
}

export async function enqueueEnquiryEmail(id:string,db:PoolConnection,account?:SmtpAccount|null) {
  if(account) {
    const [settings]=await rows<Settings>(`SELECT COALESCE(notification_recipient,recipient) AS recipient,enabled
      FROM enquiry_email_settings WHERE id=1`,[],db);
    if(!settings?.enabled||!settings.recipient)return;
    const lead=await enquiryForDelivery(id,db);
    if(!lead)return;
    const {subject,text,html}=composeMessage(lead,id,account.sender,settings.recipient);
    await enqueueManagedNotification(id,{to:settings.recipient,replyTo:lead.email,subject,text,html},account,null,db);
    return;
  }
  const mailbox=await gmailMailboxStatus(db);
  await execute(`INSERT INTO enquiry_email_jobs (enquiry_id,recipient,provider,legacy_gmail_sender,next_attempt)
    SELECT ?,COALESCE(notification_recipient,recipient),?,?,UTC_TIMESTAMP() FROM enquiry_email_settings
      WHERE id=1 AND enabled=TRUE AND COALESCE(notification_recipient,recipient)<>''`,
  [id,mailbox.configured?'gmail':null,mailbox.configured?mailbox.address:null],db);
}

async function enquiryForDelivery(id:string,db:PoolConnection) {
  const [lead]=await rows<Enquiry>(`SELECT e.name,e.email,e.website,e.service,e.goal,e.subject,e.created_at,
    c.enquiry_id AS contact_id,c.phone,c.channels,c.slot_at,c.visitor_timezone,c.answers
    FROM enquiries e LEFT JOIN consultation_requests c ON c.enquiry_id=e.id WHERE e.id=?`,[id],db);
  return lead;
}

function composeMessage(lead:Enquiry,id:string,from:string,recipient:string):ResendMessage {
  const channels=jsonFromDb(lead.channels);
  const answers=jsonFromDb(lead.answers)||[];
  const visitorZone=lead.visitor_timezone&&validBookingTimeZone(lead.visitor_timezone)?lead.visitor_timezone:bookingTimeZone;
  if(lead.slot_at) {
    const message=bookingMessage({...lead,id,phone:lead.phone??'',slot:lead.slot_at.toISOString(),visitorTimeZone:visitorZone,
      channels:channels??[],answers},from,'admin',lead.created_at);
    return {from:`Raisul's Marketing Lab <${from}>`,to:[recipient],reply_to:lead.email,subject:message.subject,
      text:message.text,html:message.html,tags:[{name:'enquiry_id',value:id}]};
  }
  const subject=lead.subject?`Website enquiry: ${lead.subject}`:'New website enquiry';
  const text=[
    'You received a new enquiry on the website.',
    '',
    'Form source: '+(lead.contact_id?'Contact page enquiry form':'Home page enquiry form'),
    'Submitted: '+localDate.format(lead.created_at)+' ('+bookingTimeZoneLabel+')',
    'Name: '+lead.name,
    'Email: '+lead.email,
    ...(lead.subject?['Subject: '+lead.subject]:[]),
    ...(lead.phone?['Phone: '+lead.phone]:[]),
    ...(lead.website?['Website: '+lead.website]:[]),
    'Service: '+lead.service,
    ...(channels?.length?['Paid ads: '+channels.join(', ')]:[]),
    ...(lead.goal?['','Business goal:',lead.goal]:[]),
    ...(answers.length?['','Consultation answers:',...answers.map((answer)=>answer.label+'\n'+answer.value)]:[]),
  ].join('\n');
  return {from:`Raisul's Marketing Lab <${from}>`,to:[recipient],reply_to:lead.email,subject,text,
    tags:[{name:'enquiry_id',value:id}]};
}

async function claim(provider:Provider,from:string,gmailAddress:string|null) {
  return transaction(async (db)=>{
    const [settings]=await rows<Settings>(`SELECT recipient AS mailbox,COALESCE(notification_recipient,recipient) AS recipient,enabled
      FROM enquiry_email_settings WHERE id=1 AND enabled=TRUE AND COALESCE(notification_recipient,recipient)<>''`,[],db);
    if(!settings||(provider==='gmail'&&settings.mailbox?.toLowerCase()!==from))return;
    const addressFilter=provider==='gmail'?'AND LOWER(COALESCE(legacy_gmail_sender,recipient,?))=?'
      :gmailAddress?'AND (provider IS NOT NULL OR LOWER(COALESCE(recipient,?))<>?)':'';
    const addressParameters=gmailAddress?[settings.recipient,gmailAddress]:[];
    const [job]=await rows<Job>(`SELECT enquiry_id,attempts,recipient,request_payload FROM enquiry_email_jobs
      WHERE delivered_at IS NULL AND failed_at IS NULL AND provider_email_id IS NULL AND smtp_in_flight=FALSE
        AND (provider IS NULL OR provider=?) ${addressFilter}
        AND attempts<? AND next_attempt<=UTC_TIMESTAMP()
        AND (first_attempt_at IS NULL OR first_attempt_at>TIMESTAMPADD(HOUR,-23,UTC_TIMESTAMP()))
      ORDER BY next_attempt,enquiry_id LIMIT 1 ${queueRowLock}`,
    [provider,...addressParameters,maxAttempts],db);
    if(!job)return;
    const recipient=job.recipient??settings.recipient;
    let payload=job.request_payload;
    if(!payload) {
      const lead=await enquiryForDelivery(job.enquiry_id,db);
      if(!lead)return;
      payload=JSON.stringify(composeMessage(lead,job.enquiry_id,from,recipient));
    }
    // Keep both the recipient and the exact request bytes fixed across retries.
    await execute(`UPDATE enquiry_email_jobs SET recipient=?,provider=?,request_payload=?,
      first_attempt_at=COALESCE(first_attempt_at,UTC_TIMESTAMP()),attempts=attempts+1,
      next_attempt=TIMESTAMPADD(MINUTE,2,UTC_TIMESTAMP()),smtp_in_flight=? WHERE enquiry_id=?`,
      [recipient,provider,payload,provider!=='resend',job.enquiry_id],db);
    return {id:job.enquiry_id,attempts:job.attempts+1,payload};
  });
}

export async function recordResendDelivery(event:ResendEvent) {
  const emailId=event.data.email_id;
  const tag=z.uuid().safeParse(event.data.tags?.enquiry_id);
  const recipient=event.data.to[0].toLowerCase();
  const receivedAt=new Date(event.created_at).toISOString().slice(0,23).replace('T',' ');
  const delivered=event.type==='email.delivered';
  // The tag can identify an early confirmation sent before the POST response arrived.
  await execute(`UPDATE enquiry_email_jobs SET provider_email_id=?,delivery_event_at=?,
    delivered_at=?,failed_at=?,request_payload=NULL
    WHERE provider='resend' AND LOWER(recipient)=?
      AND (provider_email_id=? OR (enquiry_id=? AND provider_email_id IS NULL))
      AND (delivery_event_at IS NULL OR delivery_event_at<?)`,
    [emailId,receivedAt,delivered?receivedAt:null,delivered?null:receivedAt,recipient,emailId,tag.success?tag.data:null,receivedAt]);
}

function enquiryWorker(request:typeof fetch,sendGmail:typeof sendGmailMessage,batch:number) {
  const legacy=legacyProvider();
  const smtp=legacy.name==='smtp'?legacy.config:null;
  const resend=legacy.name==='resend'?legacy.config:null;
  const transport=smtp?nodemailer.createTransport({...smtp,connectionTimeout:8000,greetingTimeout:8000,socketTimeout:15000}):null;
  let active=true;
  async function deliver(provider:Provider,from:string,gmailAddress:string|null,mailbox?:GmailAccount) {
    for(let index=0;active&&index<batch;index++) {
      const job=await claim(provider,from,gmailAddress);
      if(!job)return;
      let providerId:string|null=null;
      try {
        if(mailbox)await sendGmail(mailbox,JSON.parse(job.payload) as ResendMessage,`enquiry-${job.id}`);
        else if(resend)providerId=await sendWithResend(request,resend.apiKey,job.id,job.payload);
        else if(transport&&smtp) {
          const message=JSON.parse(job.payload) as ResendMessage;
          await transport.sendMail({from:message.from,to:message.to,replyTo:message.reply_to,
            subject:message.subject,text:message.text,html:message.html,messageId:`<enquiry-${job.id}@${smtp.from.split('@').at(-1)}>`,
            disableFileAccess:true,disableUrlAccess:true});
        }
      } catch(error) {
        const retryable=provider==='resend'?(!(error instanceof ResendSendError)||error.retryable):retryableSmtpError(error);
        const retry=retryable&&job.attempts<maxAttempts;
        const delay=retry?30*2**(job.attempts-1):0;
        await execute(`UPDATE enquiry_email_jobs SET failed_at=IF(?,NULL,UTC_TIMESTAMP()),smtp_in_flight=FALSE,
          request_payload=IF(?,request_payload,NULL),next_attempt=TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP())
          WHERE enquiry_id=? AND attempts=? AND provider_email_id IS NULL AND failed_at IS NULL AND delivered_at IS NULL`,
          [retry,retry,delay,job.id,job.attempts]);
        continue;
      }
      await execute(`UPDATE enquiry_email_jobs SET provider_email_id=?,delivered_at=IF(? IS NULL,UTC_TIMESTAMP(),NULL),
        request_payload=NULL,smtp_in_flight=FALSE
        WHERE enquiry_id=? AND attempts=? AND provider_email_id IS NULL AND failed_at IS NULL AND delivered_at IS NULL`,
        [providerId,providerId,job.id,job.attempts]);
    }
  }
  async function drain() {
    let mailbox:GmailAccount|null=null;
    let reservedAddress:string|null=null;
    try {
      mailbox=await readGmailMailbox();
      reservedAddress=mailbox?.address??null;
    } catch(error) {
      if(!(error instanceof GmailMailboxUnavailableError))throw error;
      reservedAddress=(await gmailMailboxStatus()).address??null;
    }
    if(!mailbox&&!reservedAddress&&!legacy.config)return;
    // Never retry after Resend's idempotency window or repeat an ambiguous SMTP attempt.
    await execute(`UPDATE enquiry_email_jobs SET failed_at=UTC_TIMESTAMP(),request_payload=NULL,smtp_in_flight=FALSE
      WHERE delivered_at IS NULL AND failed_at IS NULL AND provider_email_id IS NULL AND next_attempt<=UTC_TIMESTAMP()
        AND (provider IS NULL OR provider<>'managed')
        AND (attempts>=? OR smtp_in_flight=TRUE OR first_attempt_at<=TIMESTAMPADD(HOUR,-23,UTC_TIMESTAMP())
          OR (provider='gmail' AND next_attempt<=TIMESTAMPADD(HOUR,-24,UTC_TIMESTAMP())))`,[maxAttempts]);
    if(mailbox)await deliver('gmail',mailbox.address,mailbox.address,mailbox);
    if(legacy.config)await deliver(legacy.name,legacy.config.from,reservedAddress);
  }
  return { drain, stop:()=>{active=false;}, close:()=>transport?.close() };
}
export async function runEnquiryEmailBatch() {
  const worker=enquiryWorker(fetch,sendGmailMessage,2);
  try { await worker.drain(); } finally { worker.close(); }
}
export function startEnquiryEmailDelivery(request:typeof fetch=fetch,sendGmail=sendGmailMessage) {
  const worker=enquiryWorker(request,sendGmail,8);
  let active=true;
  let inFlight:Promise<void>|undefined;
  const tick=()=>{
    if(!active||inFlight)return;
    inFlight=worker.drain().catch(()=>console.error('Enquiry email worker could not process the queue.')).finally(()=>{inFlight=undefined;});
  };
  const timer=setInterval(tick,4000);
  timer.unref();
  tick();
  return async()=>{active=false;worker.stop();clearInterval(timer);await inFlight;worker.close();};
}
