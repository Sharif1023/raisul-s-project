import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const resendEmails='https://api.resend.com/emails';
const email=z.email().max(254);
export type ResendMessage={from:string;to:string[];reply_to?:string;subject:string;text:string;html?:string;tags:{name:string;value:string}[]};

export function resendWebhookKey() {
  const secret=process.env.RESEND_WEBHOOK_SECRET?.trim();
  if(!secret||!/^whsec_[A-Za-z0-9_+/-]+={0,2}$/.test(secret))return;
  const key=Buffer.from(secret.slice(6),'base64');
  if(key.length>=16)return key;
}

export function resendSendingConfig() {
  const apiKey=process.env.RESEND_API_KEY?.trim();
  const from=process.env.RESEND_FROM?.trim();
  if(!apiKey||!/^re_[\w-]+$/.test(apiKey)||!from||!email.safeParse(from).success)return null;
  return {apiKey,from};
}

export function resendConfig() {
  return resendWebhookKey() ? resendSendingConfig() : null;
}

export class ResendSendError extends Error {
  constructor(readonly retryable:boolean) { super('Resend send failed.'); }
}

export async function sendWithResend(request:typeof fetch,apiKey:string,id:string,payload:string,category='website-enquiry') {
  const response=await request(resendEmails,{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
    headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json','Idempotency-Key':`${category}/${id}`},
    body:payload,
  });
  const result=await response.json().catch(()=>null);
  if(!response.ok) {
    throw new ResendSendError(response.status===408||response.status===429||response.status>=500||
      (response.status===409&&result?.name==='concurrent_idempotent_requests'));
  }
  const accepted=z.object({id:z.uuid()}).safeParse(result);
  if(!accepted.success)throw new ResendSendError(true);
  return accepted.data.id;
}

export function verifyResendSignature(body:Buffer,key:Buffer,headers:{id?:string;timestamp?:string;signature?:string},now=Date.now()) {
  const {id,timestamp,signature}=headers;
  if(!id||!timestamp||!signature||!/^\d{1,12}$/.test(timestamp)||Math.abs(now/1000-Number(timestamp))>300)return false;
  const digest=createHmac('sha256',key).update(`${id}.${timestamp}.`).update(body).digest();
  return signature.split(' ').some((value)=>{
    if(!value.startsWith('v1,'))return false;
    const supplied=Buffer.from(value.slice(3),'base64');
    return supplied.length===digest.length&&timingSafeEqual(supplied,digest);
  });
}

export const resendEventTypes=['email.delivered','email.bounced','email.failed','email.suppressed'] as const;
export const resendEventSchema=z.object({
  type:z.enum(resendEventTypes),
  created_at:z.iso.datetime({offset:true}),
  data:z.object({email_id:z.uuid(),to:z.array(email).length(1),tags:z.record(z.string(),z.string()).optional()}),
});
export type ResendEvent=z.infer<typeof resendEventSchema>;
