import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { seedTestAdmin, testAccount, testDatabase } from './database';
import type { GmailMailbox } from '../../server/gmail-mailbox';

test('admin Gmail setup verifies both addresses, encrypts credentials, and updates public contact links', {timeout:45000}, async(t)=>{
  const origin=process.env.SITE_ORIGIN='http://localhost:3000';
  const mailboxKey=randomBytes(32).toString('base64');
  process.env.CONTACT_CONFIRMATION_SECRET=randomBytes(32).toString('hex');
  delete process.env.GMAIL_MAILBOX_KEY;

  const database=await testDatabase();
  let server:import('node:http').Server|undefined;
  t.after(async ()=>{
    try { if(server)await new Promise<void>((resolve,reject)=>server!.close((error)=>error?reject(error):resolve())); }
    finally { await database.dispose(); }
  });
  const {migrateDatabase}=await import('../../server/migrations');
  const {execute,rows}=await import('../../server/db');
  const {createApp}=await import('../../server/app');
  const {readGmailMailbox,GmailMailboxUnavailableError}=await import('../../server/gmail-mailbox');
  await migrateDatabase();
  await seedTestAdmin();

  const checked:GmailMailbox[]=[];
  server=createApp({verifyGmail:async (mailbox)=>{
    checked.push(mailbox);
    if(mailbox.appPassword==='rejectauth000000')throw Object.assign(new Error('Simulated Gmail auth failure'),{code:'EAUTH'});
  }}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const listening=server.address();
  assert.ok(listening&&typeof listening!=='string');
  const base='http://127.0.0.1:'+listening.port;
  const settings='/api/admin/enquiry-email';
  const first='rmltest'+randomBytes(6).toString('hex')+'@gmail.com';
  const second='rmltest'+randomBytes(6).toString('hex')+'@gmail.com';
  let cookie='';
  const request=(path:string,method='GET',body?:unknown)=>fetch(base+path,{
    method,headers:{origin,cookie,...(body===undefined?{}:{'Content-Type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  const save=(recipient:string,enabled:boolean,gmailAppPassword?:string)=>request(settings,'PUT',{recipient,enabled,gmailAppPassword});
  async function responseJson(response:Response, status=200) {
    const body=await response.text();
    assert.equal(response.status,status,body);
    assert.doesNotMatch(body,/abcdefghijklmnop|bcdefghijklmnopq|rejectauth000000/);
    return JSON.parse(body);
  }

  assert.equal((await save(first,true,'abcd efgh ijkl mnop')).status,401);
  const login=await request('/api/admin/login','POST',testAccount);
  assert.equal(login.status,200);
  cookie=login.headers.get('set-cookie')!.split(';')[0];
  const draft=await responseJson(await request('/api/admin/content'));
  const original=await responseJson(await request('/api/site'));
  const legacy=await responseJson(await save('legacy@example.test',true));
  assert.equal(legacy.recipient,'legacy@example.test');
  assert.deepEqual(legacy.gmail,{configured:false,active:false,encryptionConfigured:false,address:null});

  await responseJson(await save(first,true,'abcd efgh ijkl mnop'),503);
  assert.equal(checked.length,0);
  process.env.GMAIL_MAILBOX_KEY=mailboxKey;
  await responseJson(await save('legacy@example.test',true,'abcd efgh ijkl mnop'),400);
  await responseJson(await save(first,true,'too short'),400);
  await responseJson(await save(first,true,'rejectauth000000'),400);
  assert.equal((await responseJson(await request(settings))).recipient,'legacy@example.test');
  assert.equal(checked.length,1);

  const connected=await responseJson(await save(first.toUpperCase(),true,'abcd efgh ijkl mnop'));
  assert.deepEqual(checked.at(-1),{address:first,appPassword:'abcdefghijklmnop'});
  assert.deepEqual(connected.gmail,{configured:true,active:true,encryptionConfigured:true,address:first});
  assert.equal(connected.provider,'gmail');
  assert.equal(connected.visitorConfirmationConfigured,true);
  const [[persisted],publicSite]=await Promise.all([
    rows<{gmail_app_password:Buffer}>('SELECT gmail_app_password FROM enquiry_email_settings WHERE id=1'),
    request('/api/site').then((response)=>responseJson(response)),
  ]);
  assert.equal(persisted.gmail_app_password.length,44);
  assert.equal(persisted.gmail_app_password.includes(Buffer.from('abcdefghijklmnop')),false);
  assert.ok(Object.values(publicSite.site.fields).includes('mailto:'+first));
  assert.notDeepEqual(publicSite.site.fields,original.site.fields);
  assert.deepEqual((await responseJson(await request('/api/admin/content'))).site,draft.site);

  assert.equal((await responseJson(await save(first,false))).enabled,false);
  assert.equal((await responseJson(await request(settings))).visitorConfirmationConfigured,true);
  assert.equal(checked.length,2);
  await responseJson(await save(second,true),400);
  assert.equal((await readGmailMailbox())?.address,first);
  const switched=await responseJson(await save(second,true,'bcde fghi jklm nopq'));
  assert.equal(switched.gmail.address,second);
  assert.deepEqual(await readGmailMailbox(),{address:second,appPassword:'bcdefghijklmnopq'});
  assert.ok(Object.values((await responseJson(await request('/api/site'))).site.fields).includes('mailto:'+second));
  assert.deepEqual((await responseJson(await request('/api/admin/content'))).site,draft.site);

  process.env.GMAIL_MAILBOX_KEY=randomBytes(32).toString('base64');
  await assert.rejects(readGmailMailbox,GmailMailboxUnavailableError);
  assert.deepEqual((await responseJson(await request(settings))).gmail,
    {configured:true,active:false,encryptionConfigured:true,address:second});
  process.env.GMAIL_MAILBOX_KEY=mailboxKey;
  await execute('UPDATE enquiry_email_settings SET recipient=? WHERE id=1',[first]);
  await assert.rejects(readGmailMailbox,GmailMailboxUnavailableError);
});
