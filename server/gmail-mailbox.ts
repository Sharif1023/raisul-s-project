import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { PoolConnection } from 'mysql2/promise';
import { z } from 'zod';
import { execute, rows } from './db';

export type GmailMailbox = {address:string;appPassword:string};
type StoredMailbox = {recipient:string;gmail_app_password:Buffer|null};

export class GmailMailboxUnavailableError extends Error {
  constructor() {
    super('The saved Gmail credential cannot be opened with GMAIL_MAILBOX_KEY.');
  }
}

export const gmailAddressSchema = z.email().max(254).refine(
  (email)=>email.endsWith('@gmail.com'), 'Use a personal @gmail.com address.'
);
export const gmailAppPasswordSchema = z.string().max(64).transform(
  (password)=>password.replace(/\s/g,'')
).pipe(z.union([z.literal(''),z.string().regex(/^[a-z0-9]{16}$/i,'Enter the 16-character Google App Password.')]));

function mailboxKey() {
  const value=process.env.GMAIL_MAILBOX_KEY?.trim() || '';
  if (!/^[A-Za-z0-9+/]{43}=$/.test(value)) return null;
  const key=Buffer.from(value,'base64');
  return key.length===32 && key.toString('base64')===value ? key : null;
}

const associatedData=(address:string)=>Buffer.from('rml-gmail-mailbox:v1:'+address);

export function gmailEncryptionConfigured() { return !!mailboxKey(); }

export function sealGmailAppPassword({address,appPassword}:GmailMailbox) {
  const key=mailboxKey();
  if (!key) throw new GmailMailboxUnavailableError();
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(associatedData(address));
  const enciphered=Buffer.concat([cipher.update(appPassword,'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),enciphered]);
}

function openGmailMailbox(record:StoredMailbox|undefined): GmailMailbox|null {
  const payload=record?.gmail_app_password;
  if (!payload) return null;
  const key=mailboxKey();
  if (!key || payload.length!==44) throw new GmailMailboxUnavailableError();
  try {
    const cipher=createDecipheriv('aes-256-gcm',key,payload.subarray(0,12));
    cipher.setAAD(associatedData(record.recipient));
    cipher.setAuthTag(payload.subarray(12,28));
    const appPassword=Buffer.concat([cipher.update(payload.subarray(28)),cipher.final()]).toString('utf8');
    return {address:record.recipient,appPassword};
  } catch {
    throw new GmailMailboxUnavailableError();
  }
}

async function readStoredMailbox(db?:PoolConnection) {
  const [record]=await rows<StoredMailbox>('SELECT recipient,gmail_app_password FROM enquiry_email_settings WHERE id=1',[],db);
  return record;
}

export async function readGmailMailbox(db?:PoolConnection) {
  return openGmailMailbox(await readStoredMailbox(db));
}

export async function gmailMailboxStatus(db?:PoolConnection) {
  const record=await readStoredMailbox(db);
  const configured=!!record?.gmail_app_password;
  let active=false;
  try { active=!!openGmailMailbox(record); }
  catch(error) { if (!(error instanceof GmailMailboxUnavailableError)) throw error; }
  return {configured,active,encryptionConfigured:gmailEncryptionConfigured(),address:configured?record.recipient:null};
}

export async function saveEnquiryMailbox(recipient:string, enabled:boolean, sealedPassword:Buffer|null, db:PoolConnection) {
  await execute("INSERT INTO enquiry_email_settings (id,recipient,enabled) VALUES (1,'',FALSE) ON DUPLICATE KEY UPDATE id=id",[],db);
  const [prior]=await rows<{recipient:string;configured:number}>(`SELECT recipient,gmail_app_password IS NOT NULL AS configured
    FROM enquiry_email_settings WHERE id=1 FOR UPDATE`,[],db);
  if (prior.configured && prior.recipient!==recipient && !sealedPassword) return false;
  await execute(`UPDATE enquiry_email_settings SET recipient=?,enabled=?,gmail_app_password=COALESCE(?,gmail_app_password)
    WHERE id=1`,[recipient,enabled,sealedPassword],db);
  return true;
}
