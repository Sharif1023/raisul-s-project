import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { CustomerLocation } from '../../lib/location';
import { seedTestAdmin,testAccount,testDatabase } from './database';

test('customer location capture, privacy and cleanup in a disposable schema',{timeout:60000},async(t)=>{
  process.env.SITE_ORIGIN='http://localhost:3000';
  process.env.TRUSTED_CLIENT_IP_HEADER='x-real-ip';
  for(const key of ['SMTP_HOST','SMTP_USER','SMTP_PASSWORD','SMTP_FROM','SECURITY_GEO_CITY_DB','SECURITY_GEO_NETWORK_DB'])delete process.env[key];
  const database=await testDatabase();
  let server:import('node:http').Server|undefined;
  t.after(async()=>{
    try{if(server)await new Promise<void>((resolve,reject)=>server!.close((error)=>error?reject(error):resolve()));}
    finally{await database.dispose();}
  });
  const {migrateDatabase}=await import('../../server/migrations');
  const {execute,rows}=await import('../../server/db');
  const {pruneCustomerLocations}=await import('../../server/customer-location');
  const {passwordHash}=await import('../../server/password');
  const {createApp}=await import('../../server/app');
  await migrateDatabase();
  await seedTestAdmin();
  await execute("INSERT INTO team_users (name,email,role,password_hash) VALUES (?,?, 'analyst', ?)",
    ['Location analyst','location-analyst@example.test',await passwordHash(testAccount.password)]);
  server=createApp().listen(0,'127.0.0.1');
  await once(server,'listening');
  const address=server.address();
  assert.ok(address&&typeof address!=='string');
  const base='http://127.0.0.1:'+address.port;
  const trustedIp='198.51.100.77';
  const request=(path:string,method='GET',body?:unknown,cookie='',ip=trustedIp)=>fetch(base+path,{
    method,headers:{origin:process.env.SITE_ORIGIN!,'x-forwarded-for':ip,...(cookie?{cookie}:{}),...(body===undefined?{}:{'content-type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),
  });
  const login=async(email:string)=>{
    const response=await request('/api/admin/login','POST',{email,password:testAccount.password});
    assert.equal(response.status,200);
    return response.headers.get('set-cookie')!.split(';')[0];
  };
  const admin=await login(testAccount.email);
  const analyst=await login('location-analyst@example.test');
  const sample=()=>({id:randomUUID(),name:'Example location',email:'visitor@example.test',website:'https://example.test',service:'Google Ads',goal:'Disposable test'});
  const gps={consent:true,latitude:0,longitude:12.5,accuracy:15,timestamp:new Date().toISOString()};
  const home=sample();
  const consultation={...sample(),channels:['Google Ads'],phone:'+12025550128',slot:null,answers:{'business-goal':['Leads'],'monthly-budget':'$1K–$5K','decision-maker':'Yes'},gps};
  const listingPath='/api/admin/security/locations';

  await t.test('accepted forms capture trusted IP and attach precise data only when provided with consent',async()=>{
    assert.equal((await request('/api/enquiries','POST',{...home,ip:'203.0.113.72'})).status,202);
    assert.equal((await request('/api/consultations','POST',consultation, '', '2001:db8::cafE')).status,202);
    const unconsented=sample();
    assert.equal((await request('/api/enquiries','POST',{...unconsented,gps:{...gps,consent:false}})).status,400);
    assert.equal((await request('/api/enquiries','POST',{...sample(),gps,honey:'bot'})).status,202);
    assert.equal((await request('/api/enquiries','POST',{...home,gps})).status,202);
    const results=await request(listingPath,'GET',undefined,admin);
    assert.equal(results.status,200);
    assert.match(results.headers.get('cache-control')??'',/no-store/);
    const {items}=await results.json() as {items:CustomerLocation[]};
    assert.equal(items.length,2);
    const submitted=items.find((item)=>item.enquiryId===home.id)!;
    assert.equal(submitted.ip,trustedIp);
    assert.equal(submitted.approximate,null);
    assert.equal(submitted.gps,null,'an idempotent retry must not add data to the original submission');
    const booking=items.find((item)=>item.enquiryId===consultation.id)!;
    assert.equal(booking.source,'consultation');
    assert.equal(booking.ip,'2001:db8::cafe');
    assert.deepEqual(booking.gps,gps);
  });

  await t.test('sensitive results are administrator-only and filter across IP, consent and submission',async()=>{
    assert.equal((await request(listingPath)).status,401);
    assert.equal((await request(listingPath,'GET',undefined,analyst)).status,403);
    const result=await (await request(listingPath+'?kind=gps&q='+consultation.id,'GET',undefined,admin)).json();
    assert.equal(result.items.length,1);
    assert.equal(result.items[0].enquiryId,consultation.id);
    const ipResult=await (await request(listingPath+'?q='+trustedIp,'GET',undefined,admin)).json();
    assert.equal(ipResult.items.length,1);
    assert.equal(ipResult.items[0].ip,trustedIp);
    assert.doesNotMatch(await (await request('/api/site')).text(),new RegExp(consultation.id));
    assert.doesNotMatch(await (await request('/api/admin/enquiries','GET',undefined,analyst)).text(),/gps_location|ip_location|12\.5/);
  });

  await t.test('retention and enquiry deletion remove location records independently of other submissions',async()=>{
    await execute('UPDATE customer_locations SET collected_at=TIMESTAMPADD(DAY,-2,UTC_TIMESTAMP()) WHERE enquiry_id=?',[home.id]);
    process.env.CUSTOMER_LOCATION_RETENTION_DAYS='1';
    await pruneCustomerLocations();
    assert.equal((await rows('SELECT enquiry_id FROM customer_locations WHERE enquiry_id=?',[home.id])).length,0);
    assert.equal((await rows('SELECT id FROM enquiries WHERE id=?',[home.id])).length,1);
    assert.equal((await request('/api/admin/enquiries/'+consultation.id,'DELETE',undefined,admin)).status,204);
    assert.equal((await rows('SELECT enquiry_id FROM customer_locations WHERE enquiry_id=?',[consultation.id])).length,0);
  });

  await t.test('a consultation and page view record the bundled country without a browser location',async()=>{
    const publicIp='81.2.69.142';
    const availability=await (await request('/api/consultations','GET',undefined,'',publicIp)).json();
    const slot=availability.slots[0];
    assert.ok(slot);
    const booking={...consultation,id:randomUUID(),slot,gps:undefined,visitorTimeZone:'Europe/London'};
    assert.equal((await request('/api/consultations','POST',booking,'',publicIp)).status,202);
    const inbox=await (await request('/api/admin/enquiries','GET',undefined,admin)).json();
    const lead=inbox.items.find((item:{id:string})=>item.id===booking.id);
    assert.equal(lead.approximateLocation,'United Kingdom');
    assert.equal(lead.visitor_timezone,'Europe/London');
    assert.ok(!Object.hasOwn(lead,'ip_address'));
    const restricted=await (await request('/api/admin/enquiries','GET',undefined,analyst)).json();
    assert.ok(!Object.hasOwn(restricted.items.find((item:{id:string})=>item.id===booking.id),'approximateLocation'));
    const viewId=randomUUID();
    assert.equal((await request('/api/track','POST',{event:'page_view',context:'contact',viewId},'',publicIp)).status,204);
    const views=await rows<{country_code:string}>('SELECT country_code FROM site_events WHERE view_id=?',[viewId]);
    assert.equal(views[0]?.country_code,'GB');
  });
});
