import { createHash } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { audit, execute, rows, transaction } from './db';
import { allow } from './security';
import { clientIp, isLoopbackAddress, normalizeIp } from './client-address';

export {clientIp as clientIpForSecurity} from './client-address';
const severities=['critical','high','medium','low'] as const;
const statuses=['open','acknowledged','resolved'] as const;
const routes=['login','account','team','security','forms','analytics','public','admin','health','backup','smtp'] as const;
type Severity=typeof severities[number];
type AlertStatus=typeof statuses[number];
type SecurityRoute=typeof routes[number];
export const securityEventTitles={
  login_failed:'Admin sign-in failed',
  login_locked:'Temporary admin sign-in lockout',
  unusual_login:'Admin sign-in from an unfamiliar device or location',
  password_changed:'Admin password changed',
  email_changed:'Admin email changed',
  role_changed:'Admin role changed',
  permissions_changed:'Admin permissions changed',
  mfa_enabled:'Admin two-factor authentication enabled',
  mfa_disabled:'Admin two-factor authentication disabled',
  unauthorized_access:'Unauthorized admin request',
  suspicious_request:'Repeated rejected API requests',
  traffic_spike:'Unusually high API request volume',
  api_error:'API request failed',
  database_error:'Database operation failed',
  server_error:'Server reported an internal error',
  api_unavailable:'Site API is unavailable',
  backup_stale:'Database backup is missing or stale',
  email_delivery_failure:'Email delivery failure',
  ip_blocked:'IP address blocked by an administrator',
  ip_unblocked:'IP address unblocked by an administrator',
} as const;
export type SecurityEventKind=keyof typeof securityEventTitles;
const eventKinds=Object.keys(securityEventTitles) as [SecurityEventKind,...SecurityEventKind[]];
const defaultSeverity:Record<SecurityEventKind,Severity>={
  login_failed:'low',login_locked:'high',unusual_login:'high',password_changed:'medium',email_changed:'high',
  role_changed:'high',permissions_changed:'high',mfa_enabled:'low',mfa_disabled:'critical',unauthorized_access:'medium',
  suspicious_request:'medium',traffic_spike:'high',api_error:'high',database_error:'critical',
  server_error:'critical',api_unavailable:'critical',backup_stale:'critical',email_delivery_failure:'high',
  ip_blocked:'medium',ip_unblocked:'low',
};
type EventInput={
  kind:SecurityEventKind;
  severity?:Severity;
  ip?:string|null;
  actorId?:number|null;
  targetId?:number|null;
  route?:SecurityRoute|null;
  dedupeSeconds?:number;
};
type EventRow={
  id:string;kind:SecurityEventKind;severity:Severity;status:AlertStatus;ip:string|null;
  actor_id:number|null;target_id:number|null;route:SecurityRoute|null;occurrences:number;
  created_at:Date;last_seen_at:Date;acknowledged_at:Date|null;resolved_at:Date|null;
};
const eventColumns=`CAST(id AS CHAR) AS id,kind,severity,status,ip,actor_id,target_id,route,occurrences,
  created_at,last_seen_at,acknowledged_at,resolved_at`;
const idOrNull=(value?:number|null)=>typeof value==='number'&&Number.isInteger(value)&&value>0&&value<=4294967295?value:null;
let lastPersistenceWarning=0;

function reportPersistenceFailure() {
  const now=Date.now();
  if(now-lastPersistenceWarning<60_000)return;
  lastPersistenceWarning=now;
  console.error('Security monitoring could not write to the database.');
}

// Only predefined event kinds and validated fields reach storage. Never pass request bodies or exception text.
export async function emitSecurityEvent(event:EventInput):Promise<string|null> {
  if(!Object.hasOwn(securityEventTitles,event.kind))return null;
  const severity=event.severity&&severities.includes(event.severity)?event.severity:defaultSeverity[event.kind];
  const ip=event.ip?normalizeIp(event.ip):null;
  const actorId=idOrNull(event.actorId);
  const targetId=idOrNull(event.targetId);
  const route=event.route&&routes.includes(event.route)?event.route:null;
  const dedupeSeconds=Math.max(0,Math.min(86400,Math.floor(event.dedupeSeconds??300)));
  const dedupe=dedupeSeconds>0?createHash('sha256').update(JSON.stringify([
    event.kind,severity,ip,actorId,targetId,route,Math.floor(Date.now()/(dedupeSeconds*1000)),
  ])).digest():null;
  try {
    const result=await execute(`INSERT INTO security_events
      (kind,severity,ip,actor_id,target_id,route,dedupe_key,created_at,last_seen_at)
      VALUES (?,?,?,?,?,?,?,UTC_TIMESTAMP(),UTC_TIMESTAMP())
      ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id), occurrences=LEAST(4294967295,occurrences+1),last_seen_at=UTC_TIMESTAMP()`,
    [event.kind,severity,ip,actorId,targetId,route,dedupe]);
    return String(result.insertId);
  } catch {
    reportPersistenceFailure();
    return null;
  }
}

