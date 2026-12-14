import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { totpAtCounter } from '../../server/totp';
import { seedTestAdmin, testAccount, testDatabase } from './database';

function decodeBase32(code:string) {
  const bytes:number[]=[];
  let bits=0,accumulator=0;
  for(const letter of code) {
    accumulator=(accumulator<<5)|'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(letter);
    bits+=5;
    if(bits>=8){bits-=8;bytes.push((accumulator>>>bits)&255);}
  }
  return Buffer.from(bytes);
}

test('admin authentication protections run against a disposable schema',{timeout:45000},async(t)=>{
  process.env.SITE_ORIGIN='http://localhost:3000';
  process.env.TRUSTED_CLIENT_IP_HEADER='x-real-ip';
  const secretKey=randomBytes(32).toString('base64');
  process.env.SECURITY_TOTP_KEY=secretKey;
  const database=await testDatabase();
  let server:import('node:http').Server|undefined;
  t.after(async()=>{
    try {if(server)await new Promise<void>((resolve,reject)=>server!.close((error)=>error?reject(error):resolve()));}
    finally {await database.dispose();}
  });
  const {migrateDatabase}=await import('../../server/migrations');
  const {execute,rows}=await import('../../server/db');
  await migrateDatabase();await seedTestAdmin();
  const {createApp}=await import('../../server/app');
  server=createApp().listen(0,'127.0.0.1');await once(server,'listening');
  const address=server.address();
  assert.ok(address&&typeof address!=='string');
  const origin=`http://127.0.0.1:${address.port}`;
  const baseIp='198.51.100.45';
  const agent='Mozilla/5.0 (Windows NT 10.0) Chrome/131.0.0.0';
  type Options={cookie?:string;ip?:string;ua?:string};
  function request(path:string,body?:unknown,{cookie='',ip=baseIp,ua=agent}:Options={}) {
    return fetch(origin+'/api/admin'+path,{
      method:body===undefined?'GET':'POST',
      headers:{origin:process.env.SITE_ORIGIN!,'x-forwarded-for':ip,'user-agent':ua,...(cookie?{cookie}:{}),
        ...(body===undefined?{}:{'content-type':'application/json'})},
      ...(body===undefined?{}:{body:JSON.stringify(body)}),
    });
  }
  const cookieFrom=(response:Response)=>response.headers.get('set-cookie')?.split(';')[0]??'';
  let password=testAccount.password;
  const login=(email=testAccount.email,options?:Options)=>request('/login',{email,password},options);
  const issueChallenge=async(email=testAccount.email,options?:Options)=>{
    const response=await login(email,options);
    assert.equal(response.status,200);
    assert.equal(cookieFrom(response),'');
    const {twoFactorRequired,challenge}=await response.json();
    assert.equal(twoFactorRequired,true);
    assert.match(challenge,/^[a-f\d]{64}$/);
    return challenge as string;
  };
  let session='',seed=Buffer.alloc(0),recovery:string[]=[];

  await t.test('enrollment requires password and a fresh code, seals the seed and rotates all sessions',async()=>{
    const old=await login(),other=await login();
    assert.equal(old.status,200);assert.equal(other.status,200);
    const previous=cookieFrom(old),secondary=cookieFrom(other);
    assert.ok(previous&&secondary&&previous!==secondary);
    assert.deepEqual(await (await request('/2fa',undefined,{cookie:previous})).json(),{enabled:false,configured:true});
    assert.equal((await request('/2fa/setup',{password:'bad'},{cookie:previous})).status,400);
    const setup=await request('/2fa/setup',{password},{cookie:previous});
    assert.equal(setup.status,200);
    assert.match(setup.headers.get('cache-control')||'',/no-store/);
    const detail=await setup.json();
    assert.match(detail.qrCode,/^data:image\/png;base64,iVBOR/);
    assert.match(detail.uri,/^otpauth:\/\/totp\//);
    seed=Buffer.from(decodeBase32(detail.secret));
    const [pending]=await rows<{pending_secret:Buffer}>('SELECT pending_secret FROM admin_totp');
    assert.equal(pending.pending_secret.length,48);
    assert.equal(pending.pending_secret.includes(seed),false);
    const enrollmentCode=totpAtCounter(seed,Math.floor(Date.now()/30000)-1);
    const enabled=await request('/2fa/enable',{password,code:enrollmentCode},{cookie:previous});
    assert.equal(enabled.status,200);
    const result=await enabled.json();
    assert.equal(result.enabled,true);recovery=result.recoveryCodes;
    assert.equal(new Set(recovery).size,8);
    session=cookieFrom(enabled);assert.ok(session&&session!==previous);
    assert.equal((await request('/me',undefined,{cookie:previous})).status,401);
    assert.equal((await request('/me',undefined,{cookie:secondary})).status,401);
    assert.equal((await request('/me',undefined,{cookie:session})).status,200);
    const stored=await rows<{code_hash:Buffer}>('SELECT code_hash FROM admin_totp_recovery');
    assert.equal(stored.length,8);
    assert.ok(stored.every(({code_hash})=>code_hash.length===32&&recovery.every((code)=>!code_hash.includes(code))));
  });

  await t.test('challenge is bound to its client, expires and cannot open two sessions',async()=>{
    const stale=await issueChallenge();
    await execute('UPDATE admin_login_challenges SET expires_at=TIMESTAMPADD(MINUTE,-1,UTC_TIMESTAMP())');
    assert.equal((await request('/login/2fa',{challenge:stale,code:recovery[0]})).status,401);
    const challenge=await issueChallenge();
    assert.equal(JSON.stringify(await rows('SELECT token_hash FROM admin_login_challenges')).includes(challenge),false);
    assert.equal((await request('/login/2fa',{challenge,code:recovery[0]},{ip:'198.51.100.46'})).status,401);
    const code=totpAtCounter(seed,Math.floor(Date.now()/30000));
    const attempts=await Promise.all([request('/login/2fa',{challenge,code}),request('/login/2fa',{challenge,code})]);
    assert.deepEqual(attempts.map((item)=>item.status).sort(),[200,401]);
    session=cookieFrom(attempts.find((item)=>item.ok)!);
    const replay=await issueChallenge();
    assert.equal((await request('/login/2fa',{challenge:replay,code})).status,401);
  });

  await t.test('enrolled sign-in fails closed without key, and recovery and account changes are audited',async()=>{
    delete process.env.SECURITY_TOTP_KEY;
    try {assert.equal((await login()).status,503);}
    finally {process.env.SECURITY_TOTP_KEY=secretKey;}
    const options={ip:'198.51.100.49',ua:'Mozilla/5.0 (Android 15; Mobile) Firefox/140.0'};
    const challenge=await issueChallenge(testAccount.email,options);
    const challengeResponse=await request('/login/2fa',{challenge,code:recovery[0]},options);
    assert.equal(challengeResponse.status,200);session=cookieFrom(challengeResponse);
    const reused=await issueChallenge();
    assert.equal((await request('/login/2fa',{challenge:reused,code:recovery[0]})).status,401);
    const updated='changed-admin@example.test';
    assert.equal((await request('/email',{email:updated,password},{cookie:session})).status,400);
    const change=await request('/email',{email:updated,password,code:recovery[1]},{cookie:session});
    assert.equal(change.status,200);assert.equal((await change.json()).user.email,updated);
    const rotated=cookieFrom(change);
    assert.equal((await request('/me',undefined,{cookie:session})).status,401);
    session=rotated;
    const nextPassword='Long replacement password 1234';
    assert.equal((await request('/password',{current:password,next:nextPassword},{cookie:session})).status,400);
    assert.equal((await request('/password',{current:password,next:nextPassword,code:recovery[2]},{cookie:session})).status,204);
    assert.equal((await request('/me',undefined,{cookie:session})).status,401);
    password=nextPassword;
    const reentry=await issueChallenge(updated);
    const verified=await request('/login/2fa',{challenge:reentry,code:recovery[3]});
    assert.equal(verified.status,200);session=cookieFrom(verified);
    const disabled=await request('/2fa/disable',{password,code:recovery[4]},{cookie:session});
    assert.equal(disabled.status,200);session=cookieFrom(disabled);
    assert.deepEqual(await (await request('/2fa',undefined,{cookie:session})).json(),{enabled:false,configured:true});
    assert.equal((await rows('SELECT code_hash FROM admin_totp_recovery')).length,0);
    const filter=await request('/security/logins?outcome=success&q=Firefox',undefined,{cookie:session});
    assert.equal(filter.status,200);
    const {items}=await filter.json();
    assert.equal(items.length,1);assert.equal(items[0].device,'Mobile');assert.equal(items[0].ip,options.ip);
    const kinds=await rows<{kind:string}>('SELECT kind FROM security_events');
    for(const kind of ['unusual_login','mfa_enabled','email_changed','password_changed','mfa_disabled'])assert.ok(kinds.some((event)=>event.kind===kind),kind);
    const editor={email:'auth-editor@example.test',name:'Auth Editor',role:'editor',password};
    assert.equal((await request('/team',editor,{cookie:session})).status,201);
    const editorLogin=await login(editor.email,{ip:'198.51.100.50'});
    assert.equal(editorLogin.status,200);
    assert.equal((await request('/security/logins',undefined,{cookie:cookieFrom(editorLogin),ip:'198.51.100.50'})).status,403);
  });

  await t.test('persistent lockout gates repeated attempts by account and source IP',async()=>{
    const account='changed-admin@example.test';
    const anotherIp='203.0.113.90';
    for(let i=1;i<=6;i++) {
      assert.equal((await request('/login',{email:account,password:'incorrect'},{ip:`203.0.113.${i}`})).status,i===6?429:401);
    }
    assert.equal((await login(account,{ip:anotherIp})).status,429);
    for(let i=1;i<=16;i++) {
      assert.equal((await request('/login',{email:`missing-${i}@example.test`,password:'incorrect'},{ip:anotherIp})).status,i===16?429:401);
    }
    assert.equal((await request('/login',{email:'someone-else@example.test',password:'irrelevant'},{ip:anotherIp})).status,429);
    assert.ok((await rows('SELECT lock_key FROM admin_login_locks WHERE blocked_until>UTC_TIMESTAMP()')).length>=2);
  });
});
