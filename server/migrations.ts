import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { initialSite } from '../lib/site';
import { pool, tidb } from './db';

export type Migration = { version: number; name: string; sql: string };
export type MigrationOptions = { migrations?: readonly Migration[]; lockTimeoutSeconds?: number };
export interface MigrationConnection {
  query(sql: string, values?: (string | number)[]): Promise<[unknown, unknown]>;
  execute(sql: string, values?: (string | number)[]): Promise<[unknown, unknown]>;
}
type AppliedMigration = { version: number; name: string; checksum: string; applied_at: Date | null };

export const migrationChecksum = (sql: string) => createHash('sha256').update(sql.replace(/\r\n/g, '\n').trim()).digest('hex');

// Split ordinary MySQL statements without treating quoted or commented semicolons as delimiters.
// Stored programs requiring a DELIMITER directive must be implemented as a separate migration mechanism.
export function splitMigrationSql(sql: string): string[] {
  if (/^\s*DELIMITER\b/im.test(sql)) throw new Error('DELIMITER directives are not supported in SQL migrations.');
  const statements: string[] = [];
  let state: 'normal' | 'quote' | 'line' | 'block' = 'normal';
  let quote = '';
  let start = 0;
  let hasSql = false;
  for (let index = 0; index < sql.length; index++) {
    const char = sql[index];
    const next = sql[index + 1];
    if (state === 'line') {
      if (char === '\n' || char === '\r') state = 'normal';
    } else if (state === 'block') {
      if (char === '*' && next === '/') { state = 'normal'; index++; }
    } else if (state === 'quote') {
      if (char === '\\') index++;
      else if (char === quote && next === quote) index++;
      else if (char === quote) state = 'normal';
    } else if (char === "'" || char === '"' || char === '`') {
      quote = char; state = 'quote'; hasSql = true;
    } else if (char === '#' || (char === '-' && next === '-' && /\s/.test(sql[index + 2] || ''))) {
      state = 'line';
    } else if (char === '/' && next === '*') {
      if (sql[index + 2] === '!') hasSql = true;
      state = 'block'; index++;
    } else if (char === ';') {
      if (hasSql) statements.push(sql.slice(start, index).trim());
      start = index + 1; hasSql = false;
    } else if (!/\s/.test(char)) hasSql = true;
  }
  if (state === 'quote' || state === 'block') throw new Error('Unterminated quote or comment in SQL migration.');
  if (hasSql) statements.push(sql.slice(start).trim());
  return statements;
}


