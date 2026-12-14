import { z } from 'zod';
import { audit, execute, pool, rows, transaction } from './db';
import { passwordHash } from './password';

const setup = z.object({ email: z.email().max(160), password: z.string().min(14).max(128), name: z.string().min(1).max(120) });
try {
  const user = setup.parse({ email: process.env.ADMIN_EMAIL?.trim().toLowerCase(), password: process.env.ADMIN_PASSWORD, name: process.env.ADMIN_NAME || 'Site Administrator' });
  const hash = await passwordHash(user.password);
  await transaction(async (db) => {
    const state = await rows('SELECT id FROM site_state WHERE id = 1 FOR UPDATE', [], db);
    if (!state.length || (await rows('SELECT id FROM team_users LIMIT 1', [], db)).length) {
      throw new Error('Bootstrap requires a migrated site with an empty team. Existing accounts are managed in Admin.');
    }
    const result = await execute("INSERT INTO team_users (email, name, password_hash, role) VALUES (?, ?, ?, 'admin')", [user.email, user.name, hash], db);
    await audit(result.insertId, 'owner_created', String(result.insertId), db);
  });
  console.log('First administrator created.');
} catch (error) {
  console.error(error instanceof z.ZodError ? 'Set ADMIN_EMAIL and a 14–128 character ADMIN_PASSWORD.' : String(error));
  process.exitCode = 1;
} finally { await pool.end(); }
