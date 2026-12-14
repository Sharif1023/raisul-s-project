import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { ResendMessage } from '../../server/resend';
import { seedTestAdmin, testAccount, testDatabase } from './database';

test('visitor email confirmation handles duplicates, retries, expiry and resend limits', { timeout: 60000 }, async (t) => {
  const origin = process.env.SITE_ORIGIN = 'http://localhost:3000';
  const webhookKey = randomBytes(32);
  const apiKey = 're_' + randomUUID();
  const from = 'notifications@example.test';
  Object.assign(process.env, {
    RESEND_API_KEY: apiKey, RESEND_FROM: from, RESEND_WEBHOOK_SECRET: 'whsec_' + webhookKey.toString('base64'),
    CONTACT_CONFIRMATION_SECRET: randomBytes(32).toString('hex'),
  });
  const database = await testDatabase();
  let server: import('node:http').Server | undefined;
  const stops: Array<() => Promise<void>> = [];
  t.after(async () => {
    try {
      await Promise.all(stops.map((stop) => stop()));
      if (server) await new Promise<void>((resolve, reject) => server!.close((error) => error ? reject(error) : resolve()));
    } finally { await database.dispose(); }
  });
  const { migrateDatabase } = await import('../../server/migrations');
  const { execute, rows } = await import('../../server/db');
  await migrateDatabase();
  await seedTestAdmin();
  const { createApp } = await import('../../server/app');
  const { startContactConfirmationDelivery } = await import('../../server/contact-confirmation');
  const { startEnquiryEmailDelivery } = await import('../../server/enquiry-email');
  server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  let cookie = '';
  const call = (path: string, method = 'GET', body?: unknown, requestOrigin = origin) => fetch(base + path, {
    method, headers: { origin: requestOrigin, cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const login = await call('/api/admin/login', 'POST', testAccount);
  assert.equal(login.status, 200);
  cookie = login.headers.get('set-cookie')!.split(';')[0];
  const adminRecipient = 'admin-inbox@example.test';
  const settings = await call('/api/admin/enquiry-email', 'PUT', { enabled: true, recipient: adminRecipient });
  assert.equal(settings.status, 200);
  assert.equal((await settings.json()).visitorConfirmationConfigured, true);

  const lead = (email: string) => ({ id: randomUUID(), name: 'Example Visitor', email, service: 'Google Ads', goal: 'Booking question' });
  const contact = {
    ...lead('contact-visitor@example.test'), phone: '+12025550128', channels: ['Google Ads'], visitorTimeZone: 'Asia/Dhaka',
    answers: { 'business-goal': ['Leads'], 'monthly-budget': '$1K–$5K', 'decision-maker': 'Yes' },
  };
  const postContact = (body: typeof contact) => call('/api/consultations', 'POST', body);
  const submissions = await Promise.all([postContact(contact), postContact(contact)]);
  for (const response of submissions) assert.equal(response.status, 202, await response.clone().text());
  const [first, duplicate] = await Promise.all(submissions.map((response) => response.json()));
  assert.equal(first.confirmation.status, 'queued');
  assert.deepEqual(duplicate.confirmation, first.confirmation);
  assert.equal((await (await postContact({ ...contact, email: 'different@example.test' })).json()).confirmation, undefined);
  const rateLimited = await postContact({ ...contact, id: randomUUID() });
  assert.equal(rateLimited.status, 202);
  assert.equal((await rateLimited.json()).confirmation.status, 'rate-limited');
  const home = lead('home-visitor@example.test');
  const homeSubmission = await call('/api/enquiries', 'POST', home);
  assert.equal(homeSubmission.status, 202);
  const homeReference: string = (await homeSubmission.json()).confirmation.reference;
  const trap = await call('/api/enquiries', 'POST', { ...lead('bot@example.test'), honey: 'filled' });
  assert.equal(trap.status, 202);
  assert.equal((await trap.json()).confirmation, undefined);

  type Message = { id: string; payload: string; message: ResendMessage };
  const sent = new Map<string, Message>();
  const visits = new Map<string, number>();
  const transport: typeof fetch = async (url, init) => {
    assert.equal(url, 'https://api.resend.com/emails');
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('authorization'), `Bearer ${apiKey}`);
    const key = headers.get('idempotency-key')!;
    const payload = String(init?.body);
    const message = JSON.parse(payload) as ResendMessage;
    visits.set(key, (visits.get(key) || 0) + 1);
    const stored = sent.get(key);
    if (stored) assert.equal(stored.payload, payload);
    const id = stored?.id || randomUUID();
    sent.set(key, { id, message, payload });
    if (key.startsWith('contact-confirmation/') && message.to[0] === contact.email && !stored) {
      return Response.json({ name: 'rate_limit_exceeded' }, { status: 429 });
    }
    return Response.json({ id });
  };
  stops.push(startContactConfirmationDelivery(transport), startEnquiryEmailDelivery(transport));
  async function waitFor(condition: () => Promise<boolean> | boolean) {
    for (let attempt = 0; attempt < 180; attempt++) {
      if (await condition()) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.fail('Timed out waiting for the email queue');
  }
  const confirmationFor = (email: string) => [...sent.values()]
    .filter(({ message }) => message.tags.some(({ name }) => name === 'confirmation_id') && message.to[0] === email);
  await waitFor(async () => {
    const [job] = await rows<{ ready: number }>('SELECT next_attempt>TIMESTAMPADD(SECOND,90,UTC_TIMESTAMP()) AS ready FROM enquiry_email_confirmations WHERE enquiry_id=?', [contact.id]);
    return confirmationFor(contact.email).length === 1 && job.ready === 1;
  });
  await execute('UPDATE enquiry_email_confirmations SET next_attempt=UTC_TIMESTAMP() WHERE enquiry_id=?', [contact.id]);
  await waitFor(async () => (await rows('SELECT enquiry_id FROM enquiry_email_confirmations WHERE provider_email_id IS NOT NULL')).length === 2);
  await waitFor(() => sent.has('website-enquiry/' + contact.id) && sent.has('website-enquiry/' + home.id));
  assert.deepEqual(sent.get('website-enquiry/' + contact.id)?.message.to, [adminRecipient]);
  assert.deepEqual(sent.get('website-enquiry/' + home.id)?.message.to, [adminRecipient]);
  const contactMessage = confirmationFor(contact.email)[0];
  assert.equal(confirmationFor(contact.email).length, 1);
  assert.equal(visits.get('contact-confirmation/' + contactMessage.message.tags[0].value), 2);
  assert.deepEqual(contactMessage.message.to, [contact.email]);
  assert.equal(contactMessage.message.from, from);
  assert.match(contactMessage.message.html!, /<img[^>]+(?:assets\/images\/logo\.png).*?>/);
  assert.match(contactMessage.message.html!, /Confirm my email/);

  function proof(result: Message) {
    const url = new URL(result.message.text.split('\n').find((line) => line.startsWith(origin))!);
    assert.equal(url.pathname, '/contact/confirm-email');
    assert.equal(url.search, '');
    const fragment = new URLSearchParams(url.hash.slice(1));
    return { reference: fragment.get('request'), token: fragment.get('token') };
  }
  const verify = (body: ReturnType<typeof proof>, requestOrigin = origin) => call('/api/contact-confirmation/verify', 'POST', body, requestOrigin);
  const resend = (reference: string) => call('/api/contact-confirmation/resend', 'POST', { reference });
  const contactProof = proof(contactMessage);
  assert.equal(contactProof.reference, first.confirmation.reference);
  const [saved] = await rows<{ token_hash: Buffer }>('SELECT token_hash FROM enquiry_email_confirmations WHERE enquiry_id=?', [contact.id]);
  assert.deepEqual(saved.token_hash, createHash('sha256').update(contactProof.token!).digest());
  assert.equal((await verify(contactProof, 'http://other.example.test')).status, 403);
  assert.equal((await verify({ ...contactProof, token: '0'.repeat(64) })).status, 400);
  const confirmations = await Promise.all([verify(contactProof), verify(contactProof)]);
  assert.deepEqual(confirmations.map(({ status }) => status), [200, 200]);
  const confirmed = await Promise.all(confirmations.map((response) => response.json()));
  assert.deepEqual(confirmed.map(({ status }) => status).sort(), ['already-verified', 'verified']);
  assert.equal((await (await resend(first.confirmation.reference)).json()).status, 'verified');
  const inbox = (await (await call('/api/admin/enquiries')).json()).items;
  const verified = inbox.find(({ id }: { id: string }) => id === contact.id);
  assert.equal(verified.emailConfirmation, 'verified');
  assert.ok(verified.emailVerifiedAt);
  assert.equal(verified.reference, undefined);
  assert.equal(verified.token_hash, undefined);

  const oldHomeProof = proof(confirmationFor(home.email)[0]);
  await execute('UPDATE enquiry_email_confirmations SET expires_at=TIMESTAMPADD(SECOND,-1,UTC_TIMESTAMP()) WHERE enquiry_id=?', [home.id]);
  const expired = await verify(oldHomeProof);
  assert.equal(expired.status, 410);
  assert.equal((await expired.json()).status, 'expired');
  assert.equal((await resend(homeReference)).status, 429);
  const homeHash = createHash('sha256').update(home.email).digest();
  await execute('UPDATE enquiry_confirmation_limits SET last_requested_at=TIMESTAMPADD(MINUTE,-3,UTC_TIMESTAMP()) WHERE recipient_hash=?', [homeHash]);
  const resent = await Promise.all([resend(homeReference), resend(homeReference)]);
  assert.deepEqual(resent.map(({ status }) => status), [202, 202]);
  await waitFor(() => confirmationFor(home.email).length === 2);
  const homeMessage = confirmationFor(home.email)[1];
  const latest = proof(homeMessage);
  assert.equal(latest.reference, oldHomeProof.reference);
  assert.notEqual(latest.token, oldHomeProof.token);
  assert.equal((await verify(oldHomeProof)).status, 400);
  await execute('UPDATE enquiry_confirmation_limits SET request_count=4,last_requested_at=TIMESTAMPADD(MINUTE,-3,UTC_TIMESTAMP()) WHERE recipient_hash=?', [homeHash]);
  await waitFor(async () => (await rows('SELECT provider_email_id FROM enquiry_email_confirmations WHERE reference_id=? AND provider_email_id IS NOT NULL', [homeReference])).length === 1);
  assert.equal((await resend(homeReference)).status, 429);

  const eventId = randomUUID();
  const timestamp = String(Math.floor(Date.now() / 1000));
  const event = JSON.stringify({ type: 'email.bounced', created_at: new Date().toISOString(),
    data: { email_id: homeMessage.id, to: [home.email], tags: { confirmation_id: homeMessage.message.tags[0].value } } });
  const signature = createHmac('sha256', webhookKey).update(`${eventId}.${timestamp}.${event}`).digest('base64');
  const webhook = await fetch(base + '/api/webhooks/resend', { method: 'POST', body: event,
    headers: { 'Content-Type': 'application/json', 'svix-id': eventId, 'svix-timestamp': timestamp, 'svix-signature': 'v1,' + signature } });
  assert.equal(webhook.status, 200);
  const failed = (await (await call('/api/admin/enquiries')).json()).items.find(({ id }: { id: string }) => id === home.id);
  assert.equal(failed.emailConfirmation, 'failed');
  assert.equal((await verify(latest)).status, 200);
});
