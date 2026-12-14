import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { seedTestAdmin, testAccount, testDatabase } from './database';
import { normalizeIp } from '../../server/client-address';

test('security address normalization handles IPv4-mapped and alternate IPv6 notation',()=>{
  assert.equal(normalizeIp(' 2001:0DB8:0:0:0:0:0:1 '),'2001:db8::1');
  assert.equal(normalizeIp('::ffff:198.51.100.7'),'198.51.100.7');
  assert.equal(normalizeIp('0:0:0:0:0:ffff:c633:6407'),'198.51.100.7');
  for(const invalid of ['example.test','1.2.3.4:80','fe80::1%eth0','198.51.100.8/24']){
    assert.equal(normalizeIp(invalid),null);
  }
});

test('security center persists, filters and resolves alerts; enforces private exact IP controls', {timeout:45_000},async(t)=>{
  process.env.SITE_ORIGIN='http://localhost:3000';
  process.env.TRUSTED_CLIENT_IP_HEADER='x-real-ip';
  const database=await testDatabase();
  let server:import('node:http').Server|undefined;
  t.after(async()=>{
    try {if(server)await new Promise<void>((resolve,reject)=>server!.close((error)=>error?reject(error):resolve()));}
    finally {await database.dispose();}
  });
  const {migrateDatabase}=await import('../../server/migrations');
  const {emitSecurityEvent,pruneSecurityTelemetry}=await import('../../server/security-monitor');
  const {execute,rows}=await import('../../server/db');
  const {createApp}=await import('../../server/app');
  await migrateDatabase();
  await seedTestAdmin();
  server=createApp().listen(0,'127.0.0.1');
  await once(server,'listening');
  const address=server.address();
  assert.ok(address&&typeof address==='object');
  const base='http://127.0.0.1:'+address.port;
  const request=(path:string,{method='GET',cookie='',ip='',body}:{
    method?:string;cookie?:string;ip?:string;body?:unknown;
  }={})=>fetch(base+path,{
    method,headers:{
      origin:process.env.SITE_ORIGIN!,
      ...(cookie?{cookie}:{}),
      ...(ip?{'x-forwarded-for':ip}:{}),
      ...(body===undefined?{}:{'content-type':'application/json'}),
    },...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  async function login(account:{email:string;password:string}) {
    const response=await request('/api/admin/login',{method:'POST',body:account});
    assert.equal(response.status,200);
    return response.headers.get('set-cookie')!.split(';',1)[0];
  }
  async function observed(check:()=>Promise<boolean>) {
    const deadline=Date.now()+4000;
    while(!await check()) {
      if(Date.now()>=deadline)throw new Error('Security event did not reach storage.');
      await new Promise((resolve)=>setTimeout(resolve,30));
    }
  }
  const browserSecret='test-only-query-value';
  const actor=await login(testAccount);
  const security='/api/admin/security';

  await t.test('authentication and role checks protect reports, actions and CSV',async()=>{
    assert.equal((await request(security+'/events')).status,401);
    const analyst={email:'security-analyst@example.test',password:testAccount.password};
    assert.equal((await request('/api/admin/team',{method:'POST',cookie:actor,body:{...analyst,name:'Security analyst',role:'analyst'}})).status,201);
    const readOnly=await login(analyst);
    for(const endpoint of ['/summary','/events','/events.csv','/ips','/audit']){
      assert.equal((await request(security+endpoint,{cookie:readOnly})).status,403,endpoint);
    }
    assert.equal((await request(security+'/ips',{method:'POST',cookie:readOnly,body:{ip:'198.51.100.12'}})).status,403);
    await observed(async()=>!!(await rows("SELECT id FROM security_events WHERE kind='unauthorized_access' LIMIT 1")).length);
  });

  await t.test('event journaling deduplicates, filters, acknowledges, resolves and audits changes',async()=>{
    const sample={kind:'database_error',ip:'198.51.100.14',route:'health',dedupeSeconds:86400} as const;
    const ids=await Promise.all([emitSecurityEvent(sample),emitSecurityEvent(sample),emitSecurityEvent(sample)]);
    assert.ok(ids[0]);
    assert.deepEqual(ids,[ids[0],ids[0],ids[0]]);
    const events=await request(security+'/events?severity=critical&q=database',{cookie:actor});
    assert.equal(events.status,200);
    const data=await events.json();
    assert.equal(data.items.length,1);
    assert.equal(data.items[0].occurrences,3);
    assert.equal(data.items[0].title,'Database operation failed');
    assert.equal(data.items[0].last_seen_at.length,24);
    assert.equal(data.items[0].status,'open');
    const summary=await (await request(security+'/summary',{cookie:actor})).json();
    assert.equal(summary.counts.critical,1);
    const id=ids[0];
    for(const status of ['acknowledged','resolved']){
      assert.equal((await request(security+'/events/'+id,{method:'PATCH',cookie:actor,body:{status}})).status,204);
      assert.equal((await (await request(security+'/events?status='+status+'&severity=critical',{cookie:actor})).json()).items.length,1);
    }
    const after=await (await request(security+'/summary',{cookie:actor})).json();
    assert.equal(after.counts.critical,0);
    assert.equal(after.unread,summary.unread-1);
    const trail=await (await request(security+'/audit?q=security_event_',{cookie:actor})).json();
    assert.equal(trail.items.length,2);
    const [resolved]= (await (await request(security+'/events?status=resolved&severity=critical',{cookie:actor})).json()).items;
    for(const status of ['acknowledged','resolved']){
      const entry=trail.items.find((item:{action:string})=>item.action===`security_event_${status}`);
      assert.ok(Math.abs(Date.parse(entry.created_at)-Date.parse(resolved[`${status}_at`]))<=1000);
    }
    const csv=await request(security+'/events.csv?severity=critical&status=resolved',{cookie:actor});
    assert.match(csv.headers.get('content-type')??'',/^text\/csv/);
    assert.match(await csv.text(),/"Database operation failed","critical","resolved","198\.51\.100\.14"/);
    assert.notEqual(await emitSecurityEvent(sample),id,'resolved alerts become new incidents on recurrence');
  });

  await t.test('rejected traffic is grouped, query details omitted, and exact canonical blocks can expire or be removed',async()=>{
    const address='2001:db8::2';
    for(let i=0;i<12;i++){
      const response=await request('/api/missing-monitor-check?secret='+browserSecret,{ip:address});
      assert.equal(response.status,404);
    }
    await observed(async()=>!!(await rows("SELECT id FROM security_events WHERE kind='suspicious_request' AND ip=?",[address])).length);
    const suspicious=await (await request(security+'/ips?q=2001:db8',{cookie:actor})).json();
    assert.equal(suspicious.items[0].ip,address);
    const events=await (await request(security+'/events?q=2001:db8',{cookie:actor})).text();
    assert.equal(events.includes(browserSecret),false);
    assert.equal(events.includes('missing-monitor-check'),false);
    for(const ip of ['127.0.0.1','::ffff:127.0.0.2','2001:db8::4']){
      const refused=await request(security+'/ips',{method:'POST',cookie:actor,ip:'2001:db8::4',body:{ip}});
      assert.equal(refused.status,400);
    }
    const block=await request(security+'/ips',{method:'POST',cookie:actor,body:{ip:'2001:0DB8:0:0:0:0:0:2',hours:1,reason:'Repeated rejected requests'}});
    assert.equal(block.status,204);
    const blocked=await (await request(security+'/ips?status=blocked',{cookie:actor})).json();
    assert.equal(blocked.items[0].ip,address);
    assert.equal(blocked.items[0].blocked,true);
    assert.equal((await request('/api/consultations',{ip:address})).status,403);
    assert.equal((await request('/api/consultations',{ip:'2001:db8::3'})).status,200);
    assert.equal((await request('/api/health',{ip:address})).status,200);
    const unblock=await request(security+'/ips',{method:'DELETE',cookie:actor,body:{ip:address}});
    assert.equal(unblock.status,204);
    assert.equal((await request('/api/consultations',{ip:address})).status,200);
    await execute("INSERT INTO security_ip_blocks(ip,expires_at,created_by) VALUES ('198.51.100.18', TIMESTAMPADD(DAY,-8,UTC_TIMESTAMP()),1)");
    await pruneSecurityTelemetry();
    assert.equal((await rows("SELECT ip FROM security_ip_blocks WHERE ip='198.51.100.18'")).length,0);
  });
});
