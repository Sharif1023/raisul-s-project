import QRCode from 'qrcode';
import { createHash, randomBytes } from 'node:crypto';
import type { Express, Request, RequestHandler, Response } from 'express';
import type { PoolConnection } from 'mysql2/promise';
import { z } from 'zod';
import { lookupApproximateLocation } from './customer-location';
import { clientIp, isLoopbackAddress } from './client-address';
import { audit, execute, rows, transaction } from './db';
import { passwordHash, verifyPassword } from './password';
import { accessFor, allow, createAdminSession, limit, setAdminSession, signOut, type UserRow } from './security';
import { emitSecurityEvent } from './security-monitor';
import { encodeBase32, matchTotp, newRecoveryCode, openTotp, sealTotp, totpKey } from './totp';

const defaultHash = '0'.repeat(36)+':'+ '0'.repeat(128);
const passwordSchema = z.string().min(1).max(128);
export const adminEmailSchema = z.email().max(160).transform((value)=>value.toLowerCase());
const codeSchema = z.string().trim().regex(/^(?:\d{6}|[a-f\d]{4}(?:-[a-f\d]{4}){3})$/i, 'Enter the authenticator or recovery code.');
const authenticatorSchema = z.string().trim().regex(/^\d{6}$/, 'Enter the six-digit authenticator code.');
const challengeSchema = z.string().regex(/^[a-f0-9]{64}$/);
const types = ['success','password_failed','mfa_required','mfa_failed','locked'] as const;
type Outcome = typeof types[number];
type Account = UserRow & {password_hash:string};
type Factor = {active_secret:Buffer|null; pending_secret:Buffer|null; pending_expires_at:Date|null; last_counter:number|null};
type Client = {ip:string|null; fingerprint:Buffer; browser:string; device:string};
type Bucket = {key:Buffer;threshold:number};
type LockRow = {failures:number;window_start:Date;blocked_until:Date|null};
type Challenge = {user_id:number;account_key:Buffer;client_hash:Buffer};
type LoginResult = {
  outcome:Outcome;userId:number|null;newlyLocked?:boolean;record?:Account;token?:string;challenge?:string;usedRecovery?:boolean;
};
const digest = (value:string)=>createHash('sha256').update(value).digest();
const sqlDate = (value:Date)=>value.toISOString().slice(0,19).replace('T',' ');
const loginWindowMs = 15 * 60 * 1000;
const lockoutMs = 15 * 60 * 1000;
const loginDetails = 'SELECT u.id,u.email,u.name,u.role,u.password_hash,p.permissions AS custom_permissions FROM team_users u LEFT JOIN team_permissions p ON p.user_id=u.id';

class AuthProtectionError extends Error {
  constructor(public status:number,message:string) {super(message);}
}
const authHandler = (handler:(request:Request,response:Response)=>Promise<void>):RequestHandler=>async (request,response)=>{
  try { await handler(request,response); }
  catch (error) {
    if (!(error instanceof AuthProtectionError)) throw error;
    response.status(error.status).json({error:error.message});
  }
};

