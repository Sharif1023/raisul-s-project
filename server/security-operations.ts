import { readdir, lstat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { queueRowLock, execute, pool, rows, transaction } from './db';
import { enquiryEmailStatus, smtpConfig } from './enquiry-email';
import { emitSecurityEvent, securityEventTitles } from './security-monitor';

type CheckName='database'|'api'|'backup'|'smtp';
type CheckState='healthy'|'degraded'|'unavailable'|'not_configured';
type Check={name:CheckName;state:CheckState;summary:string;checked_at:Date;latency_ms:number|null};
type AlertKind=keyof typeof securityEventTitles;
type Job={event_id:number|string;attempts:number;kind:AlertKind;created_at:Date};
const maximumAttempts=6;
const checkInterval=30_000;
const alertRecipient=()=>z.email().max(254).catch('').parse(process.env.SECURITY_ALERT_EMAIL?.trim()||'');
const backupMaxAge=()=>z.coerce.number().int().min(1).max(8760).catch(36).parse(process.env.SECURITY_BACKUP_MAX_HOURS||36);

export async function inspectBackupDirectory(directory:string|undefined,maxAgeHours:number,now=Date.now()) {
  if(!directory?.trim()||!isAbsolute(directory)) {
    return {state:'not_configured',summary:'Set an absolute directory for completed backup files.'} as const;
  }
  try {
    const entries=await readdir(directory,{withFileTypes:true});
    const candidates=entries.filter((entry)=>entry.isFile()&&/\.(?:sql(?:\.gz|\.zst)?|dump(?:\.gz|\.zst)?|xbstream)$/i.test(entry.name));
    let newest=0;
    for(const entry of candidates) {
      const file=await lstat(join(directory,entry.name)).catch(()=>null);
      if(file?.isFile()&&file.size>0&&file.mtimeMs<=now+60_000)newest=Math.max(newest,file.mtimeMs);
    }
    if(!newest)return {state:'degraded',summary:'No nonempty completed backup file was found.'} as const;
    const age=Math.max(0,now-newest);
    const latest=new Date(newest).toISOString();
    if(age>maxAgeHours*3600_000)return {state:'degraded',summary:`Latest backup is older than ${maxAgeHours} hours (${latest}).`} as const;
    return {state:'healthy',summary:'Latest completed backup file: '+latest+'.'} as const;
  }catch {
    return {state:'unavailable',summary:'The configured backup directory could not be read.'} as const;
  }
}

async function saveCheck(name:CheckName,state:CheckState,summary:string,latency:number|null=null) {
  await execute(`INSERT INTO security_checks (name,state,summary,checked_at,latency_ms) VALUES (?,?,?,UTC_TIMESTAMP(),?)
    ON DUPLICATE KEY UPDATE state=VALUES(state),summary=VALUES(summary),checked_at=VALUES(checked_at),latency_ms=VALUES(latency_ms)`,
    [name,state,summary,latency]);
}

export async function securityOperationsStatus() {
  const [checks,[counts],enquiryMail]=await Promise.all([
    rows<Check>('SELECT name,state,summary,checked_at,latency_ms FROM security_checks ORDER BY name'),
    rows<{waiting:number|string;failed:number|string;delivered:number|string}>(`SELECT
      COUNT(CASE WHEN delivered_at IS NULL AND attempts<? THEN 1 END) waiting,
      COUNT(CASE WHEN delivered_at IS NULL AND attempts>=? THEN 1 END) failed,
      COUNT(delivered_at) delivered FROM security_email_jobs`,[maximumAttempts,maximumAttempts]),
    enquiryEmailStatus(),
  ]);
  return {
    checks:checks.map((check)=>{
      const allowedAge=check.name==='smtp'?10*60_000:2*60_000;
      return check.state!=='not_configured'&&Date.now()-check.checked_at.getTime()>allowedAge
        ? {...check,state:'unavailable',summary:'The monitor has not checked in recently.'}
        : check;
    }),backupMaxHours:backupMaxAge(),
    criticalEmail:{configured:!!(alertRecipient()&&smtpConfig()),waiting:Number(counts.waiting),failed:Number(counts.failed),delivered:Number(counts.delivered)},
    enquiryEmail:{enabled:enquiryMail.enabled,configured:enquiryMail.configured&&!!enquiryMail.recipient,waiting:enquiryMail.waiting,failed:enquiryMail.failed},
  };
}

async function enqueueCriticalEvents() {
  // Only recent events are eligible after configuration or downtime. Each event ID is queued once.
  await execute(`INSERT INTO security_email_jobs(event_id,next_attempt)
    SELECT e.id,UTC_TIMESTAMP() FROM security_events e LEFT JOIN security_email_jobs j ON j.event_id=e.id
    WHERE e.severity='critical' AND e.created_at>=TIMESTAMPADD(DAY,-1,UTC_TIMESTAMP()) AND j.event_id IS NULL
    ORDER BY e.id DESC LIMIT 1000 ON DUPLICATE KEY UPDATE event_id=security_email_jobs.event_id`);
}

async function claimEmail() {
  return transaction(async (db)=>{
    const [job]=await rows<Job>(`SELECT j.event_id,j.attempts,e.kind,e.created_at FROM security_email_jobs j
      JOIN security_events e ON e.id=j.event_id
      WHERE j.delivered_at IS NULL AND j.attempts<? AND j.next_attempt<=UTC_TIMESTAMP()
      ORDER BY j.next_attempt,j.event_id LIMIT 1 ${queueRowLock}`,[maximumAttempts],db);
    if(!job)return null;
    await execute('UPDATE security_email_jobs SET attempts=attempts+1,next_attempt=TIMESTAMPADD(MINUTE,2,UTC_TIMESTAMP()) WHERE event_id=?',[job.event_id],db);
    return {...job,attempts:job.attempts+1};
  });
}

function errorCategory(error:unknown) {
  const code=(error as {code?:unknown}|null)?.code;
  if(code==='EAUTH')return 'SMTP authentication failed';
  if(code==='EENVELOPE')return 'SMTP rejected the envelope';
  if(code==='ETIMEDOUT'||code==='ECONNECTION'||code==='ESOCKET')return 'SMTP connection failed';
  return 'SMTP delivery failed';
}

function securityWorker(probe:()=>Promise<string>,batch:number) {
  const configuration=smtpConfig();
  const recipient=alertRecipient();
  const transport=configuration?nodemailer.createTransport({
    ...configuration,connectionTimeout:6000,greetingTimeout:6000,socketTimeout:12000,
  }):null;
  let active=true;
  let apiFailures=0;
  let databaseFailures=0;
  let lastSmtpCheck=0;
  let lastOfflineAttempt=0;
  let lastOfflineAlert=0;
  let lostDatabaseAt=0;

  async function send(subject:string,text:string,eventId?:number|string) {
    if(!transport||!recipient||!configuration)return;
    await transport.sendMail({
      from:{name:'Raisul’s Marketing Lab Security',address:configuration.from},
      to:recipient,subject,text,
      ...(eventId?{messageId:`<security-event-${eventId}@${configuration.from.split('@').at(-1)}>`}:{}),
      disableFileAccess:true,disableUrlAccess:true,
    });
  }

  async function check() {
    const started=Date.now();
    try {
      await pool.query({sql:'SELECT 1',timeout:4000});
    } catch {
      databaseFailures++;
      lostDatabaseAt ||= started;
      // A database outage cannot enqueue its own alert. Use SMTP independently with a cooldown.
      if(databaseFailures===2||started-lastOfflineAttempt>=30*60_000&&databaseFailures>2) {
        lastOfflineAttempt=started;
        if(transport&&recipient){
          try {
            await send('Critical security alert: database unavailable','The application could not reach its database. Check the database connection when service is restored.');
            lastOfflineAlert=Date.now();
          } catch { /* An external uptime monitor is needed if both database and mail are unavailable. */ }
        }
      }
      return;
    }
    await saveCheck('database','healthy','Database query succeeded.',Date.now()-started);
    if(lostDatabaseAt) {
      await emitSecurityEvent({kind:'database_error',severity:lastOfflineAlert>=lostDatabaseAt?'high':'critical',dedupeSeconds:900});
      lostDatabaseAt=0;
    }
    databaseFailures=0;

    const apiStarted=Date.now();
    try {
      const summary=await probe();
      await saveCheck('api','healthy',summary,Date.now()-apiStarted);
      apiFailures=0;
    } catch {
      apiFailures++;
      await saveCheck('api','unavailable','The local API health endpoint did not respond successfully.');
      if(apiFailures>=2)await emitSecurityEvent({kind:'api_unavailable',severity:'critical',dedupeSeconds:1800});
    }

    const backup=await inspectBackupDirectory(process.env.SECURITY_BACKUP_DIR,backupMaxAge());
    await saveCheck('backup',backup.state,backup.summary);
    if(backup.state==='degraded'||backup.state==='unavailable')await emitSecurityEvent({kind:'backup_stale',severity:'high',dedupeSeconds:21600});

    if(!transport)await saveCheck('smtp','not_configured','Configure the existing SMTP relay to monitor delivery.');
    else if(Date.now()-lastSmtpCheck>=5*60_000) {
      lastSmtpCheck=Date.now();
      try {
        await transport.verify();
        await saveCheck('smtp','healthy','SMTP connection and authentication succeeded.',Date.now()-lastSmtpCheck);
      } catch (error) {
        await saveCheck('smtp','unavailable',errorCategory(error)+'.');
        await emitSecurityEvent({kind:'email_delivery_failure',severity:'high',dedupeSeconds:3600});
      }
    }
    const enquiries=await enquiryEmailStatus();
    if(enquiries.failed)await emitSecurityEvent({kind:'email_delivery_failure',severity:'high',dedupeSeconds:3600});
  }

  async function drain() {
    if(!transport||!recipient)return;
    await enqueueCriticalEvents();
    for(let count=0;active&&count<batch;count++) {
      const job=await claimEmail();
      if(!job)return;
      const title=securityEventTitles[job.kind]||'Critical event';
      try {
        await send('Critical security alert: '+title,
          [title,'Event: '+job.event_id,'Recorded (UTC): '+job.created_at.toISOString(),'Review the event with your website administrator.'].join('\n'),job.event_id);
        await execute('UPDATE security_email_jobs SET delivered_at=UTC_TIMESTAMP(),last_failure=NULL WHERE event_id=? AND attempts=?',[job.event_id,job.attempts]);
      } catch(error) {
        await execute('UPDATE security_email_jobs SET last_failure=?,next_attempt=TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP()) WHERE event_id=? AND attempts=?',
          [errorCategory(error),30*2**(job.attempts-1),job.event_id,job.attempts]);
        if(job.attempts===maximumAttempts)await emitSecurityEvent({kind:'email_delivery_failure',severity:'high',dedupeSeconds:3600});
      }
    }
  }

  return {check,drain,stop:()=>{active=false;},close:()=>transport?.close()};
}
export async function runSecurityTasks(checkHealth:boolean) {
  const worker=securityWorker(async()=>{await rows('SELECT 1');return 'Scheduled API invocation and database query succeeded.';},2);
  try {
    if (checkHealth) await worker.check();
    await worker.drain();
  } finally { worker.close(); }
}
export function startSecurityOperations(apiPort:number) {
  const worker=securityWorker(async()=>{
    const response=await fetch(`http://127.0.0.1:${apiPort}/api/health`,{signal:AbortSignal.timeout(4500),cache:'no-store'});
    if (!response.ok||(await response.json()).ok!==true) throw new Error('Unavailable');
    return 'Local API health endpoint responded.';
  },8);
  let active=true;
  let checksInFlight:Promise<void>|undefined;
  let mailInFlight:Promise<void>|undefined;
  function tickChecks() {
    if(active&&!checksInFlight)checksInFlight=worker.check().catch(()=>{console.error('Security health check did not complete.');}).finally(()=>{checksInFlight=undefined;});
  }
  function tickMail() {
    if(active&&!mailInFlight)mailInFlight=worker.drain().catch(()=>{console.error('Security email queue is temporarily unavailable.');}).finally(()=>{mailInFlight=undefined;});
  }
  const checks=setInterval(tickChecks,checkInterval);
  const mail=setInterval(tickMail,4000);
  checks.unref();mail.unref();
  tickChecks();tickMail();
  return async()=>{
    active=false;
    worker.stop();
    clearInterval(checks);clearInterval(mail);
    await Promise.all([checksInFlight,mailInFlight]);
    worker.close();
  };
}