// TiDB validates an ALTER TABLE statement against the original table schema before
// applying its comma-separated changes. That means a new column cannot safely be
// referenced by an index (or by a later ADD COLUMN clause) in the same ALTER.
// Keep the migration SQL and its checksum unchanged, but execute each top-level
// ALTER action separately when DB_DIALECT=tidb.
function splitTopLevelAlterActions(input: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let depth = 0;
  let state: 'normal' | 'quote' | 'line' | 'block' = 'normal';
  let quote = '';

  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    const next = input[index + 1];
    if (state === 'line') {
      if (char === '\n' || char === '\r') state = 'normal';
      continue;
    }
    if (state === 'block') {
      if (char === '*' && next === '/') { state = 'normal'; index++; }
      continue;
    }
    if (state === 'quote') {
      if (char === '\\') index++;
      else if (char === quote && next === quote) index++;
      else if (char === quote) state = 'normal';
      continue;
    }
    if (char === "'" || char === '"' || char === '`') { quote = char; state = 'quote'; continue; }
    if (char === '#' || (char === '-' && next === '-' && /\s/.test(input[index + 2] || ''))) { state = 'line'; continue; }
    if (char === '/' && next === '*') { state = 'block'; index++; continue; }
    if (char === '(') { depth++; continue; }
    if (char === ')') { depth--; continue; }
    if (char === ',' && depth === 0) {
      parts.push(input.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(input.slice(start).trim());
  return parts.filter(Boolean);
}

export function splitTiDbAlterTable(statement: string): string[] {
  const match = /^(\s*ALTER\s+TABLE\s+)(`[^`]+`|[A-Za-z0-9_$]+)(\s+)([\s\S]+)$/i.exec(statement);
  if (!match) return [statement];
  const [, prefix, table, spacing, body] = match;
  const actions = splitTopLevelAlterActions(body);
  if (actions.length <= 1) return [statement];
  return actions.map((action) => `${prefix}${table}${spacing}${action}`);
}

export async function loadMigrations(): Promise<Migration[]> {
  const directory = new URL('./migrations/', import.meta.url);
  const files = (await readdir(directory)).filter((file) => /\.sql$/i.test(file));
  const migrations: Migration[] = [{ version: 1, name: 'initial_schema', sql: await readFile(new URL('./schema.sql', import.meta.url), 'utf8') }];
  for (const file of files.sort()) {
    const match = /^(\d+)_([a-z0-9][a-z0-9_-]*)\.sql$/.exec(file);
    if (!match) throw new Error(`Invalid migration filename: ${file}. Use 002_description.sql.`);
    migrations.push({ version: Number(match[1]), name: match[2], sql: await readFile(new URL(file, directory), 'utf8') });
  }
  return migrations;
}

export async function applyMigrations(connection: MigrationConnection, migrations: readonly Migration[], lockTimeoutSeconds = 30): Promise<number[]> {
  if (!Number.isInteger(lockTimeoutSeconds) || lockTimeoutSeconds < 0 || lockTimeoutSeconds > 300) throw new Error('Invalid migration lock timeout.');
  const ordered = [...migrations].sort((a, b) => a.version - b.version);
  const prepared = ordered.map((migration, index) => {
    if (!Number.isSafeInteger(migration.version) || migration.version < 1 || migration.version > 4294967295 ||
        (index > 0 && ordered[index - 1].version === migration.version) || !/^[a-z0-9][a-z0-9_-]{0,159}$/.test(migration.name)) {
      throw new Error('Migrations need unique positive versions and names of up to 160 lowercase letters, numbers, hyphens or underscores.');
    }
    const rawStatements = splitMigrationSql(migration.sql);
    if (!rawStatements.length) throw new Error(`Migration ${migration.version} is empty.`);
    const statements = tidb ? rawStatements.flatMap(splitTiDbAlterTable) : rawStatements;
    return { ...migration, checksum: migrationChecksum(migration.sql), statements };
  });
  const [databaseRows] = await connection.query('SELECT DATABASE() AS name');
  const database = (databaseRows as { name: string | null }[])[0]?.name;
  if (!database) throw new Error('Select a database before running migrations.');
  const lock = 'rml:migrate:' + createHash('sha256').update(database).digest('hex').slice(0, 48);
  const [lockRows] = await connection.execute('SELECT GET_LOCK(?, ?) AS acquired', [lock, lockTimeoutSeconds]);
  if (Number((lockRows as { acquired: number | null }[])[0]?.acquired) !== 1) throw new Error('Another migration is running; could not acquire the database migration lock.');
  let failure: unknown;
  try {
    await connection.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version INT UNSIGNED PRIMARY KEY,
      name VARCHAR(160) NOT NULL,
      checksum CHAR(64) CHARACTER SET ascii NOT NULL,
      started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      applied_at DATETIME NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    const [records] = await connection.query('SELECT version,name,checksum,applied_at FROM schema_migrations ORDER BY version');
    const applied = records as AppliedMigration[];
    for (const record of applied) {
      const definition = prepared.find((migration) => migration.version === record.version);
      if (!definition || definition.name !== record.name || definition.checksum !== record.checksum) {
        throw new Error(`Migration ${record.version} differs from the database history. Restore the original migration and use a new version for changes.`);
      }
      if (!record.applied_at) throw new Error(`Migration ${record.version} was interrupted or failed. Review its database changes and schema_migrations record before retrying; MySQL DDL may already have committed.`);
    }
    const highestApplied = applied.at(-1)?.version ?? 0;
    const pending = prepared.filter((migration) => !applied.some((record) => record.version === migration.version));
    if (pending.some((migration) => migration.version < highestApplied)) throw new Error('A new migration must have a version greater than every applied migration.');
    const completed: number[] = [];
    for (const migration of pending) {
      await connection.execute('INSERT INTO schema_migrations (version,name,checksum) VALUES (?,?,?)', [migration.version, migration.name, migration.checksum]);
      let currentStatement = '';
      try {
        for (const statement of migration.statements) {
          currentStatement = statement;
          await connection.query(statement);
        }
        await connection.execute('UPDATE schema_migrations SET applied_at=UTC_TIMESTAMP() WHERE version=?', [migration.version]);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(
          `Migration ${migration.version} failed while executing: ${currentStatement}\nDatabase error: ${reason}\nReview its database changes before retrying; its unfinished schema_migrations record is preserved.`,
          { cause: error },
        );
      }
      completed.push(migration.version);
    }
    const seed = JSON.stringify(initialSite);
    await connection.execute('INSERT INTO site_state (id,draft,published) VALUES (1,?,?) ON DUPLICATE KEY UPDATE id=id', [seed, seed]);
    return completed;
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    try { await connection.execute('SELECT RELEASE_LOCK(?)', [lock]); }
    catch (error) { if (!failure) throw error; }
  }
}

export async function migrateDatabase(options: MigrationOptions = {}): Promise<number[]> {
  const migrations = options.migrations ?? await loadMigrations();
  const connection = await pool.getConnection();
  try { return await applyMigrations(connection, migrations, options.lockTimeoutSeconds); }
  finally { connection.release(); }
}
