import { pool } from './db';
import { migrateDatabase } from './migrations';

try {
  const applied = await migrateDatabase();
  console.log(`Database schema and site are ready. ${applied.length ? `Applied migration versions: ${applied.join(', ')}.` : 'No pending migrations.'}`);
} finally { await pool.end(); }
