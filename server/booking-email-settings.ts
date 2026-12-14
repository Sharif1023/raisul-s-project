import { randomUUID } from 'node:crypto';
import type { PoolConnection } from 'mysql2/promise';
import { Router } from 'express';
import { z } from 'zod';
import { googleSmtpDefaults, type BookingDelivery, type SmtpAccountSummary, type SmtpSettings } from '../lib/booking-email';
import { sharedRowLock,audit, execute, rows, transaction } from './db';
import { GmailMailboxUnavailableError, gmailMailboxStatus, readGmailMailbox } from './gmail-mailbox';
import { limit } from './security';
import {
  bookingSmtp, businessName, describeSmtpFailure, emailAddress, openSmtpSecret,
  sealSmtpSecret, SmtpConfigurationError, smtpAccountInput, smtpEncryptionConfigured, type BookingSmtp, type SmtpAccount,
} from './managed-smtp';

const uuid = z.uuid();
const revisionNumber = z.number().int().positive().max(4294967295);
const revisionInput = z.object({ revision:revisionNumber });
type AccountRow = SmtpSettings & {
  id:string; revision:number; password_sealed:Buffer; connection_status:SmtpAccountSummary['connectionStatus'];
  last_success_at:Date|null; last_error:string|null;
};
type Selection = { active_id:string|null; managed:number };
type History = BookingDelivery & { queuedAt:Date };

class SettingsError extends Error {
  constructor(readonly status:number,message:string) { super(message); }
}
const revisionError = () => new SettingsError(409,'This account changed. Refresh Email Settings and try again.');
const accountScope = (id:string,settings:SmtpSettings) => JSON.stringify([
  'account',id,settings.provider,settings.host,settings.port,settings.security,settings.username,
]);

function accountDetails(account:AccountRow):SmtpSettings {
  const { provider,sender,host,port,security,username } = account;
  return { provider,sender,host,port,security,username };
}
function credentials(account:AccountRow):SmtpAccount {
  return { ...accountDetails(account), password:openSmtpSecret(account.password_sealed,accountScope(account.id,account)) };
}
async function readAccount(id:string,db?:PoolConnection) {
  const [account] = await rows<AccountRow>('SELECT * FROM smtp_accounts WHERE id=?'+(db?' '+sharedRowLock:''),[id],db);
  if (!account) throw new SettingsError(404,'Email account not found.');
  return account;
}
async function lockSelection(db:PoolConnection) {
  const [selection] = await rows<Selection>('SELECT active_id,managed FROM booking_email_settings WHERE id=1 FOR UPDATE',[],db);
  return selection;
}
export async function bookingEmailRouting(db:PoolConnection) {
  // Shared selection lock orders each booking against concurrent account changes.
  const [selection] = await rows<Selection>(`SELECT active_id,managed FROM booking_email_settings WHERE id=1 ${sharedRowLock}`,[],db);
  if (!selection.active_id) return { managed:!!selection.managed, account:null, error:'Select an active account in Email Settings.' };
  try { return { managed:true, account:credentials(await readAccount(selection.active_id,db)), error:null }; }
  catch (error) {
    if (!(error instanceof SmtpConfigurationError)) throw error;
    return { managed:true, account:null, error:describeSmtpFailure(error).message };
  }
}

export async function managedEmailStatus() {
  const accounts=await rows<{sender:string;active:number;connection_status:SmtpAccountSummary['connectionStatus']}>(`
    SELECT a.sender,(a.id <=> s.active_id) AS active,a.connection_status FROM smtp_accounts a
    CROSS JOIN booking_email_settings s WHERE s.id=1 ORDER BY active DESC,a.sender`);
  const active=accounts.find((account)=>account.active);
  const connected=accounts.find((account)=>account.connection_status==='connected');
  const failed=accounts.find((account)=>account.connection_status==='failed');
  const state=active?(smtpEncryptionConfigured()&&active.connection_status==='connected'?'active':'failed')
    :connected?'inactive':failed?'failed':accounts.length?'untested':'none';
  return {state,address:(active??connected??failed)?.sender??null,selected:Boolean(active)};
}

