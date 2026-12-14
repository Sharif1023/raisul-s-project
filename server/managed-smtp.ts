import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { BlockList, isIP } from 'node:net';
import { lookup } from 'node:dns/promises';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { googleSmtpDefaults, smtpProviders, type SmtpSettings } from '../lib/booking-email';
import { retryableSmtpError } from './gmail-smtp';

export const emailAddress = z.string().trim().pipe(z.email().max(254));
const dnsName = z.string().trim().toLowerCase().max(253).regex(
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/,
  'Enter the public SMTP hostname, without a protocol or path.',
).refine((host) => !isIP(host), 'Use the SMTP hostname for TLS certificate verification.');
const username = z.string().trim().min(1).max(254).regex(/^[^\x00-\x1f\x7f]+$/);
const password = z.string().max(500).regex(/^[^\x00\r\n]*$/);
const base = z.object({ sender:emailAddress, password:password.optional() });
export const smtpAccountInput = z.discriminatedUnion('provider', [
  base.extend({ provider:z.enum(['gmail','workspace']) }),
  base.extend({
    provider:z.enum(['hosting','custom']), host:dnsName, port:z.number().int().min(1).max(65535),
    security:z.enum(['ssl','starttls']), username,
  }),
]).transform((input, ctx) => {
  if (input.provider === 'gmail' || input.provider === 'workspace') {
    const sender = input.sender.toLowerCase();
    const appPassword = input.password?.replace(/\s/g,'');
    if (input.provider === 'gmail' && !/@(?:gmail|googlemail)\.com$/.test(sender)) {
      ctx.addIssue({ code:'custom', path:['sender'], message:'Enter a personal Gmail address.' });
    }
    if (appPassword && !/^[a-z0-9]{16}$/i.test(appPassword)) {
      ctx.addIssue({ code:'custom', path:['password'], message:'Enter a 16-character Google App Password.' });
    }
    return { provider:input.provider, sender, username:sender, ...googleSmtpDefaults, password:appPassword };
  }
  return input as SmtpSettings & { password?:string };
});
const snapshotSchema = z.object({
  provider:z.enum(smtpProviders), sender:emailAddress, host:dnsName, port:z.number().int().min(1).max(65535),
  security:z.enum(['ssl','starttls']), username, password:password.min(1),
});
export type SmtpAccount = z.infer<typeof snapshotSchema>;
export type SmtpMessage = { to:string; replyTo?:string; subject:string; text:string; html?:string };
export type BookingSmtp = {
  verify(account:SmtpAccount):Promise<void>;
  send(account:SmtpAccount,message:SmtpMessage,id:string):Promise<void>;
};
export const businessName = "Raisul's Marketing Lab";

export class SmtpConfigurationError extends Error {}
export class SmtpAddressError extends Error {}

function encryptionKey() {
  const encoded = (process.env.BOOKING_SMTP_KEY || process.env.GMAIL_MAILBOX_KEY || '').trim();
  const master = Buffer.from(encoded,'base64');
  if (master.length !== 32 || master.toString('base64') !== encoded) return null;
  return Buffer.from(hkdfSync('sha256',master,'raisul-booking-smtp','aes-256-gcm:v1',32));
}
export const smtpEncryptionConfigured = () => !!encryptionKey();
export function sealSmtpSecret(value:string, scope:string) {
  const key = encryptionKey();
  if (!key) throw new SmtpConfigurationError();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(scope));
  const encrypted = Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),encrypted]);
}
export function openSmtpSecret(payload:Buffer, scope:string) {
  const key = encryptionKey();
  if (!key || payload.length < 29) throw new SmtpConfigurationError();
  try {
    const decipher = createDecipheriv('aes-256-gcm',key,payload.subarray(0,12));
    decipher.setAAD(Buffer.from(scope));
    decipher.setAuthTag(payload.subarray(12,28));
    return Buffer.concat([decipher.update(payload.subarray(28)),decipher.final()]).toString('utf8');
  } catch { throw new SmtpConfigurationError(); }
}
export function openSmtpSnapshot(payload:Buffer, scope:string) {
  try { return snapshotSchema.parse(JSON.parse(openSmtpSecret(payload,scope))); }
  catch { throw new SmtpConfigurationError(); }
}

