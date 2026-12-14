import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import express from 'express';
import { testDatabase, seedTestAdmin, testAccount } from './database';

// Run after npm run build. All editing/publishing in this preview is disposable.
process.env.PORT = process.env.TEST_PORT || '3100';
process.env.API_PORT = process.env.TEST_API_PORT || '4100';
process.env.SITE_ORIGIN = `http://localhost:${process.env.PORT}`;
process.env.TRUSTED_CLIENT_IP_HEADER = 'x-real-ip';
delete process.env.INTERNAL_API_URL;
for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM', 'SECURITY_ALERT_EMAIL', 'RESEND_API_KEY','RESEND_FROM','RESEND_WEBHOOK_SECRET',
  'SECURITY_GEO_CITY_DB','SECURITY_GEO_NETWORK_DB','SECURITY_BACKUP_DIR']) delete process.env[key];
process.env.SECURITY_TOTP_KEY=randomBytes(32).toString('base64');
const database = await testDatabase();
let frontend: ReturnType<typeof spawn> | undefined;
let frontendClosed: Promise<void> | undefined;
let frontendFailure: Error | undefined;
let api: ReturnType<ReturnType<typeof express>['listen']> | undefined;
let stopped = false;
let stopSecurityChecks: (()=>Promise<void>)|undefined;
let stopping: Promise<void> | undefined;
function stop(): Promise<void> {
  if (stopping) return stopping;
  stopped = true;
  stopping = (async () => {
    if (frontend) {
      const child = frontend;
      const force = setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      }, 5000);
      try {
        if (child.pid && child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
        await frontendClosed;
      } finally { clearTimeout(force); }
    }
    if (api?.listening) await new Promise<void>((resolve, reject) => api!.close((error) => error ? reject(error) : resolve()));
    await stopSecurityChecks?.();
    await database.dispose();
    console.log('Disposable browser test database removed.');
  })();
  return stopping;
}
function requestStop() {
  void stop().catch((error) => { console.error(error); process.exitCode = 1; });
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, requestStop);

async function waitForFrontend() {
  const deadline = Date.now() + 30000;
  while (!stopped && Date.now() < deadline) {
    const response = await fetch(`http://127.0.0.1:${process.env.PORT}/api/health`, {
      cache: 'no-store', signal: AbortSignal.timeout(1000),
    }).catch(() => null);
    if (response) {
      const ready = response.ok && response.headers.get('x-rml-test-fixture') === database.name;
      await response.arrayBuffer();
      if (ready && !stopped) return;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw frontendFailure || new Error(stopped ? 'Browser fixture stopped before readiness.' : 'Browser fixture did not become ready within 30 seconds.');
}
try {
  const { migrateDatabase } = await import('../../server/migrations');
  await migrateDatabase();
  await seedTestAdmin();
  const { execute } = await import('../../server/db');
  const { passwordHash } = await import('../../server/password');
  await execute('INSERT INTO team_users (name,email,role,password_hash) VALUES (?,?,?,?)',
    ['Regression Editor', 'editor@example.test', 'editor', await passwordHash(testAccount.password)]);
  const { createApp } = await import('../../server/app');
  const wrapper = express();
  wrapper.use((_request, response, next) => {
    response.set('X-Rml-Test-Fixture', database.name);
    next();
  });
  wrapper.post('/__test/shutdown', (request, response) => {
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress || '')) {
      response.sendStatus(403);
      return;
    }
    response.once('finish', () => setImmediate(requestStop));
    response.status(202).json({ stopping: true });
  });
  wrapper.use((request, response, next) => {
    const slowSave = request.method === 'PUT' && request.path === '/api/admin/enquiry-email/preferences'
      || request.method === 'PATCH' && /^\/api\/admin\/(entry|team\/\d+)$/.test(request.path);
    const slowRead = request.method === 'GET' && request.path === '/api/admin/enquiry-email';
    if (!slowSave && !slowRead) { next();return; }
    const cancel=()=>clearTimeout(timer);
    const timer=setTimeout(()=>{
      response.off('close',cancel);
      if (!response.destroyed) next();
    },slowSave?5000:2000);
    response.once('close',cancel);
  });
  wrapper.use(createApp());
  api = wrapper.listen(Number(process.env.API_PORT), '127.0.0.1');
  await once(api, 'listening');
  const { startSecurityOperations } = await import('../../server/security-operations');
  stopSecurityChecks=startSecurityOperations(Number(process.env.API_PORT));
  frontend = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1'], { stdio: 'inherit', env: process.env });
  frontendClosed = new Promise((resolve) => frontend!.once('close', () => resolve()));
  frontend.once('error', (error) => {
    frontendFailure = error;
    console.error(error.message);
    process.exitCode = 1;
    requestStop();
  });
  frontend.once('exit', (code, signal) => {
    if (!stopped) {
      frontendFailure = new Error(`Browser frontend exited unexpectedly (${signal || code}).`);
      console.error(frontendFailure.message);
      process.exitCode = code && code > 0 ? code : 1;
      requestStop();
    }
  });
  await waitForFrontend();
  console.log(`Disposable browser fixture: ${database.name}`);
  console.log(`Browser test URL: ${process.env.SITE_ORIGIN}`);
  console.log(`Test sign-in: ${testAccount.email} / ${testAccount.password}`);
  console.log('Settings saves take five seconds; email refresh takes two seconds for race regression checks.');
} catch (error) {
  const intentional = stopped && !frontendFailure;
  await stop();
  if (!intentional) throw error;
}