async function history() {
  const [admin,customer] = await Promise.all([
    rows<History>(`SELECT enquiry_id AS id,'admin' AS kind,recipient AS address,attempts,last_error AS lastError,managed_queued_at AS queuedAt,
      CASE WHEN delivered_at IS NOT NULL THEN 'accepted' WHEN failed_at IS NOT NULL THEN 'failed'
      WHEN smtp_in_flight THEN 'sending' WHEN attempts>0 THEN 'retrying' ELSE 'queued' END AS status
      FROM enquiry_email_jobs WHERE provider='managed' ORDER BY managed_queued_at DESC,enquiry_id DESC LIMIT 20`),
    rows<History>(`SELECT ec.enquiry_id AS id,'customer' AS kind,e.email AS address,ec.attempts,ec.last_error AS lastError,ec.managed_queued_at AS queuedAt,
      CASE WHEN ec.accepted_at IS NOT NULL OR ec.verified_at IS NOT NULL THEN 'accepted' WHEN ec.failed_at IS NOT NULL THEN 'failed'
      WHEN ec.smtp_in_flight THEN 'sending' WHEN ec.attempts>0 THEN 'retrying' ELSE 'queued' END AS status
      FROM enquiry_email_confirmations ec JOIN enquiries e ON e.id=ec.enquiry_id
      WHERE ec.provider='managed' ORDER BY ec.managed_queued_at DESC,ec.enquiry_id DESC LIMIT 20`),
  ]);
  return [...admin,...customer].sort((a,b) => +b.queuedAt - +a.queuedAt).slice(0,30);
}