export function recordDatabaseFailure(error:unknown) {
  const detail=error as {code?:unknown;sqlState?:unknown}|null;
  const code=detail?.code;
  if(!(typeof detail?.sqlState==='string'||(typeof code==='string'&&
    /^(?:ER_|PROTOCOL_|ECONNREFUSED$|ECONNRESET$|ETIMEDOUT$|EPIPE$)/.test(code))))return false;
  void emitSecurityEvent({kind:'database_error',dedupeSeconds:900});
  return true;
}

function routeFor(path:string):SecurityRoute {
  if(/^\/api\/admin\/(?:login|login-verify|challenge|mfa\/verify)(?:\/|$)/i.test(path))return 'login';
  if(/^\/api\/admin\/(?:account|password|mfa|logout)(?:\/|$)/i.test(path))return 'account';
  if(/^\/api\/admin\/team(?:\/|$)/i.test(path))return 'team';
  if(/^\/api\/admin\/security(?:\/|$)/i.test(path))return 'security';
  if(/^\/api\/admin(?:\/|$)/i.test(path))return 'admin';
  if(/^\/api\/(?:enquiries|consultations)(?:\/|$)/i.test(path))return 'forms';
  if(/^\/api\/track(?:\/|$)/i.test(path))return 'analytics';
  if(/^\/api\/health(?:\/|$)/i.test(path))return 'health';
  return 'public';
}

type ActivityCounter={requests:number;rejected:number};
const activity=new Map<string,ActivityCounter>();
let trafficBucket=0;
let totalTraffic=0;
let accessAlerts=0;
function advanceTrafficWindow() {
  const bucket=Math.floor(Date.now()/60_000);
  if(trafficBucket!==bucket) {
    trafficBucket=bucket;
    totalTraffic=0;
    accessAlerts=0;
    activity.clear();
  }
}

function countActivity(ip:string,route:SecurityRoute,status:number) {
  totalTraffic++;
  if(totalTraffic===3000)void emitSecurityEvent({kind:'traffic_spike',dedupeSeconds:300});
  const key=ip+'|'+route;
  let entry=activity.get(key);
  if(!entry) {
    if(activity.size>=8192)return;
    entry={requests:0,rejected:0};
    activity.set(key,entry);
  }
  entry.requests++;
  if([400,401,403,404,413,429].includes(status))entry.rejected++;
  if(entry.requests===(route==='forms'?60:240))void emitSecurityEvent({kind:'traffic_spike',ip,route,dedupeSeconds:300});
  if(entry.rejected===12)void emitSecurityEvent({kind:'suspicious_request',ip,route,dedupeSeconds:300});
}

export const securityRequestMonitor:RequestHandler=(request,response,next)=>{
  const path=request.path;
  if(!/^\/api(?:\/|$)/i.test(path)){next();return;}
  const route=routeFor(path);
  const ip=clientIp(request);
  response.once('finish',()=>{
    const status=response.statusCode;
    const actorId=request.adminUser?.id;
    if(status>=500) {
      if(!response.locals.securityDatabaseFailure) {
        void emitSecurityEvent({kind:status>=502?'api_error':'server_error',route,dedupeSeconds:300});
      }
      return;
    }
    if(route==='health'||/^\/api\/admin\/me\/?$/i.test(path)||route==='login')return;
    advanceTrafficWindow();
    if([401,403].includes(status)&&/^\/api\/admin(?:\/|$)/i.test(path)&&!response.locals.securityIpBlocked&&accessAlerts<240){
      accessAlerts++;
      void emitSecurityEvent({kind:'unauthorized_access',ip,actorId,route,dedupeSeconds:300});
    }
    if(ip&&!isLoopbackAddress(ip)&&!response.locals.securityIpBlocked)countActivity(ip,route,status);
  });
  next();
};