export function identifyClient(agent:string) {
  const device = /iPad|Tablet/i.test(agent)||(/Android/i.test(agent)&&!/Mobile/i.test(agent)) ? 'Tablet'
    : /iPhone|Android|Mobile/i.test(agent) ? 'Mobile'
    : /Windows|Macintosh|Linux|Chrome OS|CrOS/i.test(agent) ? 'Desktop' : 'Unknown';
  const browser = /Edg(?:e|A|iOS)?\//i.test(agent)?'Edge'
    : /OPR\/|Opera/i.test(agent)?'Opera'
    : /Firefox\/|FxiOS\//i.test(agent)?'Firefox'
    : /Chrome\/|Chromium\/|CriOS\//i.test(agent)?'Chrome'
    : /Safari\//i.test(agent)?'Safari' : 'Unknown';
  return {browser,device};
}
function clientOf(request:Request):Client {
  const ip=clientIp(request);
  const agent=(request.get('user-agent')||'').slice(0,512);
  return {ip,...identifyClient(agent),fingerprint:digest((ip||'')+'\0'+agent)};
}
const accountBucket = (email:string)=>digest('account:'+email);
function buckets(client:Client,account:Buffer):Bucket[] {
  const entries:Bucket[]=[{key:account,threshold:6}];
  if(client.ip&&!isLoopbackAddress(client.ip))entries.push({key:digest('ip:'+client.ip),threshold:16});
  return entries.sort((a,b)=>Buffer.compare(a.key,b.key));
}
async function lockRows(entries:Bucket[],db:PoolConnection) {
  const records:Array<Bucket&LockRow>=[];
  for (const bucket of entries) {
    await execute('INSERT INTO admin_login_locks (lock_key,window_start) VALUES (?,UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE lock_key=lock_key',[bucket.key],db);
    const [state]=await rows<LockRow>('SELECT failures,window_start,blocked_until FROM admin_login_locks WHERE lock_key=? FOR UPDATE',[bucket.key],db);
    records.push({...bucket,...state});
  }
  return records;
}
function isLocked(records:LockRow[],now:number) {
  return records.some(({blocked_until})=>Number(blocked_until)>now);
}
async function registerFailure(records:Array<Bucket&LockRow>,now:number,db:PoolConnection) {
  let locked=false;
  for (const record of records) {
    const recent=now-Number(record.window_start)<loginWindowMs;
    const failures=recent?record.failures+1:1;
    const until=failures>=record.threshold?new Date(now+lockoutMs):null;
    await execute('UPDATE admin_login_locks SET failures=?,window_start=?,blocked_until=? WHERE lock_key=?',
      [failures,sqlDate(recent?record.window_start:new Date(now)),until?sqlDate(until):null,record.key],db);
    locked ||= Boolean(until);
  }
  return locked;
}
async function getUser(key:'email'|'id',value:string|number,db:PoolConnection) {
  return (await rows<Account>(loginDetails+' WHERE u.'+key+'=? AND u.active=TRUE FOR UPDATE',[value],db))[0];
}
async function getFactor(userId:number,db:PoolConnection) {
  return (await rows<Factor>('SELECT active_secret,pending_secret,pending_expires_at,last_counter FROM admin_totp WHERE user_id=? FOR UPDATE',[userId],db))[0];
}
function keyRequired() {
  const key=totpKey();
  if(!key)throw new AuthProtectionError(503,'Authenticator verification is unavailable. Contact the site administrator.');
  return key;
}
function secretFor(payload:Buffer,userId:number,purpose:'active'|'pending') {
  const key=keyRequired();
  try {return openTotp(payload,key,userId,purpose);}
  catch {throw new AuthProtectionError(503,'Authenticator verification is unavailable. Contact the site administrator.');}
}
const recoveryHash = (code:string)=>digest('rml-recovery:'+code.toUpperCase());
async function consumeFactor(userId:number,factor:Factor,code:string,db:PoolConnection) {
  const seed=secretFor(factor.active_secret!,userId,'active');
  if(code.includes('-')) {
    const result=await execute('DELETE FROM admin_totp_recovery WHERE user_id=? AND code_hash=?',[userId,recoveryHash(code)],db);
    return result.affectedRows===1?'recovery':null;
  }
  const counter=matchTotp(seed,code,factor.last_counter);
  if(counter===null)return null;
  await execute('UPDATE admin_totp SET last_counter=? WHERE user_id=?',[counter,userId],db);
  return 'authenticator';
}
async function invalidate(userId:number,db:PoolConnection) {
  await execute('DELETE FROM admin_sessions WHERE user_id=?',[userId],db);
  await execute('DELETE FROM admin_login_challenges WHERE user_id=?',[userId],db);
}
async function finishLogin(record:Account,account:Buffer,db:PoolConnection) {
  const token=await createAdminSession(record.id,db);
  await execute('DELETE FROM admin_login_locks WHERE lock_key=?',[account],db);
  await execute('DELETE FROM admin_login_challenges WHERE user_id=?',[record.id],db);
  await audit(record.id,'signed_in',String(record.id),db);
  return token;
}
async function loginActivity(result:LoginResult,client:Client) {
  const {outcome,userId}=result;
  try {
    const approximate=await lookupApproximateLocation(client.ip).catch(()=>null);
    const country=approximate?.country?.slice(0,96)||null;
    const previous=outcome==='success'&&userId?await rows<{ip:string|null;browser:string;device:string;country:string|null}>(
      "SELECT ip,browser,device,country FROM admin_login_activity WHERE user_id=? AND outcome='success' ORDER BY id DESC LIMIT 25",[userId]):[];
    await execute('INSERT INTO admin_login_activity (user_id,ip,browser,device,country,region,city,outcome,created_at) VALUES (?,?,?,?,?,?,?,?,UTC_TIMESTAMP())',
      [userId,client.ip,client.browser,client.device,country,approximate?.region?.slice(0,96)||null,approximate?.city?.slice(0,96)||null,outcome]);
    const newDevice=client.device!=='Unknown'&&client.browser!=='Unknown'&&!previous.some((entry)=>entry.browser===client.browser&&entry.device===client.device);
    const newCountry=country&&previous.some((entry)=>entry.country)&&!previous.some((entry)=>entry.country===country);
    const newIp=client.ip&&!isLoopbackAddress(client.ip)&&previous.some((entry)=>entry.ip&&!isLoopbackAddress(entry.ip))
      &&!previous.some((entry)=>entry.ip===client.ip);
    if (previous.length&&(newDevice||newCountry||newIp)) {
      await emitSecurityEvent({kind:'unusual_login',severity:newCountry||result.usedRecovery?'high':'medium',actorId:userId??undefined,ip:client.ip??undefined,route:'login',dedupeSeconds:900});
    }
  } catch { /* Login history and optional location enrichment must not affect authentication. */ }
  if(result.newlyLocked) {
    await emitSecurityEvent({kind:'login_locked',severity:'high',targetId:userId??undefined,ip:client.ip??undefined,route:'login',dedupeSeconds:900});
  } else if(outcome==='password_failed'||outcome==='mfa_failed') {
    await emitSecurityEvent({kind:'login_failed',severity:outcome==='mfa_failed'?'medium':'low',targetId:userId??undefined,ip:client.ip??undefined,route:'login',dedupeSeconds:120});
  }
}
async function sendLogin(result:LoginResult,client:Client,response:Response) {
  await loginActivity(result,client);
  if(result.outcome==='locked'||result.newlyLocked) {
    response.set('Retry-After','900').status(429).json({error:'Too many sign-in attempts. Please try again later.'});
  } else if(result.token&&result.record) {
    setAdminSession(response,result.token);
    response.json({user:accessFor(result.record)});
  } else if(result.challenge) {
    response.json({twoFactorRequired:true,challenge:result.challenge});
  } else {
    response.status(401).json({error:result.outcome==='mfa_failed'?'The code or sign-in challenge is invalid or expired.':'The email or password is incorrect.'});
  }
}

