import type { PoolConnection } from 'mysql2/promise';
import { bookingMessage, type BookingReceipt } from './booking-messages';
import { managedConfirmationMessage } from './contact-confirmation';
import { queueRowLock, execute, rows, transaction } from './db';
import { bookingSmtp, describeSmtpFailure, openSmtpSnapshot, sealSmtpSecret, type BookingSmtp, type SmtpAccount, type SmtpMessage } from './managed-smtp';

const maxAttempts = 6;
const uncertainDelivery = 'SMTP acceptance is unknown after an interrupted delivery. Check the provider before resending.';
export async function enqueueManagedNotification(id:string, message:SmtpMessage|null, account:SmtpAccount|null,
  error:string|null, db:PoolConnection) {
  await execute(`INSERT INTO enquiry_email_jobs
    (enquiry_id,provider,recipient,next_attempt,managed_queued_at,smtp_snapshot,request_payload,last_error,failed_at)
    VALUES (?,'managed',?,UTC_TIMESTAMP(),UTC_TIMESTAMP(3),?,?,?,IF(? IS NULL,UTC_TIMESTAMP(),NULL))`,
  [id,message?.to??'',account?sealSmtpSecret(JSON.stringify(account),'admin:'+id):null,
    message?JSON.stringify(message):null,error,account?.sender??null],db);
}

export async function enqueueBookingNotification(booking:BookingReceipt, account:SmtpAccount|null, error:string|null, db:PoolConnection) {
  const [lead] = await rows<{created_at:Date}>('SELECT created_at FROM enquiries WHERE id=?',[booking.id],db);
  const message=account?bookingMessage(booking,account.sender,'admin',lead.created_at):null;
  await enqueueManagedNotification(booking.id,message,account,error,db);
}

type AdminJob = { enquiry_id:string; attempts:number; request_payload:string; smtp_snapshot:Buffer };
type CustomerJob = Parameters<typeof managedConfirmationMessage>[0] & { smtp_snapshot:Buffer };
type Work = { id:string; attempts:number; snapshot:Buffer; message:()=>SmtpMessage|null; messageId:string };
const lanes = {
  admin:{
    table:'enquiry_email_jobs', accepted:'delivered_at', payload:'request_payload',
    select:`SELECT enquiry_id,attempts,request_payload,smtp_snapshot FROM enquiry_email_jobs
      WHERE provider='managed' AND delivered_at IS NULL AND failed_at IS NULL AND smtp_in_flight=FALSE
      AND next_attempt<=UTC_TIMESTAMP() ORDER BY next_attempt,enquiry_id LIMIT 1 ${queueRowLock}`,
  },
  customer:{
    table:'enquiry_email_confirmations', accepted:'accepted_at', payload:'booking_payload',
    select:`SELECT ec.enquiry_id,ec.reference_id,ec.generation,ec.token_hash,ec.attempts,ec.sender,ec.link_origin,ec.logo_url,
      ec.booking_payload,ec.smtp_snapshot,ec.expires_at<=UTC_TIMESTAMP() AS expired,e.email,e.created_at
      FROM enquiry_email_confirmations ec JOIN enquiries e ON e.id=ec.enquiry_id
      WHERE ec.provider='managed' AND ec.smtp_in_flight=FALSE AND ec.next_attempt<=UTC_TIMESTAMP()
      ORDER BY ec.next_attempt,ec.enquiry_id LIMIT 1 ${queueRowLock}`,
  },
} as const;
type Lane = keyof typeof lanes;

