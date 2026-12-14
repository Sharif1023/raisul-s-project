import { randomBytes } from 'node:crypto';
import mysql from 'mysql2/promise';

// Every run owns a newly created schema; neither setup nor cleanup uses DB_NAME.
export async function testDatabase() {
  const name = `rml_test_${process.pid}_${randomBytes(5).toString('hex')}`;
  const originalName = process.env.DB_NAME;
  const admin = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'raisul', password: process.env.DB_PASSWORD,
    ...(process.env.DB_SSL_CA ? { ssl: { ca: process.env.DB_SSL_CA, rejectUnauthorized: true } } : {}),
  });
  let created = false;
  let testPool: import('mysql2/promise').Pool | undefined;
  try {
    await admin.query(`CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4`);
    created = true;
    process.env.DB_NAME = name;
    const { pool } = await import('../../server/db');
    testPool = pool;
    const [selected] = await pool.query<mysql.RowDataPacket[]>('SELECT DATABASE() AS name');
    if (selected[0]?.name !== name) throw new Error('Refusing tests against a previously initialized database pool.');
    return {
      name, pool,
      async dispose() {
        await pool.end();
        if (!/^rml_test_\d+_[0-9a-f]{10}$/.test(name) || name === originalName) throw new Error('Refusing unsafe test database cleanup.');
        try { await admin.query(`DROP DATABASE \`${name}\``); }
        finally { await admin.end(); }
      },
    };
  } catch (error) {
    await testPool?.end();
    if (created) await admin.query(`DROP DATABASE \`${name}\``);
    await admin.end();
    throw error;
  }
}

export const testAccount = { email: 'admin@example.test', password: 'Local regression password 1234' };

export async function seedTestAdmin() {
  const { execute } = await import('../../server/db');
  const { passwordHash } = await import('../../server/password');
  await execute('INSERT INTO team_users (name,email,role,password_hash) VALUES (?,?,?,?)',
    ['Regression Admin', testAccount.email, 'admin', await passwordHash(testAccount.password)]);
}