type IpBlock={ip:string;expires_at:Date};
let activeBlocks:Map<string,number>|undefined;
let lastBlockRead=0;
let blockRefresh:Promise<void>|undefined;
let blockGeneration=0;

async function reloadBlocks() {
  if(activeBlocks&&Date.now()-lastBlockRead<3000)return;
  if(blockRefresh)return blockRefresh;
  const generation=blockGeneration;
  blockRefresh=rows<IpBlock>('SELECT ip,expires_at FROM security_ip_blocks WHERE expires_at>UTC_TIMESTAMP()')
    .then((records)=>{
      if(blockGeneration!==generation)return;
      activeBlocks=new Map(records.map((record)=>[record.ip,record.expires_at.getTime()]));
      lastBlockRead=Date.now();
    })
    .catch(()=>{
      // Keep any known blocks in force until expiry, and retain normal auth and rate limits.
      lastBlockRead=Date.now();
      activeBlocks??=new Map();
      reportPersistenceFailure();
    })
    .finally(()=>{blockRefresh=undefined;});
  return blockRefresh;
}

async function invalidateBlocks() {
  blockGeneration++;
  lastBlockRead=0;
  await blockRefresh;
  await reloadBlocks();
}

export const enforceBlockedIp:RequestHandler=async (request,response,next)=>{
  if(!/^\/api\/(?:admin|enquiries|consultations|track)(?:\/|$)/i.test(request.path)){next();return;}
  const ip=clientIp(request);
  if(!ip||isLoopbackAddress(ip)){next();return;}
  await reloadBlocks();
  if((activeBlocks?.get(ip)??0)>Date.now()){
    response.locals.securityIpBlocked=true;
    response.status(403).json({error:'Requests from this address are temporarily blocked.'});
    return;
  }
  next();
};

const paging={
  page:z.coerce.number().int().min(1).max(1000).default(1),
  limit:z.coerce.number().int().min(1).max(100).default(30),
  q:z.string().trim().max(120).default(''),
};
const filters=z.object({...paging,severity:z.enum(severities).optional(),status:z.enum(statuses).optional(),kind:z.enum(eventKinds).optional()});
type Filters=z.infer<typeof filters>;
const searchPattern=(value:string)=>'%'+value.replace(/[!%_]/g,(character)=>'!'+character)+'%';
const titleFor=(kind:SecurityEventKind)=>securityEventTitles[kind]??'Security event';
function selectEvents(query:Filters,limit:number,offset:number) {
  const where:string[]=[];
  const params:(string|number)[]=[];
  for(const field of ['severity','status','kind'] as const) {
    const value=query[field];
    if(value){where.push(field+'=?');params.push(value);}
  }
  if(query.q) {
    const matching=eventKinds.filter((kind)=>titleFor(kind).toLowerCase().includes(query.q.toLowerCase()));
    let condition=`(kind LIKE ? ESCAPE '!' OR ip LIKE ? ESCAPE '!' OR route LIKE ? ESCAPE '!' OR CAST(actor_id AS CHAR)=? OR CAST(target_id AS CHAR)=?`;
    const search=searchPattern(query.q);
    params.push(search,search,search,query.q,query.q);
    if(matching.length) {
      condition+=' OR kind IN ('+matching.map(()=>'?').join(',')+')';
      params.push(...matching);
    }
    where.push(condition+')');
  }
  return rows<EventRow>('SELECT '+eventColumns+' FROM security_events '+(where.length?'WHERE '+where.join(' AND '):'')+
    ' ORDER BY security_events.last_seen_at DESC,security_events.id DESC LIMIT ? OFFSET ?',[...params,limit,offset]);
}

function csvField(value:unknown) {
  const raw=value instanceof Date?value.toISOString():String(value??'');
  const safe=/^[\s\u0000-\u001f]*[=+\-@]/.test(raw)?"'"+raw:raw;
  return '"'+safe.replaceAll('"','""')+'"';
}

const manageableIp=z.string().trim().max(45).transform((value,context)=>{
  const ip=normalizeIp(value);
  if(!ip) {context.addIssue({code:'custom',message:'Enter one valid IPv4 or IPv6 address.'});return z.NEVER;}
  return ip;
});
const ipSignals=['login_failed','login_locked','unusual_login','unauthorized_access','suspicious_request','traffic_spike'] as const;
type IpRow={ip:string;blocked:number;expires_at:Date|null;reason:string|null;signals:number|string;last_seen_at:Date|null};

