import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { Server } from 'node:http';
import test from 'node:test';
import type { BookingSmtp, SmtpAccount, SmtpMessage } from '../../server/managed-smtp';
import { seedTestAdmin, testAccount, testDatabase } from './database';

test('managed booking accounts, immutable routing, SMTP retries and Contact notifications', {timeout:60000}, async (t) => {
  process.env.SITE_ORIGIN='http://localhost:3000';
  process.env.BOOKING_SMTP_KEY=randomBytes(32).toString('base64');
  process.env.CONTACT_CONFIRMATION_SECRET=randomBytes(32).toString('hex');
  for (const name of ['SMTP_HOST','GMAIL_MAILBOX_KEY','RESEND_API_KEY','RESEND_FROM']) delete process.env[name];
  const database=await testDatabase();
  const {migrateDatabase}=await import('../../server/migrations');
  const {execute,rows}=await import('../../server/db');
  const {createApp}=await import('../../server/app');
  const {passwordHash}=await import('../../server/password');
  const {startBookingEmailDelivery}=await import('../../server/booking-email-delivery');
  const {publicSmtpAddress,sealSmtpSecret,openSmtpSecret}=await import('../../server/managed-smtp');
  const received=new Map<string,{account:SmtpAccount;message:SmtpMessage}>();
  let rejected=false;
  let ambiguousAttempts=0;
  let server:Server|undefined;
  let stopWorker:(()=>Promise<void>)|undefined;
  const googlePassword='abcd efgh ijkl mnop';
  const hostingPassword='Business-test password 123';
  const gmail='booking-fixture@gmail.com';
  const hosting='booking@business.example';
  const smtp:BookingSmtp={
    async verify(account) {
      if (![googlePassword.replaceAll(' ',''),hostingPassword].includes(account.password)) {
        throw Object.assign(new Error('contains a secret '+account.password),{code:'EAUTH',responseCode:535});
      }
    },
    async send(account,message,id) {
      await this.verify(account);
      if (message.to==='temporary@example.test'&&!rejected) {
        rejected=true; throw Object.assign(new Error('Temporary fixture rejection'),{responseCode:451});
      }
      if (message.to==='ambiguous@example.test') {
        ambiguousAttempts++;
        throw Object.assign(new Error('Dropped after DATA'),{code:'ESOCKET',command:'CONN'});
      }
      assert.ok(!received.has(id),'A message ID was submitted twice');
      received.set(id,{account,message});
    },
  };
  let base='';
  let cookie='';
  async function start() {
    server=createApp({bookingSmtp:smtp}).listen(0,'127.0.0.1');
    await once(server,'listening');
    const address=server.address();
    assert.ok(address&&typeof address==='object');
    base=`http://127.0.0.1:${address.port}`;
  }
  async function close() {
    if (server) await new Promise<void>((resolve,reject)=>server!.close((error)=>error?reject(error):resolve()));
    server=undefined;
  }
  t.after(async()=>{try{await stopWorker?.();await close();}finally{await database.dispose();}});
  const settings='/api/admin/booking-email';
  const request=(path:string,method='GET',body?:unknown,session=cookie)=>fetch(base+path,{
    method,headers:{origin:process.env.SITE_ORIGIN!,...(session?{cookie:session}:{}),...(body!==undefined?{'content-type':'application/json'}:{})},
    ...(body!==undefined?{body:JSON.stringify(body)}:{}),
  });
  async function check(path:string,method='GET',body?:unknown,expected=200,session=cookie) {
    const response=await request(path,method,body,session);
    const content=await response.text();
    assert.equal(response.status,expected,content);
    return content?JSON.parse(content):null;
  }
  async function book(email:string) {
    const {slots}=await check('/api/consultations');
    const input={id:randomUUID(),name:'<Fixture & Customer>',email,website:'',phone:'+12025550128',service:'Google Ads',
      goal:'Sales',subject:'Follow-up',channels:['Google Ads'],slot:slots[0],visitorTimeZone:'Europe/London',
      answers:{'business-goal':['Sales'],'monthly-budget':'$1K–$5K','decision-maker':'Yes'}};
    const result=await check('/api/consultations','POST',input,202);
    assert.equal(result.slot,input.slot);
    return {input,result};
  }
  async function until(predicate:()=>boolean|Promise<boolean>) {
    for (let attempt=0;attempt<100;attempt++) {
      if (await predicate()) return;
      await new Promise((resolve)=>setTimeout(resolve,45));
    }
    assert.fail('Expected delivery state was not reached');
  }
  function deliveredTo(address:string) {
    return [...received.values()].find(({message})=>message.to===address);
  }
  await migrateDatabase();
  await seedTestAdmin();
  await start();
  assert.ok(publicSmtpAddress('8.8.8.8'));
  assert.ok(publicSmtpAddress('2606:4700::1'));
  for (const ip of ['127.0.0.1','169.254.169.254','100.64.0.3','::1','::ffff:127.0.0.1','fc00::5','2001:db8::7']) {
    assert.equal(publicSmtpAddress(ip),false);
  }
  const sealed=sealSmtpSecret('fixture','scope-1');
  assert.equal(openSmtpSecret(sealed,'scope-1'),'fixture');
  assert.throws(()=>openSmtpSecret(sealed,'scope-2'));

  await check(settings,'GET',undefined,401);
  const editor={ email:'editor-booking@example.test',password:testAccount.password };
  await execute("INSERT INTO team_users (name,email,role,password_hash) VALUES ('Booking editor',?,'editor',?)",
    [editor.email,await passwordHash(editor.password)]);
  const other=await request('/api/admin/login','POST',editor);
  assert.equal(other.status,200);
  await check(settings,'GET',undefined,403,other.headers.get('set-cookie')!.split(';')[0]);
  const login=await request('/api/admin/login','POST',testAccount);
  assert.equal(login.status,200);
  cookie=login.headers.get('set-cookie')!.split(';')[0];
  const googleInput={provider:'gmail',sender:gmail,password:googlePassword};
  const hostingInput={provider:'hosting',sender:hosting,password:hostingPassword,host:'mail.business.example',
    port:2525,security:'starttls',username:'cpanel-booking'};
  const {id:first}=await check(settings,'POST',googleInput,201);
  const {id:second}=await check(settings,'POST',hostingInput,201);
  const {id:broken}=await check(settings,'POST',{...hostingInput,username:'invalid',password:'DO-NOT-LEAK'},201);
  const failed=await check(`${settings}/${broken}/activate`,'POST',{revision:1},422);
  assert.match(failed.error,/sign-in failed/);
  assert.doesNotMatch(JSON.stringify(failed),/DO-NOT-LEAK/);
  assert.equal((await check('/api/admin/enquiry-email')).smtp.state,'failed');
  await check(`${settings}/${first}/verify`,'POST',{revision:1},204);
  await check(`${settings}/${second}/test`,'POST',{revision:1,recipient:'test@example.test'},204);
  assert.equal(deliveredTo('test@example.test')?.account.sender,hosting);
  const contactSettings='/api/admin/enquiry-email';
  assert.equal((await check(contactSettings)).smtp.state,'inactive');
  const configured=await check(settings);
  assert.equal(configured.accounts.filter((entry:{connectionStatus:string})=>entry.connectionStatus==='connected').length,2);
  assert.equal(configured.activeId,null);
  assert.doesNotMatch(JSON.stringify(configured),/password_sealed|DO-NOT-LEAK|Business-test password|abcd/);
  await check(`${settings}/${second}`,'PUT',{...hostingInput,host:'other.business.example',password:'',revision:1},400);
  await check(`${settings}/${first}/activate`,'POST',{revision:1},204);

  const preferences=await check(contactSettings+'/preferences','PUT',{enabled:true,recipient:'inbox@example.test'});
  assert.equal(preferences.smtp.state,'active');
  assert.equal(preferences.smtp.address,gmail);
  assert.equal(preferences.recipient,'inbox@example.test');
  assert.equal(preferences.visitorConfirmationConfigured,true);

  const firstBooking=await book('temporary@example.test');
  // Queue twice using the same id, as happens when the browser retries after a lost response.
  await check('/api/consultations','POST',firstBooking.input,202);
  await check(`${settings}/${second}/activate`,'POST',{revision:1},204);
  await check(`${settings}/${first}`,'DELETE',{revision:1},204);
  const secondBooking=await book('second@example.test');
  const thirdBooking=await book('ambiguous@example.test');
  const contactEnquiry={...thirdBooking.input,id:randomUUID(),email:'enquiry@example.test',slot:null};
  await check('/api/consultations','POST',contactEnquiry,202);
  const [contact]=await rows<{provider:string}>('SELECT provider FROM enquiry_email_confirmations WHERE enquiry_id=?',[contactEnquiry.id]);
  assert.equal(contact.provider,'managed');

  const [queued]=await rows<{smtp_snapshot:Buffer}>('SELECT smtp_snapshot FROM enquiry_email_confirmations WHERE enquiry_id=?',[firstBooking.input.id]);
  assert.ok(Buffer.isBuffer(queued.smtp_snapshot));
  assert.equal(queued.smtp_snapshot.includes(Buffer.from('abcdefghijklmnop')),false);
  await close();await start();
  const persisted=await check(settings);
  assert.equal(persisted.activeId,second);
  assert.ok(persisted.accounts.some((account:{id:string})=>account.id===second));

  stopWorker=startBookingEmailDelivery(smtp,35);
  await until(async()=>{
    const [retry]=await rows<{last_error:string|null;smtp_in_flight:number}>('SELECT last_error,smtp_in_flight FROM enquiry_email_confirmations WHERE enquiry_id=?',[firstBooking.input.id]);
    return !!retry.last_error&&!retry.smtp_in_flight;
  });
  await execute('UPDATE enquiry_email_confirmations SET next_attempt=UTC_TIMESTAMP() WHERE enquiry_id=?',[firstBooking.input.id]);
  await until(()=>!!deliveredTo('temporary@example.test')&&!!deliveredTo('second@example.test')&&
    received.has('booking-admin-'+firstBooking.input.id)&&received.has('booking-admin-'+secondBooking.input.id)&&ambiguousAttempts===1);
  await until(()=>!!deliveredTo('inbox@example.test')&&!!deliveredTo(contactEnquiry.email));
  assert.equal(deliveredTo('inbox@example.test')?.account.sender,hosting);
  assert.equal(deliveredTo('inbox@example.test')?.message.replyTo,contactEnquiry.email);
  const visitor=deliveredTo('temporary@example.test')!;
  assert.equal(visitor.account.sender,gmail);
  assert.equal(visitor.account.port,465);
  assert.equal(visitor.account.security,'ssl');
  assert.equal(received.get('booking-admin-'+firstBooking.input.id)?.message.to,gmail);
  assert.equal(deliveredTo('second@example.test')?.account.sender,hosting);
  assert.equal(received.get('booking-admin-'+secondBooking.input.id)?.message.to,hosting);
  assert.match(visitor.message.html!,/&lt;Fixture &amp; Customer&gt;/);
  assert.match(visitor.message.text,/Europe\/London/);
  assert.match(visitor.message.text,/30 minutes/);
  assert.match(visitor.message.subject,/Consultation Booking Is Confirmed/);
  assert.ok(visitor.message.text.includes(firstBooking.input.id));
  const link=visitor.message.text.match(/#request=([^&\s]+)&token=([a-f0-9]{64})/);
  assert.ok(link);
  assert.equal((await check('/api/contact-confirmation/verify','POST',{reference:link[1],token:link[2]})).status,'verified');
  await until(async()=> (await check(settings)).deliveries.some((job:{id:string;kind:string;status:string})=>
    job.id===thirdBooking.input.id&&job.kind==='customer'&&job.status==='failed'));
  const latest=await check(settings);
  assert.ok(latest.deliveries.some((job:{id:string;kind:string;attempts:number;status:string})=>
    job.id===firstBooking.input.id&&job.kind==='customer'&&job.attempts===2&&job.status==='accepted'));
  assert.equal(ambiguousAttempts,1);
  await check(`${settings}/${second}`,'PUT',{...hostingInput,sender:'updated@business.example',password:'',revision:1},204);
  assert.equal((await check(settings)).accounts.find((account:{id:string})=>account.id===second).connectionStatus,'connected');
  await check(`${settings}/${second}`,'DELETE',{revision:2},204);
  const paused=await book('paused@example.test');
  assert.equal(paused.result.confirmation.status,'unavailable');
  assert.ok((await check(settings)).deliveries.some((job:{id:string;status:string})=>job.id===paused.input.id&&job.status==='failed'));
});
