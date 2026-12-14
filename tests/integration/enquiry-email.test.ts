import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac,randomBytes,randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { seedTestAdmin,testAccount,testDatabase } from './database';
import type { ResendMessage } from '../../server/resend';

const gmail=()=>`${randomUUID()}@gmail.com`;

test('Home and Contact enqueue to the saved recipient and reconcile signed Resend events', {timeout:45000}, async(t)=>{
  const origin=process.env.SITE_ORIGIN='http://localhost:3000';
  const key=randomBytes(32);
  const apiKey='re_'+randomUUID();
  const from='notifications@example.test';
  Object.assign(process.env,{RESEND_API_KEY:apiKey,RESEND_FROM:from,RESEND_WEBHOOK_SECRET:'whsec_'+key.toString('base64')});
  const database=await testDatabase();
  let server:import('node:http').Server|undefined;
  let stop=async()=>{};
  t.after(async()=>{
    try {await stop();if(server)await new Promise<void>((resolve,reject)=>server!.close((error)=>error?reject(error):resolve()));}
    finally {await database.dispose();}
  });
  const {migrateDatabase,loadMigrations}=await import('../../server/migrations');
  const {execute,rows}=await import('../../server/db');
  const migrations=await loadMigrations();
  await migrateDatabase({migrations:migrations.filter(({version})=>version<10)});
  const legacyId=randomUUID();
  await execute(`INSERT INTO enquiries (id,name,email,website,service,goal) VALUES (?,? ,?,'','Google Ads','Legacy message')`,
    [legacyId,'Earlier Visitor','visitor@example.test']);
  await execute('INSERT INTO enquiry_email_jobs (enquiry_id,attempts,next_attempt) VALUES (?,1,UTC_TIMESTAMP())',[legacyId]);
  await migrateDatabase();
  await seedTestAdmin();
  const {createApp}=await import('../../server/app');
  const {startEnquiryEmailDelivery}=await import('../../server/enquiry-email');
  server=createApp().listen(0,'127.0.0.1');
  await once(server,'listening');
  const address=server.address();assert.ok(address&&typeof address!=='string');
  const base=`http://127.0.0.1:${address.port}`;
  let cookie='';
  const request=(path:string,method='GET',body?:unknown)=>fetch(base+path,{
    method,headers:{origin,cookie,...(body===undefined?{}:{'Content-Type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  const login=await request('/api/admin/login','POST',testAccount);
  assert.equal(login.status,200);
  cookie=login.headers.get('set-cookie')!.split(';')[0];
  const settings='/api/admin/enquiry-email';
  const save=async(recipient:string,enabled=true)=>{
    const response=await request(settings,'PUT',{recipient,enabled});assert.equal(response.status,200);
    assert.equal((await response.json()).recipient,recipient);
  };
  const stats=async()=> (await request(settings)).json();
  const lead=(goal:string,subject='')=>({id:randomUUID(),name:'Website Visitor',email:'visitor@example.test',website:'',service:'Google Ads',goal,subject});
  const first=gmail(),second=gmail();
  assert.equal((await request(settings,'PUT',{recipient:'invalid-address',enabled:true})).status,400);
  await save('');
  const skipped=lead('Store this without email');
  assert.equal((await request('/api/enquiries','POST',skipped)).status,202);
  assert.equal((await rows('SELECT enquiry_id FROM enquiry_email_jobs WHERE enquiry_id=?',[skipped.id])).length,0);
  await save(first);
  const original=lead('First complete Home message','Campaign questions');
  const duplicate=await Promise.all([request('/api/enquiries','POST',original),request('/api/enquiries','POST',original)]);
  assert.deepEqual(duplicate.map(({status})=>status),[202,202]);
  await save(second);
  assert.equal((await stats()).recipient,second);
  const next=lead('Follow-up Home message');
  assert.equal((await request('/api/enquiries','POST',next)).status,202);
  const contact={...lead('Book a consultation'),phone:'+12025550128',channels:['Google Ads'],slot:null,visitorTimeZone:'Asia/Dhaka',
    answers:{'business-goal':['Leads'],'monthly-budget':'$1K–$5K','decision-maker':'Yes'}};
  assert.equal((await request('/api/consultations','POST',contact)).status,202);
  assert.equal((await request('/api/consultations','POST',contact)).status,202);
  const expiring=lead('Do not resend after the idempotency window');
  assert.equal((await request('/api/enquiries','POST',expiring)).status,202);
  await execute(`UPDATE enquiry_email_jobs SET provider='resend',attempts=1,first_attempt_at=TIMESTAMPADD(HOUR,-24,UTC_TIMESTAMP()) WHERE enquiry_id=?`,[expiring.id]);

  async function webhook(type:string,enquiryId:string,emailId:string,recipient:string,createdAt=new Date().toISOString(),valid=true) {
    const body=JSON.stringify({type,created_at:createdAt,data:{email_id:emailId,to:[recipient],tags:{enquiry_id:enquiryId}}});
    const id=randomUUID(),timestamp=String(Math.floor(Date.now()/1000));
    const signature=createHmac('sha256',key).update(`${id}.${timestamp}.${body}`).digest('base64');
    return fetch(base+'/api/webhooks/resend',{method:'POST',body,headers:{'Content-Type':'application/json',
      'svix-id':id,'svix-timestamp':timestamp,'svix-signature':`v1,${valid?signature:'invalid'}`}});
  }
  const sent=new Map<string,{message:ResendMessage;id:string;payload:string;key:string;calls:number}>();
  const send:typeof fetch=async(url,init)=>{
    assert.equal(url,'https://api.resend.com/emails');
    const headers=new Headers(init?.headers);
    assert.equal(headers.get('Authorization'),`Bearer ${apiKey}`);
    const payload=String(init?.body);
    const message=JSON.parse(payload) as ResendMessage;
    const enquiryId=message.tags.find(({name})=>name==='enquiry_id')!.value;
    const key=headers.get('idempotency-key')!;
    const previous=sent.get(enquiryId);
    if(previous) {
      assert.equal(payload,previous.payload);
      assert.equal(key,previous.key);
      previous.calls++;
      return Response.json({id:previous.id});
    }
    const id=randomUUID();
    sent.set(enquiryId,{message,id,payload,key,calls:1});
    if(enquiryId===next.id)return Response.json({name:'rate_limit_exceeded'},{status:429});
    if(enquiryId===contact.id)assert.equal((await webhook('email.delivered',enquiryId,id,message.to[0])).status,200);
    return Response.json({id});
  };
  stop=startEnquiryEmailDelivery(send);
  async function waitFor(check:()=>Promise<boolean>) {
    for(let attempt=0;attempt<180;attempt++) {
      if(await check())return;
      await new Promise((resolve)=>setTimeout(resolve,50));
    }
    throw Error('Timed out waiting for the email queue.');
  }
  await waitFor(async()=>sent.size===3&&(await stats()).delivered===1);
  assert.equal((await stats()).accepted,1);
  assert.deepEqual(sent.get(original.id)?.message.to,[first]);
  assert.deepEqual(sent.get(next.id)?.message.to,[second]);
  assert.deepEqual(sent.get(contact.id)?.message.to,[second]);
  assert.match(sent.get(original.id)!.message.subject,/Campaign questions/);
  assert.match(sent.get(original.id)!.message.text,/Form source: Home page enquiry form\nSubmitted: .+\nName: Website Visitor\nEmail: visitor@example\.test/);
  assert.match(sent.get(original.id)!.message.text,/First complete Home message/);
  assert.equal(sent.get(original.id)?.message.reply_to,original.email);
  assert.match(sent.get(contact.id)!.message.text,/Contact page enquiry form[\s\S]*Consultation answers:[\s\S]*\$1K–\$5K/);
  assert.equal((await webhook('email.delivered',original.id,sent.get(original.id)!.id,first,undefined,false)).status,400);
  assert.equal((await stats()).delivered,1);
  assert.equal((await webhook('email.delivered',original.id,sent.get(original.id)!.id,first)).status,200);
  await webhook('email.bounced',original.id,sent.get(original.id)!.id,first,new Date(Date.now()-60000).toISOString());
  assert.equal((await stats()).delivered,2);
  await execute('UPDATE enquiry_email_jobs SET next_attempt=UTC_TIMESTAMP() WHERE enquiry_id=?',[next.id]);
  await waitFor(async()=>sent.get(next.id)?.calls===2&&(await stats()).accepted===1);
  assert.equal((await webhook('email.bounced',next.id,sent.get(next.id)!.id,second)).status,200);
  const final=await stats();
  assert.deepEqual([final.waiting,final.delivered,final.failed],[0,2,3]);
  assert.equal((await rows('SELECT id FROM enquiries')).length,6);
  assert.equal((await rows('SELECT id FROM enquiries WHERE id=? AND goal=?',[legacyId,'Legacy message'])).length,1);
});
