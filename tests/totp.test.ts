import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { encodeBase32, matchTotp, openTotp, sealTotp, totpAtCounter } from '../server/totp';

test('TOTP matches RFC 6238 SHA-1 vectors and rejects used counters',()=>{
  const key=Buffer.from('12345678901234567890');
  for(const [time,code] of [[59,'94287082'],[1111111109,'07081804'],[1111111111,'14050471'],
    [1234567890,'89005924'],[2000000000,'69279037'],[20000000000,'65353130']] as const) {
    assert.equal(totpAtCounter(key,Math.floor(time/30),8),code);
  }
  const time=1700000000000;
  const counter=Math.floor(time/30000);
  const code=totpAtCounter(key,counter);
  assert.equal(matchTotp(key,code,null,time),counter);
  assert.equal(matchTotp(key,code,counter,time),null);
  assert.equal(matchTotp(key,code,null,time+60000),null);
  assert.equal(encodeBase32(Buffer.from('foobar')),'MZXW6YTBOI');
});

test('AES-GCM TOTP ciphertext is bound to account and enrollment status',()=>{
  const key=randomBytes(32),seed=randomBytes(20);
  const payload=sealTotp(seed,key,1,'active');
  assert.equal(payload.length,48);
  assert.notDeepEqual(payload,sealTotp(seed,key,1,'active'));
  assert.deepEqual(openTotp(payload,key,1,'active'),seed);
  assert.throws(()=>openTotp(payload,key,2,'active'));
  assert.throws(()=>openTotp(payload,key,1,'pending'));
  payload[30]^=1;
  assert.throws(()=>openTotp(payload,key,1,'active'));
});
