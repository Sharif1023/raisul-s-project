import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const totpPeriod = 30;
type Purpose = 'active' | 'pending';

export function totpKey() {
  const value = process.env.SECURITY_TOTP_KEY?.trim() ?? '';
  if (!/^[\w+/]+={0,2}$/.test(value)) return null;
  const key = Buffer.from(value, 'base64');
  if (key.length < 32 || key.length > 128 || key.toString('base64').replace(/=+$/,'') !== value.replace(/=+$/,'')) return null;
  return createHash('sha256').update('rml-admin-totp-key:v1:').update(key).digest();
}

export function encodeBase32(secret: Buffer) {
  let output = '', bits = 0, current = 0;
  for (const byte of secret) {
    current = (current << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      output += alphabet[(current >>> bits) & 31];
    }
  }
  return bits ? output + alphabet[(current << (5 - bits)) & 31] : output;
}

export function totpAtCounter(secret: Buffer, counter: number, digits = 6) {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const hash = createHmac('sha1', secret).update(message).digest();
  const offset = hash.at(-1)! & 15;
  return ((hash.readUInt32BE(offset) & 0x7fffffff) % (10 ** digits)).toString().padStart(digits, '0');
}

export function matchTotp(secret: Buffer, code: string, lastCounter: number | null, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  const counter = Math.floor(now / (totpPeriod * 1000));
  const candidate = Buffer.from(code);
  for (const value of [counter, counter - 1, counter + 1]) {
    if (value >= 0 && (lastCounter === null || value > lastCounter) &&
        timingSafeEqual(candidate, Buffer.from(totpAtCounter(secret, value)))) return value;
  }
  return null;
}

const associatedData = (userId: number, purpose: Purpose) => Buffer.from('rml-admin-totp:v1:' + userId + ':' + purpose);
export function sealTotp(secret: Buffer, key: Buffer, userId: number, purpose: Purpose) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(associatedData(userId, purpose));
  const payload = Buffer.concat([cipher.update(secret), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), payload]);
}

export function openTotp(payload: Buffer, key: Buffer, userId: number, purpose: Purpose) {
  const cipher = createDecipheriv('aes-256-gcm', key, payload.subarray(0,12));
  cipher.setAAD(associatedData(userId, purpose));
  cipher.setAuthTag(payload.subarray(12,28));
  return Buffer.concat([cipher.update(payload.subarray(28)), cipher.final()]);
}

export function newRecoveryCode() {
  return randomBytes(8).toString('hex').toUpperCase().match(/.{4}/g)!.join('-');
}
