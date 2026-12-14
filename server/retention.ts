import type { Site } from '../lib/site';
import { execute, jsonFromDb, rows } from './db';
import { prunePendingMedia } from './media';
import { pruneAuthProtection } from './admin-auth';
import { pruneCustomerLocations } from './customer-location';
import { pruneSecurityTelemetry, securityLogRetentionDays } from './security-monitor';
import { pruneContactConfirmationQueue } from './contact-confirmation';

export async function pruneExpired() {
  const [state] = await rows<{ published: Site | string }>('SELECT published FROM site_state WHERE id = 1');
  if (!state) return 0;
  const days = jsonFromDb<Site>(state.published).tracking.retentionDays;
  const result = await execute('DELETE FROM site_events WHERE created_at < TIMESTAMPADD(DAY, ?, UTC_TIMESTAMP())', [-days]);
  await execute('DELETE FROM admin_sessions WHERE expires_at < UTC_TIMESTAMP()');
  await pruneSecurityTelemetry();
  await pruneAuthProtection(securityLogRetentionDays());
  await pruneCustomerLocations();
  await pruneContactConfirmationQueue();
  await prunePendingMedia();
  await execute('DELETE FROM function_rate_limits WHERE expires<UTC_TIMESTAMP(3)');
  return result.affectedRows;
}