export function bookingEmailRouter(smtp:BookingSmtp = bookingSmtp) {
  const router = Router();
  const mutations = limit(35,600000);
  const smtpCalls = limit(18,600000);
  let ongoing = 0;
  async function runSmtp(call:()=>Promise<void>) {
    if (ongoing >= 3) throw new SettingsError(429,'Email tests are busy. Try again shortly.');
    ongoing++;
    try { return await call(); } finally { ongoing--; }
  }
  function requireKey() {
    if (!smtpEncryptionConfigured()) throw new SettingsError(503,'The deployment needs a one-time email encryption key before accounts can be saved.');
  }
  function requireRevision(account:AccountRow,revision:number) {
    if (account.revision !== revision) throw revisionError();
  }
  async function addAccount(input:SmtpAccount,actor:number,source?:'legacy') {
    requireKey();
    const id = randomUUID();
    await transaction(async (db) => {
      await lockSelection(db);
      if (source === 'legacy') {
        if ((await rows('SELECT id FROM smtp_accounts WHERE provider=\'gmail\' AND sender=? LIMIT 1',[input.sender],db)).length) {
          throw new SettingsError(409,'This Gmail address is already in Email Settings.');
        }
      }
      await execute(`INSERT INTO smtp_accounts (id,provider,sender,host,port,security,username,password_sealed)
        VALUES (?,?,?,?,?,?,?,?)`,[id,input.provider,input.sender,input.host,input.port,input.security,input.username,
        sealSmtpSecret(input.password,accountScope(id,input))],db);
      await audit(actor,'booking_email_added',id,db);
    });
    return id;
  }
  function verify(account:SmtpAccount) {
    return runSmtp(() => smtp.verify(account));
  }
  async function recordResult(account:AccountRow,error:string|null) {
    const result = await execute(`UPDATE smtp_accounts SET connection_status=?,last_error=?,
      last_success_at=IF(? IS NULL,UTC_TIMESTAMP(),last_success_at) WHERE id=? AND revision=?`,
    [error?'failed':'connected',error,error,account.id,account.revision]);
    if (result.affectedRows !== 1) throw revisionError();
  }
  function safeFailure(error:unknown) {
    if (error instanceof SettingsError) throw error;
    return describeSmtpFailure(error).message;
  }
  router.get('/', async (_req,res) => {
    const [[selection],accounts,deliveries,legacy] = await Promise.all([
      rows<Selection>('SELECT active_id,managed FROM booking_email_settings WHERE id=1'),
      rows<AccountRow>(`SELECT id,provider,sender,host,port,security,username,revision,connection_status,last_success_at,last_error
        FROM smtp_accounts ORDER BY sender,id`),
      history(),
      gmailMailboxStatus(),
    ]);
    res.json({
      activeId:selection.active_id, managed:!!selection.managed, encryptionConfigured:smtpEncryptionConfigured(),
      legacyGmailAddress:legacy.active && !accounts.some((account) => account.provider === 'gmail' && account.sender === legacy.address) ? legacy.address : null,
      accounts:accounts.map((account) => ({
        ...accountDetails(account), id:account.id, revision:account.revision, connectionStatus:account.connection_status,
        lastSuccessAt:account.last_success_at, lastError:account.last_error,
      })),
      deliveries,
    });
  });
  router.post('/',mutations,async (req,res) => {
    const input = smtpAccountInput.parse(req.body);
    if (!input.password) throw new SettingsError(400,'Enter the SMTP password.');
    res.status(201).json({id:await addAccount({...input,password:input.password},req.adminUser!.id)});
  });
  router.post('/import-gmail',mutations,async (req,res) => {
    let mailbox;
    try { mailbox = await readGmailMailbox(); }
    catch (error) {
      if (error instanceof GmailMailboxUnavailableError) throw new SettingsError(409,'The existing Gmail credential could not be decrypted.');
      throw error;
    }
    if (!mailbox) throw new SettingsError(404,'There is no existing Gmail account to import.');
    res.status(201).json({id:await addAccount({
      provider:'gmail',sender:mailbox.address,username:mailbox.address,password:mailbox.appPassword,...googleSmtpDefaults,
    },req.adminUser!.id,'legacy')});
  });
  router.put('/:id',mutations,async (req,res) => {
    requireKey();
    const id = uuid.parse(req.params.id);
    const {revision} = revisionInput.parse(req.body);
    const {password,...input} = smtpAccountInput.parse(req.body);
    const current = await readAccount(id);
    requireRevision(current,revision);
    const changed = Object.entries(input).some(([key,value]) => current[key as keyof SmtpSettings] !== value);
    if (!changed && !password) { res.sendStatus(204); return; }
    const newEndpoint = (['host','port','security','username','provider'] as const).some((key) => current[key] !== input[key]);
    if (newEndpoint && !password) throw new SettingsError(400,'Enter the SMTP password when changing the provider, host, port, security or username.');
    let verified = false;
    const [selection] = await rows<Selection>('SELECT active_id,managed FROM booking_email_settings WHERE id=1');
    if (selection.active_id === id) {
      try { await verify({...input,password:password || credentials(current).password}); verified = true; }
      catch (error) { throw new SettingsError(422,safeFailure(error)); }
    }
    await transaction(async (db) => {
      const active = await lockSelection(db);
      requireRevision(await readAccount(id,db),revision);
      if (active.active_id === id && !verified) throw revisionError();
      await execute(`UPDATE smtp_accounts SET provider=?,sender=?,host=?,port=?,security=?,username=?,
        password_sealed=COALESCE(?,password_sealed),revision=revision+1,connection_status=?,
        last_success_at=IF(?,UTC_TIMESTAMP(),NULL),last_error=NULL WHERE id=?`,
      [input.provider,input.sender,input.host,input.port,input.security,input.username,
        password?sealSmtpSecret(password,accountScope(id,input)):null,verified?'connected':'untested',verified,id],db);
      await audit(req.adminUser!.id,'booking_email_updated',id,db);
    });
    res.sendStatus(204);
  });
  router.post('/:id/:action',smtpCalls,async (req,res) => {
    const id = uuid.parse(req.params.id);
    const action = z.enum(['verify','test','activate']).parse(req.params.action);
    const {revision} = revisionInput.parse(req.body);
    const recipient = action === 'test' ? emailAddress.parse(req.body.recipient) : null;
    const account = await readAccount(id);
    requireRevision(account,revision);
    let error:string|null = null;
    try {
      const config = credentials(account);
      if (recipient) await runSmtp(() => smtp.send(config,{
        to:recipient,subject:'Booking email SMTP test',text:`This test message confirms that ${businessName} can send email using ${config.sender}.`,
      },'smtp-test-'+randomUUID()));
      else await verify(config);
    } catch (failure) { error = safeFailure(failure); }
    if (action === 'activate' && !error) {
      await transaction(async (db) => {
        await lockSelection(db);
        requireRevision(await readAccount(id,db),revision);
        await execute('UPDATE booking_email_settings SET active_id=?,managed=TRUE WHERE id=1',[id],db);
        await recordActivation(account,db);
        await audit(req.adminUser!.id,'booking_email_activated',id,db);
      });
    } else await recordResult(account,error);
    if (error) throw new SettingsError(422,error);
    res.sendStatus(204);
  });
  router.delete('/:id',mutations,async (req,res) => {
    const id = uuid.parse(req.params.id);
    const {revision} = revisionInput.parse(req.body);
    await transaction(async (db) => {
      await lockSelection(db);
      requireRevision(await readAccount(id,db),revision);
      await execute('DELETE FROM smtp_accounts WHERE id=?',[id],db);
      await audit(req.adminUser!.id,'booking_email_removed',id,db);
    });
    res.sendStatus(204);
  });
  router.use((error:unknown,_req:import('express').Request,res:import('express').Response,next:import('express').NextFunction) => {
    if (error instanceof SettingsError) { res.status(error.status).json({error:error.message}); return; }
    next(error);
  });
  return router;
}

async function recordActivation(account:AccountRow,db:PoolConnection) {
  await execute("UPDATE smtp_accounts SET connection_status='connected',last_success_at=UTC_TIMESTAMP(),last_error=NULL WHERE id=?",[account.id],db);
}
