import { pool } from './db';
import { pruneExpired } from './retention';

try {
  console.log(`Removed ${await pruneExpired()} expired analytics events.`);
} finally { await pool.end(); }
