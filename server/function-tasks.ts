import { timingSafeEqual } from 'node:crypto';
import { runBookingEmailBatch } from './booking-email-delivery';
import { runEnquiryEmailBatch } from './enquiry-email';
import { runContactConfirmationBatch } from './contact-confirmation';
import { runSecurityTasks } from './security-operations';
import { pruneExpired } from './retention';

export function validTaskAuthorization(authorization:string|undefined) {
  const secret=process.env.CRON_SECRET;
  if (!secret||secret.length<24||!authorization?.startsWith('Bearer ')) return false;
  const supplied=Buffer.from(authorization.slice(7));
  const expected=Buffer.from(secret);
  return supplied.length===expected.length&&timingSafeEqual(supplied,expected);
}

let pending:Promise<void>|undefined;
export async function drainFunctionEmail() {
  if (!pending) pending=(async()=>{
    // Keep the same durable claims and retries used by the regular workers.
    const results=await Promise.allSettled([runBookingEmailBatch(),runEnquiryEmailBatch(),runContactConfirmationBatch()]);
    if (results.some(({status})=>status==='rejected')) throw new Error('Email queue invocation failed.');
  })().finally(()=>{pending=undefined;});
  return pending;
}
export async function runFunctionTasks(maintenance:boolean) {
  const jobs=[drainFunctionEmail(),runSecurityTasks(maintenance)];
  if (maintenance) jobs.push(pruneExpired().then(()=>{}));
  const results=await Promise.allSettled(jobs);
  if (results.some(({status})=>status==='rejected')) throw new Error('One or more scheduled tasks failed.');
}
