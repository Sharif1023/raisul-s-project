import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { GmailAccount } from '../../server/gmail-smtp';
import type { ResendMessage } from '../../server/resend';
import { seedTestAdmin,testAccount,testDatabase } from './database';

test('the panel Gmail account sends both enquiry notices and visitor confirmations', {timeout:45000}, async(t)=>{
  const origin=process.env.SITE_ORIGIN='http://localhost:3000';
  const key=process.env.GMAIL_MAILBOX_KEY=randomBytes(32).toString('base64');
  process.env.CONTACT_CONFIRMATION_SECRET=randomBytes(32).toString('hex');
  for(const name of ['RESEND_API_KEY','RESEND_FROM','RESEND_WEBHOOK_SECRET','SMTP_HOST','SMTP_FROM','SMTP_USER','SMTP_PASSWORD']) {
    delete process.env[name];
  }
  const database=await testDatabase();
  let server:import('node:http').Server|undefined;
  let stopWorkers=async()=>{};
  t.after(async()=>{
    try {
      await stopWorkers();
      if(server)await new Promise<void>((resolve,reject)=>server!.close((error)=>error?reject(error):resolve()));
    } finally {await database.dispose();}
  });
  const {migrateDatabase}=await import('../../server/migrations');
  const {execute,rows}=await import('../../server/db');
  const {createApp}=await import('../../server/app');
  const {gmailTransport}=await import('../../server/gmail-smtp');
  const {startEnquiryEmailDelivery}=await import('../../server/enquiry-email');
  const {startContactConfirmationDelivery}=await import('../../server/contact-confirmation');
  await migrateDatabase();
  await seedTestAdmin();
  const verified:GmailAccount[]=[];
  server=createApp({verifyGmail:async(mailbox)=>{verified.push(mailbox);}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const listening=server.address();
  assert.ok(listening&&typeof listening!=='string');
  const base=`http://127.0.0.1:${listening.port}`;
  let cookie='';
  const request=(path:string,method='GET',body?:unknown)=>fetch(base+path,{
    method,headers:{origin,cookie,...(body===undefined?{}:{'Content-Type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  const settings='/api/admin/enquiry-email';
  const enquiry=(email:string)=>({id:randomUUID(),name:'Test Visitor',email,service:'Google Ads',goal:'Test message'});
  const first='studio-test-mailbox@gmail.com', second='replacement-test-mailbox@gmail.com';
  const login=await request('/api/admin/login','POST',testAccount);
  assert.equal(login.status,200);
  cookie=login.headers.get('set-cookie')!.split(';')[0];

  const sent:Array<{mailbox:GmailAccount;message:ResendMessage;id:string}>=[];
  const failedAttempts=new Map<string,string>();
  const send=async(mailbox:GmailAccount,message:ResendMessage,id:string)=>{
    if(message.to[0]==='booking@example.test'&&!failedAttempts.has(id)) {
      failedAttempts.set(id,message.text);
      throw Object.assign(new Error('Temporary SMTP rejection'),{responseCode:451});
    }
    sent.push({mailbox,message,id});
  };
  const unexpectedResend:typeof fetch=async()=>assert.fail('Unbound Gmail messages must not use Resend.');
  function startWorkers() {
    const stops=[startEnquiryEmailDelivery(unexpectedResend,send),startContactConfirmationDelivery(unexpectedResend,send)];
    stopWorkers=async()=>{await Promise.all(stops.map((stop)=>stop()));};
  }
  async function waitFor(check:()=>Promise<boolean>|boolean) {
    for(let attempt=0;attempt<160;attempt++) {
      if(await check())return;
      await new Promise((resolve)=>setTimeout(resolve,50));
    }
    assert.fail('Timed out waiting for the Gmail worker.');
  }
  async function connect(recipient:string,password:string) {
    const saved=await request(settings,'PUT',{recipient,enabled:true,gmailAppPassword:password});
    assert.equal(saved.status,200,await saved.clone().text());
    const result=await saved.json();
    assert.equal(result.provider,'gmail');
    assert.equal(result.visitorConfirmationConfigured,true);
  }

  startWorkers();
  assert.equal((await request(settings,'PUT',{recipient:first,enabled:true})).status,200);
  const old=enquiry('queued-before-gmail@example.test');
  assert.equal((await request('/api/enquiries','POST',old)).status,202);
  assert.equal(sent.length,0);
  await connect(first,'abcd efgh ijkl mnop');
  assert.deepEqual(verified.at(-1),{address:first,appPassword:'abcdefghijklmnop'});
  const transport=gmailTransport(verified[0]);
  assert.deepEqual(transport.options.auth,{user:first,pass:'abcdefghijklmnop'});
  assert.equal(transport.options.host,'smtp.gmail.com');
  assert.equal(transport.options.port,465);
  assert.equal(transport.options.secure,true);
  transport.close();
  await waitFor(()=>sent.some(({id})=>id===`enquiry-${old.id}`));

  const slots=await (await request('/api/consultations')).json();
  assert.ok(slots.slots[0]);
  const booking={...enquiry('booking@example.test'),phone:'+12025550128',channels:['Google Ads'],visitorTimeZone:'Asia/Dhaka',
    slot:slots.slots[0],answers:{'business-goal':['Leads'],'monthly-budget':'$1K–$5K','decision-maker':'Yes'}};
  const submitted=await request('/api/consultations','POST',booking);
  assert.equal(submitted.status,202,await submitted.clone().text());
  const bookingReference=(await submitted.json()).confirmation.reference;
  await waitFor(async()=>{
    const [job]=await rows<{retryScheduled:number}>(`SELECT (smtp_in_flight=FALSE AND attempts=1 AND next_attempt>UTC_TIMESTAMP()) AS retryScheduled
      FROM enquiry_email_confirmations WHERE enquiry_id=?`,[booking.id]);
    return failedAttempts.size===1&&job?.retryScheduled===1;
  });
  await execute('UPDATE enquiry_email_confirmations SET next_attempt=UTC_TIMESTAMP() WHERE enquiry_id=?',[booking.id]);
  await waitFor(()=>sent.some(({id})=>id===`enquiry-${booking.id}`)&&sent.some(({message})=>message.to[0]===booking.email));
  const initial=sent.find(({id})=>id===`enquiry-${old.id}`)!;
  const notification=sent.find(({id})=>id===`enquiry-${booking.id}`)!;
  const confirmation=sent.find(({message})=>message.to[0]===booking.email)!;
  for(const notice of [initial,notification]) {
    assert.equal(notice.mailbox.address,first);
    assert.deepEqual(notice.message.to,[first]);
    assert.match(notice.message.from,/<studio-test-mailbox@gmail\.com>/);
  }
  assert.equal(notification.message.reply_to,booking.email);
  assert.equal(confirmation.message.from,first);
  assert.equal(confirmation.mailbox.address,first);
  assert.equal(confirmation.message.text,failedAttempts.get(confirmation.id));
  assert.match(confirmation.message.html!,/Confirm my email/);
  const url=new URL(confirmation.message.text.split('\n').find((line)=>line.startsWith(origin))!);
  const fragment=new URLSearchParams(url.hash.slice(1));
  assert.equal(fragment.get('request'),bookingReference);
  assert.equal((await request('/api/contact-confirmation/verify','POST',{
    reference:bookingReference,token:fragment.get('token'),
  })).status,200);

  await stopWorkers();
  const queued=enquiry('still-queued@example.test');
  assert.equal((await request('/api/enquiries','POST',queued)).status,202);
  await connect(second,'qrst uvwx yzab cdef');
  const next=enquiry('after-switch@example.test');
  assert.equal((await request('/api/enquiries','POST',next)).status,202);
  startWorkers();
  await waitFor(()=>sent.some(({id})=>id===`enquiry-${next.id}`)&&sent.some(({message})=>message.to[0]===next.email));
  assert.equal(sent.find(({id})=>id===`enquiry-${next.id}`)!.message.to[0],second);
  assert.equal(sent.find(({message})=>message.to[0]===next.email)!.mailbox.address,second);
  assert.ok(!sent.some(({id,message})=>id===`enquiry-${queued.id}`||message.to[0]===queued.email));
  const [oldConfirmation]=await rows<{failed_at:Date|null}>('SELECT failed_at FROM enquiry_email_confirmations WHERE enquiry_id=?',[queued.id]);
  assert.ok(oldConfirmation.failed_at);
  const delivery=await (await request(settings)).json();
  assert.equal(delivery.relayAccepted,3);

  process.env.GMAIL_MAILBOX_KEY=randomBytes(32).toString('base64');
  process.env.RESEND_API_KEY='re_gmail_fallback_must_not_send';
  process.env.RESEND_FROM='legacy@example.test';
  const locked=await request('/api/enquiries','POST',enquiry('unreadable-mailbox@example.test'));
  assert.equal(locked.status,202);
  assert.equal((await locked.json()).confirmation.status,'unavailable');
  process.env.GMAIL_MAILBOX_KEY=key;
  delete process.env.RESEND_API_KEY;
  delete process.env.RESEND_FROM;
});