const blocked = new BlockList();
for (const [address,bits] of [
  ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],
  ['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],
  ['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3],
] as const) blocked.addSubnet(address,bits,'ipv4');
const publicV6 = new BlockList();
publicV6.addSubnet('2000::',3,'ipv6');
for (const [address,bits] of [['2001::',23],['2001:db8::',32],['2002::',16],['3fff::',20]] as const) {
  blocked.addSubnet(address,bits,'ipv6');
}
export function publicSmtpAddress(address:string) {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address,'ipv4');
  return family === 6 && publicV6.check(address,'ipv6') && !blocked.check(address,'ipv6');
}

async function resolveSmtpHost(host:string) {
  let timer: NodeJS.Timeout | undefined;
  try {
    const addresses = await Promise.race([
      lookup(host,{all:true}),
      new Promise<never>((_,reject) => { timer = setTimeout(() => reject(Object.assign(new Error(),{code:'EDNS'})),3500); }),
    ]);
    if (!addresses.length || addresses.some(({address}) => !publicSmtpAddress(address))) throw new SmtpAddressError();
    return (addresses.find(({family}) => family === 4) ?? addresses[0]).address;
  } finally { clearTimeout(timer); }
}

export function createBookingSmtp(resolve = resolveSmtpHost, tlsCa?:string):BookingSmtp {
  async function transport(account:SmtpAccount) {
    const address = await resolve(account.host);
    // Pin the resolved address for the TCP socket and use the original hostname for certificate verification.
    return nodemailer.createTransport({
      host:address, port:account.port, secure:account.security === 'ssl', requireTLS:account.security === 'starttls',
      auth:{user:account.username,pass:account.password}, forceAuth:true, servername:account.host,
      tls:{servername:account.host,minVersion:'TLSv1.2',rejectUnauthorized:true, ...(tlsCa ? {ca:tlsCa} : {})},
      connectionTimeout:5000, greetingTimeout:5000, socketTimeout:8000, dnsTimeout:3500,
      disableFileAccess:true, disableUrlAccess:true, logger:false, debug:false,
    });
  }
  return {
    async verify(account) {
      const client = await transport(account);
      try { await client.verify(); } finally { client.close(); }
    },
    async send(account,message,id) {
      const client = await transport(account);
      try {
        await client.sendMail({
          ...message, signal:AbortSignal.timeout(22000), from:{name:businessName,address:account.sender},
          messageId:`<${id}@${account.sender.split('@').at(-1)}>`,
        });
      } finally { client.close(); }
    },
  };
}
export const bookingSmtp = createBookingSmtp();

export function describeSmtpFailure(error:unknown) {
  const {code,command,responseCode,syscall,subcode} = (error ?? {}) as {code?:string;command?:string;responseCode?:number;syscall?:string;subcode?:string};
  if (error instanceof SmtpConfigurationError) return { message:'The stored credential could not be decrypted. Check the deployment key.', retry:false };
  if (error instanceof SmtpAddressError) return { message:'The SMTP hostname must resolve only to public IP addresses.', retry:false };
  if (retryableSmtpError(error)) return { message:'The mail server temporarily rejected the request (SMTP 4xx).', retry:true };
  if (code === 'EAUTH') return { message:'SMTP sign-in failed. Check the username and password or Google App Password.', retry:false };
  if (code === 'EDNS' || code === 'EAI_AGAIN' || code === 'ENOTFOUND') {
    return { message:'The SMTP hostname could not be resolved. Check the hostname and DNS.', retry:code !== 'ENOTFOUND' };
  }
  if (code === 'ETLS' || code?.includes('CERT') || code?.startsWith('ERR_TLS')) {
    return { message:'TLS negotiation failed. Check the security mode, port and server certificate.', retry:false };
  }
  if (responseCode && responseCode >= 500) return { message:'The mail server rejected the sender, recipient or message (SMTP 5xx).', retry:false };
  if (command === 'CONN' && (syscall === 'connect' || subcode === 'CONNECT_TIMEOUT' || subcode === 'GREET_TIMEOUT')) {
    return { message:'Could not connect to the SMTP server. Check the port, security mode and hosting firewall.', retry:true };
  }
  return { message:'SMTP did not confirm acceptance. Check the provider before resending to avoid duplicates.', retry:false };
}