async function claim(kind:Lane):Promise<Work|undefined> {
  const lane=lanes[kind];
  return transaction(async (db) => {
    let work:Work;
    if (kind==='admin') {
      const [job]=await rows<AdminJob>(lane.select,[],db);
      if (!job) return;
      work={id:job.enquiry_id,attempts:job.attempts+1,snapshot:job.smtp_snapshot,
        message:()=>JSON.parse(job.request_payload) as SmtpMessage,messageId:'booking-admin-'+job.enquiry_id};
    } else {
      const [job]=await rows<CustomerJob>(lane.select,[],db);
      if (!job) return;
      work={id:job.enquiry_id,attempts:job.attempts+1,snapshot:job.smtp_snapshot,
        message:()=>managedConfirmationMessage(job),messageId:'booking-customer-'+job.generation};
    }
    await execute(`UPDATE ${lane.table} SET attempts=attempts+1,smtp_in_flight=TRUE,
      next_attempt=TIMESTAMPADD(MINUTE,3,UTC_TIMESTAMP()) WHERE enquiry_id=?`,[work.id],db);
    return work;
  });
}

async function finish(kind:Lane,job:Work,error:string|null,retry:boolean) {
  const {table,accepted,payload}=lanes[kind];
  const delay=retry?30*2**(job.attempts-1):0;
  const nextAttempt=kind==='customer'?'IF(?,TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP()),NULL)':'TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP())';
  await execute(`UPDATE ${table} SET ${accepted}=IF(? IS NULL,UTC_TIMESTAMP(),NULL),
    failed_at=IF(? AND ? IS NOT NULL,UTC_TIMESTAMP(),NULL),last_error=?,smtp_in_flight=FALSE,
    smtp_snapshot=IF(?,smtp_snapshot,NULL),${payload}=IF(?,${payload},NULL),next_attempt=${nextAttempt}
    WHERE provider='managed' AND enquiry_id=? AND attempts=? AND smtp_in_flight=TRUE`,
  [error,!retry,error,error,retry,retry,...(kind==='customer'?[retry,delay]:[delay]),job.id,job.attempts]);
}

async function drain(kind:Lane,smtp:BookingSmtp,stopped:()=>boolean,batch:number) {
  const {table,payload}=lanes[kind];
  await execute(`UPDATE ${table} SET failed_at=UTC_TIMESTAMP(),last_error=?,smtp_in_flight=FALSE,
    smtp_snapshot=NULL,${payload}=NULL${kind==='customer'?',next_attempt=NULL':''}
    WHERE provider='managed' AND smtp_in_flight=TRUE AND next_attempt<=UTC_TIMESTAMP()`,[uncertainDelivery]);
  for (let index=0;index<batch&&!stopped();index++) {
    const job=await claim(kind);
    if (!job) return;
    let failure:{message:string;retry:boolean}|null=null;
    try {
      const account=openSmtpSnapshot(job.snapshot,kind+':'+job.id);
      const message=job.message();
      if (message) await smtp.send(account,message,job.messageId);
      else failure={message:'The verification link is expired or its signing key changed.',retry:false};
    } catch (error) { failure=describeSmtpFailure(error); }
    await finish(kind,job,failure?.message??null,!!failure?.retry&&job.attempts<maxAttempts);
  }
}

export async function runBookingEmailBatch() {
  const results=await Promise.allSettled([drain('admin',bookingSmtp,()=>false,2),drain('customer',bookingSmtp,()=>false,2)]);
  if (results.some(({status})=>status==='rejected')) throw new Error('Could not drain both booking email lanes.');
}
export function startBookingEmailDelivery(smtp:BookingSmtp=bookingSmtp,interval=2500) {
  let stopped=false;
  let inFlight:Promise<void>|undefined;
  const tick=()=>{
    if (stopped||inFlight) return;
    inFlight=Promise.allSettled([drain('admin',smtp,()=>stopped,6),drain('customer',smtp,()=>stopped,6)]).then((results)=>{
      if (results.some(({status})=>status==='rejected')) console.error('Booking email worker could not process the queue.');
    }).finally(()=>{inFlight=undefined;});
  };
  const timer=setInterval(tick,interval);
  timer.unref();
  tick();
  return async()=>{stopped=true;clearInterval(timer);await inFlight;};
}