export function securityRouter() {
  const router=Router();
  const administrator=allow('admin');
  router.get('/summary',administrator,async (_request,response)=>{
    const values=await rows<{status:AlertStatus;severity:Severity;count:number|string}>(
      "SELECT status,severity,COUNT(*) count FROM security_events WHERE status<>'resolved' GROUP BY status,severity");
    const counts={critical:0,high:0,medium:0,low:0};
    let unread=0;
    let open=0;
    for(const {status,severity,count} of values) {
      const amount=Number(count);
      counts[severity]+=amount;
      open+=amount;
      if(status==='open')unread+=amount;
    }
    response.json({counts,unread,open});
  });

  router.get('/events',administrator,async (request,response)=>{
    const query=filters.parse(request.query);
    const items=await selectEvents(query,query.limit+1,(query.page-1)*query.limit);
    response.json({items:items.slice(0,query.limit).map((event)=>({...event,title:titleFor(event.kind)})),more:items.length>query.limit});
  });
  router.get('/events.csv',administrator,async (request,response)=>{
    const query=filters.parse(request.query);
    const items=await selectEvents(query,10001,0);
    const columnNames=['ID','Event','Severity','Status','IP','Actor account ID','Target account ID','Route group','Occurrences','First seen UTC','Last seen UTC','Acknowledged UTC','Resolved UTC'];
    const data=items.slice(0,10000).map((event)=>[event.id,titleFor(event.kind),event.severity,event.status,event.ip,
      event.actor_id,event.target_id,event.route,event.occurrences,event.created_at,event.last_seen_at,event.acknowledged_at,event.resolved_at]);
    await audit(request.adminUser!.id,'security_csv_exported',String(data.length));
    if(items.length>10000)response.set('X-Export-Truncated','true');
    response.attachment('raisul-security-events.csv').type('text/csv').send([columnNames,...data].map((row)=>row.map(csvField).join(',')).join('\r\n'));
  });
  router.patch('/events/:id',administrator,async (request,response)=>{
    const id=z.string().regex(/^[1-9]\d{0,19}$/).refine((value)=>BigInt(value)<=18446744073709551615n).parse(request.params.id);
    const {status}=z.object({status:z.enum(['acknowledged','resolved'])}).parse(request.body);
    const result=await transaction(async (db)=>{
      const [event]=await rows<{status:AlertStatus}>('SELECT status FROM security_events WHERE id=? FOR UPDATE',[id],db);
      if(!event)return 'missing';
      if(event.status===status||event.status==='resolved')return 'already';
      if(status==='resolved') {
        await execute("UPDATE security_events SET status='resolved',acknowledged_at=COALESCE(acknowledged_at,UTC_TIMESTAMP()),resolved_at=UTC_TIMESTAMP(),dedupe_key=NULL WHERE id=?",[id],db);
      } else {
        await execute("UPDATE security_events SET status='acknowledged',acknowledged_at=UTC_TIMESTAMP() WHERE id=?",[id],db);
      }
      await audit(request.adminUser!.id,'security_event_'+status,id,db);
      return 'changed';
    });
    if(result==='missing'){response.status(404).json({error:'Security event not found.'});return;}
    response.sendStatus(204);
  });

  router.get('/ips',administrator,async (request,response)=>{
    const query=z.object({...paging,status:z.enum(['suspicious','blocked']).default('suspicious')}).parse(request.query);
    const pattern=searchPattern(query.q);
    const limit=query.limit+1;
    const offset=(query.page-1)*query.limit;
    const signals=ipSignals.map(()=>'?').join(',');
    const items=query.status==='blocked'?await rows<IpRow>(`SELECT b.ip,1 AS blocked,b.expires_at,b.reason,
      COALESCE(SUM(e.occurrences),0) AS signals,MAX(e.last_seen_at) AS last_seen_at
      FROM security_ip_blocks b LEFT JOIN security_events e ON e.ip=b.ip AND e.kind IN (${signals})
      AND e.last_seen_at>=TIMESTAMPADD(DAY,-30,UTC_TIMESTAMP())
      WHERE b.expires_at>UTC_TIMESTAMP() AND b.ip LIKE ? ESCAPE '!'
      GROUP BY b.ip,b.expires_at,b.reason ORDER BY b.expires_at DESC,b.ip LIMIT ? OFFSET ?`,[...ipSignals,pattern,limit,offset])
      :await rows<IpRow>(`SELECT e.ip,0 AS blocked,NULL AS expires_at,NULL AS reason,
        SUM(e.occurrences) AS signals,MAX(e.last_seen_at) AS last_seen_at
        FROM security_events e LEFT JOIN security_ip_blocks b ON b.ip=e.ip AND b.expires_at>UTC_TIMESTAMP()
        WHERE b.ip IS NULL AND e.ip LIKE ? ESCAPE '!' AND e.kind IN (${signals})
        AND e.last_seen_at>=TIMESTAMPADD(DAY,-30,UTC_TIMESTAMP()) AND e.ip NOT LIKE '127.%' AND e.ip<>'::1'
        GROUP BY e.ip ORDER BY signals DESC,last_seen_at DESC,e.ip LIMIT ? OFFSET ?`,[pattern,...ipSignals,limit,offset]);
    response.json({items:items.slice(0,query.limit).map((item)=>({...item,signals:Number(item.signals),blocked:!!item.blocked})),more:items.length>query.limit});
  });
  router.post('/ips',administrator,async (request,response)=>{
    const {ip,reason,hours}=z.object({ip:manageableIp,reason:z.string().trim().max(160).default(''),hours:z.number().int().min(1).max(720).default(24)}).parse(request.body);
    if(isLoopbackAddress(ip)||ip==='::'||ip==='0.0.0.0'||ip===clientIp(request)) {
      response.status(400).json({error:'The current connection and local addresses cannot be blocked.'});
      return;
    }
    const actorId=request.adminUser!.id;
    await transaction(async (db)=>{
      await execute(`INSERT INTO security_ip_blocks(ip,reason,expires_at,created_at,created_by)
        VALUES (?,?,TIMESTAMPADD(HOUR,?,UTC_TIMESTAMP()),UTC_TIMESTAMP(),?)
        ON DUPLICATE KEY UPDATE reason=VALUES(reason),expires_at=VALUES(expires_at),created_at=VALUES(created_at),created_by=VALUES(created_by)`,[ip,reason,hours,actorId],db);
      await audit(actorId,'security_ip_blocked',ip,db);
    });
    await invalidateBlocks();
    await emitSecurityEvent({kind:'ip_blocked',ip,actorId,route:'security',dedupeSeconds:0});
    response.sendStatus(204);
  });
  router.delete('/ips',administrator,async (request,response)=>{
    const {ip}=z.object({ip:manageableIp}).parse(request.body);
    const actorId=request.adminUser!.id;
    const removed=await transaction(async (db)=>{
      const result=await execute('DELETE FROM security_ip_blocks WHERE ip=?',[ip],db);
      if(result.affectedRows)await audit(actorId,'security_ip_unblocked',ip,db);
      return result.affectedRows>0;
    });
    if(removed){
      await invalidateBlocks();
      await emitSecurityEvent({kind:'ip_unblocked',ip,actorId,route:'security',dedupeSeconds:0});
    }
    response.sendStatus(204);
  });
  router.get('/audit',administrator,async (request,response)=>{
    const {q,page,limit}=z.object(paging).parse(request.query);
    const pattern=searchPattern(q);
    // Legacy audit rows use the database's local clock. Return UTC like the security events.
    const items=await rows(`SELECT CAST(a.id AS CHAR) AS id,a.action,a.subject,u.name,
      TIMESTAMPADD(SECOND,UNIX_TIMESTAMP(a.created_at),CAST('1970-01-01 00:00:00' AS DATETIME)) AS created_at
      FROM audit_log a LEFT JOIN team_users u ON u.id=a.user_id
      WHERE a.action LIKE ? ESCAPE '!' OR a.subject LIKE ? ESCAPE '!' OR u.name LIKE ? ESCAPE '!'
      ORDER BY a.id DESC LIMIT ? OFFSET ?`,[pattern,pattern,pattern,limit+1,(page-1)*limit]);
    response.json({items:items.slice(0,limit),more:items.length>limit});
  });
  return router;
}

export function securityLogRetentionDays() {
  return z.coerce.number().int().min(7).max(365).catch(90).parse(process.env.SECURITY_LOG_RETENTION_DAYS??90);
}

export async function pruneSecurityTelemetry() {
  await execute('DELETE FROM security_events WHERE last_seen_at<TIMESTAMPADD(DAY,?,UTC_TIMESTAMP())',[-securityLogRetentionDays()]);
  await execute('DELETE FROM security_ip_blocks WHERE expires_at<TIMESTAMPADD(DAY,-7,UTC_TIMESTAMP())');
}