export function mountAdminLogin(app:Express) {
  app.post('/api/admin/login',limit(20,900000),authHandler(async(request,response)=>{
    const {email,password}=z.object({email:adminEmailSchema,password:passwordSchema}).parse(request.body);
    const account=accountBucket(email);
    const client=clientOf(request);
    const result=await transaction<LoginResult>(async(db)=>{
      const locks=await lockRows(buckets(client,account),db);
      const record=await getUser('email',email,db);
      const userId=record?.id??null;
      if(isLocked(locks,Date.now()))return {outcome:'locked',userId};
      const valid=await verifyPassword(password,record?.password_hash??defaultHash);
      if(!valid||!record)return {outcome:'password_failed',userId,newlyLocked:await registerFailure(locks,Date.now(),db)};
      const factor=await getFactor(record.id,db);
      if(factor?.active_secret) {
        secretFor(factor.active_secret,record.id,'active');
        const challenge=randomBytes(32).toString('hex');
        await execute('DELETE FROM admin_login_challenges WHERE user_id=?',[record.id],db);
        await execute('INSERT INTO admin_login_challenges (token_hash,user_id,account_key,client_hash,expires_at) VALUES (?,?,?,?,TIMESTAMPADD(MINUTE,5,UTC_TIMESTAMP()))',
          [digest(challenge),record.id,account,client.fingerprint],db);
        return {outcome:'mfa_required',userId,challenge};
      }
      return {outcome:'success',userId,record,token:await finishLogin(record,account,db)};
    });
    await sendLogin(result,client,response);
  }));
  app.post('/api/admin/login/2fa',limit(30,900000),authHandler(async(request,response)=>{
    const {challenge,code}=z.object({challenge:challengeSchema,code:codeSchema}).parse(request.body);
    const client=clientOf(request);
    const tokenHash=digest(challenge);
    const [pending]=await rows<Challenge>('SELECT user_id,account_key,client_hash FROM admin_login_challenges WHERE token_hash=? AND expires_at>UTC_TIMESTAMP()',[tokenHash]);
    if(!pending?.client_hash.equals(client.fingerprint)) {
      await sendLogin({outcome:'mfa_failed',userId:null},client,response);return;
    }
    const result=await transaction<LoginResult>(async(db)=>{
      const userId=pending.user_id;
      const locks=await lockRows(buckets(client,pending.account_key),db);
      if(isLocked(locks,Date.now()))return {outcome:'locked',userId};
      const record=await getUser('id',userId,db);
      const [current]=await rows<Challenge>('SELECT user_id,account_key,client_hash FROM admin_login_challenges WHERE token_hash=? AND expires_at>UTC_TIMESTAMP() FOR UPDATE',[tokenHash],db);
      if(!record||!current||current.user_id!==userId||!current.client_hash.equals(client.fingerprint))return {outcome:'mfa_failed',userId};
      const factor=await getFactor(userId,db);
      if(!factor?.active_secret)return {outcome:'mfa_failed',userId};
      const method=await consumeFactor(userId,factor,code,db);
      if(!method)return {outcome:'mfa_failed',userId,newlyLocked:await registerFailure(locks,Date.now(),db)};
      return {outcome:'success',userId,record,token:await finishLogin(record,pending.account_key,db),usedRecovery:method==='recovery'};
    });
    await sendLogin(result,client,response);
  }));
}

