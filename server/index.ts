import { createApp } from './app';
import { pool } from './db';
import { pruneExpired } from './retention';
import { startBookingEmailDelivery } from './booking-email-delivery';
import { startEnquiryEmailDelivery } from './enquiry-email';
import { startContactConfirmationDelivery } from './contact-confirmation';
import { startSecurityOperations } from './security-operations';

const port = Number(process.env.API_PORT || 4000);
let stopSecurityOperations=async()=>{};
const server = createApp().listen(port, process.env.API_HOST || '127.0.0.1', () => {
  console.log(`Express API listening on port ${port}`);
  const address=server.address();
  if(address&&typeof address==='object')stopSecurityOperations=startSecurityOperations(address.port);
});
server.requestTimeout = 35_000;
server.headersTimeout = 20_000;
const cleanup = () => { void pruneExpired().catch((error) => console.error('Retention cleanup:', error?.code || error?.name)); };
cleanup();
const retentionTimer = setInterval(cleanup, 24 * 60 * 60 * 1000);
retentionTimer.unref();
const stopBookingDelivery=startBookingEmailDelivery();
const stopEmailDelivery=startEnquiryEmailDelivery();
const stopConfirmationDelivery=startContactConfirmationDelivery();
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    clearInterval(retentionTimer);
    const workersStopped=Promise.all([stopBookingDelivery(),stopEmailDelivery(),stopConfirmationDelivery(),stopSecurityOperations()]);
    server.close(() => { void workersStopped.finally(()=>pool.end()); });
  });
}
