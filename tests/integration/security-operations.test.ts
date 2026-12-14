import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm,rmdir,utimes,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createServer as tcpServer } from 'node:net';
import { createServer as httpServer } from 'node:http';
import { testDatabase } from './database';

async function until(check:()=>Promise<boolean>,duration=14_000) {
  const deadline=Date.now()+duration;
  while(!await check()){
    if(Date.now()>=deadline)throw new Error('Timed out waiting for security worker.');
    await new Promise((resolve)=>setTimeout(resolve,60));
  }
}

test('security checks and critical notification retries use real health, backup files and a local SMTP relay',{timeout:45_000},async(t)=>{
  const db=await testDatabase();
  const dir=await mkdtemp(join(tmpdir(),'rml-backups-'));
  const mailbox:string[]=[];
  let rejected=0;
  const relay=tcpServer((socket)=>{
    socket.setEncoding('utf8');
    socket.write('220 localhost security test relay\r\n');
    let buffer='',message='',receiving=false;
    socket.on('error',()=>{});
    socket.on('data',(chunk)=>{
      buffer+=chunk;
      for(let split=buffer.indexOf('\r\n');split!==-1;split=buffer.indexOf('\r\n')){
        const line=buffer.slice(0,split);
        buffer=buffer.slice(split+2);
        if(receiving) {
          if(line==='.') {
            mailbox.push(message);message='';receiving=false;socket.write('250 accepted\r\n');
          }else message+=line+'\n';
          continue;
        }
        if(/^(?:EHLO|HELO) /.test(line))socket.write('250 localhost\r\n');
        else if(line.startsWith('MAIL FROM:')&&!rejected){rejected++;socket.write('451 temporary error\r\n');}
        else if(line==='DATA'){receiving=true;socket.write('354 End data with a single dot\r\n');}
        else if(line==='QUIT'){socket.end('221 bye\r\n');}
        else socket.write('250 ok\r\n');
      }
    });
  });
  const health=httpServer((request,response)=>{
    assert.equal(request.url,'/api/health');response.setHeader('Content-Type','application/json');response.end('{"ok":true}');
  });
  let stop:(()=>Promise<void>)|undefined;
  t.after(async()=>{
    await stop?.();
    const close=(server:typeof health|typeof relay)=>server.listening?new Promise<void>((resolve)=>server.close(()=>resolve())):Promise.resolve();
    await Promise.all([close(health),close(relay)]);
    await db.dispose();
    await Promise.all(['pending.sql.tmp','complete.sql'].map((name)=>rm(join(dir,name),{force:true})));
    await rmdir(dir);
  });
  relay.listen(0,'127.0.0.1');health.listen(0,'127.0.0.1');
  await Promise.all([once(relay,'listening'),once(health,'listening')]);
  const smtp=relay.address(),api=health.address();
  assert.ok(smtp&&typeof smtp!=='string'&&api&&typeof api!=='string');
  for(const key of ['SMTP_USER','SMTP_PASSWORD'])delete process.env[key];
  Object.assign(process.env,{SMTP_HOST:'127.0.0.1',SMTP_PORT:String(smtp.port),SMTP_FROM:'security@example.test',
    SMTP_REQUIRE_TLS:'false',SMTP_SECURE:'false',SECURITY_ALERT_EMAIL:'owner@example.test',SECURITY_BACKUP_DIR:dir,SECURITY_BACKUP_MAX_HOURS:'12'});
  const {migrateDatabase}=await import('../../server/migrations');
  await migrateDatabase();
  const {rows,execute}=await import('../../server/db');
  const {emitSecurityEvent}=await import('../../server/security-monitor');
  const {inspectBackupDirectory,securityOperationsStatus,startSecurityOperations}=await import('../../server/security-operations');
  assert.equal((await inspectBackupDirectory(dir,12)).state,'degraded');
  await writeFile(join(dir,'pending.sql.tmp'),'incomplete');
  const backup=join(dir,'complete.sql');
  await writeFile(backup,'-- Test-only dump artifact\n');
  const old=new Date(Date.now()-13*3600_000);
  await utimes(backup,old,old);
  assert.equal((await inspectBackupDirectory(dir,12)).state,'degraded');
  await utimes(backup,new Date(),new Date());
  assert.equal((await inspectBackupDirectory(dir,12)).state,'healthy');
  await emitSecurityEvent({kind:'server_error',severity:'critical',ip:'198.51.100.21',dedupeSeconds:60});
  await emitSecurityEvent({kind:'server_error',severity:'critical',ip:'198.51.100.21',dedupeSeconds:60});
  stop=startSecurityOperations(api.port);
  await until(async()=>!!(await rows('SELECT event_id FROM security_email_jobs WHERE attempts=1 AND last_failure IS NOT NULL')).length);
  await execute('UPDATE security_email_jobs SET next_attempt=UTC_TIMESTAMP()');
  await until(async()=>!!(await rows('SELECT event_id FROM security_email_jobs WHERE delivered_at IS NOT NULL AND attempts=2')).length);
  const status=await securityOperationsStatus();
  assert.equal(status.criticalEmail.delivered,1);
  assert.equal(status.criticalEmail.waiting,0);
  assert.equal(rejected,1);
  assert.equal(mailbox.length,1);
  assert.match(mailbox[0],/Critical security alert/);
  assert.ok(!mailbox[0].includes('198.51.100.21'));
  assert.equal(status.checks.length,4);
  assert.ok(status.checks.every((check)=>check.state==='healthy'));
});