async function passwordAccount(userId:number,password:string,db:PoolConnection) {
  const record=await getUser('id',userId,db);
  if(!record||!await verifyPassword(password,record.password_hash))throw new AuthProtectionError(400,'The current password is incorrect.');
  return record;
}
async function requireFactor(userId:number,code:string|undefined,factor:Factor|undefined,db:PoolConnection) {
  if(factor?.active_secret&&(!code||!await consumeFactor(userId,factor,code,db))) {
    throw new AuthProtectionError(400,'Enter a valid, unused authenticator or recovery code.');
  }
}

export function mountAdminProtection(app:Express) {
  // Key enrollment routes always re-check credentials and share a limit with account changes.
  const accountLimit=limit(20,900000);
  app.get('/api/admin/2fa',authHandler(async(request,response)=>{
    const [factor]=await rows<Pick<Factor,'active_secret'>>('SELECT active_secret FROM admin_totp WHERE user_id=?',[request.adminUser!.id]);
    response.json({enabled:Boolean(factor?.active_secret),configured:Boolean(totpKey())});
  }));
  app.post('/api/admin/2fa/setup',accountLimit,authHandler(async(request,response)=>{
    const {password}=z.object({password:passwordSchema}).parse(request.body);
    const id=request.adminUser!.id;
    const key=keyRequired();
    const seed=randomBytes(20);
    const label=await transaction(async(db)=>{
      const record=await passwordAccount(id,password,db);
      const factor=await getFactor(id,db);
      if(factor?.active_secret)throw new AuthProtectionError(409,'Two-factor authentication is already enabled.');
      const encrypted=sealTotp(seed,key,id,'pending');
      await execute('INSERT INTO admin_totp (user_id,pending_secret,pending_expires_at) VALUES (?,?,TIMESTAMPADD(MINUTE,10,UTC_TIMESTAMP())) ON DUPLICATE KEY UPDATE pending_secret=?,pending_expires_at=TIMESTAMPADD(MINUTE,10,UTC_TIMESTAMP())',
        [id,encrypted,encrypted],db);
      return record.email;
    });
    const issuer='Raisul’s Marketing Lab';
    const secret=encodeBase32(seed);
    const uri='otpauth://totp/'+encodeURIComponent(issuer+':'+label)+'?'+new URLSearchParams({secret,issuer,algorithm:'SHA1',digits:'6',period:'30'});
    const qrCode=await QRCode.toDataURL(uri,{width:240,margin:3,errorCorrectionLevel:'M'});
    response.set('Cache-Control','no-store').json({secret,uri,qrCode});
  }));
  app.post('/api/admin/2fa/enable',accountLimit,authHandler(async(request,response)=>{
    const {password,code}=z.object({password:passwordSchema,code:authenticatorSchema}).parse(request.body);
    const id=request.adminUser!.id;
    const key=keyRequired();
    const recoveryCodes=Array.from({length:8},newRecoveryCode);
    const token=await transaction(async(db)=>{
      await passwordAccount(id,password,db);
      const factor=await getFactor(id,db);
      if(factor?.active_secret)throw new AuthProtectionError(409,'Two-factor authentication is already enabled.');
      if(!factor?.pending_secret||Number(factor.pending_expires_at)<=Date.now())throw new AuthProtectionError(409,'Authenticator setup has expired. Start it again.');
      const seed=secretFor(factor.pending_secret,id,'pending');
      const counter=matchTotp(seed,code,null);
      if(counter===null)throw new AuthProtectionError(400,'The authenticator code is incorrect.');
      await execute('UPDATE admin_totp SET active_secret=?,pending_secret=NULL,pending_expires_at=NULL,last_counter=? WHERE user_id=?',[sealTotp(seed,key,id,'active'),counter,id],db);
      for(const recovery of recoveryCodes)await execute('INSERT INTO admin_totp_recovery (user_id,code_hash) VALUES (?,?)',[id,recoveryHash(recovery)],db);
      await invalidate(id,db);
      await audit(id,'mfa_enabled',String(id),db);
      return createAdminSession(id,db);
    });
    await emitSecurityEvent({kind:'mfa_enabled',actorId:id,targetId:id,ip:clientOf(request).ip??undefined,route:'account'});
    setAdminSession(response,token);
    response.json({enabled:true,recoveryCodes});
  }));
  app.post('/api/admin/2fa/disable',accountLimit,authHandler(async(request,response)=>{
    const {password,code}=z.object({password:passwordSchema,code:codeSchema}).parse(request.body);
    const id=request.adminUser!.id;
    const token=await transaction(async(db)=>{
      await passwordAccount(id,password,db);
      const factor=await getFactor(id,db);
      if(!factor?.active_secret)throw new AuthProtectionError(409,'Two-factor authentication is already off.');
      await requireFactor(id,code,factor,db);
      await execute('DELETE FROM admin_totp WHERE user_id=?',[id],db);
      await invalidate(id,db);
      await audit(id,'mfa_disabled',String(id),db);
      return createAdminSession(id,db);
    });
    await emitSecurityEvent({kind:'mfa_disabled',severity:'critical',actorId:id,targetId:id,ip:clientOf(request).ip??undefined,route:'account'});
    setAdminSession(response,token);
    response.json({enabled:false});
  }));
  app.post('/api/admin/email',accountLimit,authHandler(async(request,response)=>{
    const {email,password,code}=z.object({email:adminEmailSchema,password:passwordSchema,code:codeSchema.optional()}).parse(request.body);
    const id=request.adminUser!.id;
    const result=await transaction(async(db)=>{
      const record=await passwordAccount(id,password,db);
      if(email===record.email)return {user:accessFor(record),token:null};
      await requireFactor(id,code,await getFactor(id,db),db);
      await execute('UPDATE team_users SET email=? WHERE id=?',[email,id],db);
      await invalidate(id,db);
      await audit(id,'email_changed',String(id),db);
      return {user:accessFor({...record,email}),token:await createAdminSession(id,db)};
    });
    if(result.token) {
      await emitSecurityEvent({kind:'email_changed',severity:'critical',actorId:id,targetId:id,ip:clientOf(request).ip??undefined,route:'account'});
      setAdminSession(response,result.token);
    }
    response.json({user:result.user});
  }));
  app.post('/api/admin/password',accountLimit,authHandler(async(request,response)=>{
    const {current,next,code}=z.object({current:passwordSchema,next:z.string().min(14).max(128),code:codeSchema.optional()}).parse(request.body);
    const id=request.adminUser!.id;
    await transaction(async(db)=>{
      await passwordAccount(id,current,db);
      await requireFactor(id,code,await getFactor(id,db),db);
      await execute('UPDATE team_users SET password_hash=? WHERE id=?',[await passwordHash(next),id],db);
      await invalidate(id,db);
      await audit(id,'password_changed',String(id),db);
    });
    await emitSecurityEvent({kind:'password_changed',severity:'critical',actorId:id,targetId:id,ip:clientOf(request).ip??undefined,route:'account'});
    await signOut(request,response);
    response.sendStatus(204);
  }));
  app.get('/api/admin/security/logins',allow('admin'),authHandler(async(request,response)=>{
    const {page,outcome,q}=z.object({
      page:z.coerce.number().int().min(1).max(1000).default(1),
      outcome:z.union([z.enum(types),z.literal('')]).default(''),
      q:z.string().trim().max(150).default(''),
    }).parse(request.query);
    const sql=`SELECT a.id,a.user_id,u.name,a.ip,a.browser,a.device,a.country,a.region,a.city,a.outcome,a.created_at
      FROM admin_login_activity a LEFT JOIN team_users u ON a.user_id=u.id
      WHERE (?='' OR a.outcome=?) AND (?='' OR CONCAT_WS(' ',u.name,a.ip,a.browser,a.device,a.country,a.region,a.city) LIKE CONCAT('%',?,'%'))
      ORDER BY a.id DESC LIMIT 51 OFFSET ?`;
    const items=await rows(sql,[outcome,outcome,q,q,(page-1)*50]);
    response.json({items:items.slice(0,50),more:items.length>50});
  }));
}

export async function pruneAuthProtection(days:number) {
  await execute('DELETE FROM admin_login_challenges WHERE expires_at<UTC_TIMESTAMP()');
  await execute('UPDATE admin_totp SET pending_secret=NULL,pending_expires_at=NULL WHERE pending_expires_at<UTC_TIMESTAMP()');
  await execute('DELETE FROM admin_login_locks WHERE window_start<TIMESTAMPADD(DAY,-1,UTC_TIMESTAMP())');
  await execute('DELETE FROM admin_login_activity WHERE created_at<TIMESTAMPADD(DAY,?,UTC_TIMESTAMP())',[-days]);
}
