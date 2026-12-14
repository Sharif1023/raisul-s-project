import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMigrations, loadMigrations, migrationChecksum, splitMigrationSql, splitTiDbAlterTable, type Migration, type MigrationConnection } from '../server/migrations';

type Record = { version: number; name: string; checksum: string; applied_at: Date | null };
class MemoryConnection implements MigrationConnection {
  history: Record[] = [];
  statements: string[] = [];
  releases = 0;
  acquired = 1;
  failOn = '';
  site: string | undefined;
  async query(sql: string): Promise<[unknown, unknown]> {
    if (sql === 'SELECT DATABASE() AS name') return [[{ name: 'isolated_test' }], []];
    if (sql.startsWith('SELECT version,')) return [[...this.history].sort((a, b) => a.version - b.version), []];
    if (!sql.startsWith('CREATE TABLE IF NOT EXISTS schema_migrations')) {
      this.statements.push(sql);
      if (sql === this.failOn) throw new Error('Simulated SQL failure');
    }
    return [{}, []];
  }
  async execute(sql: string, values: unknown[] = []): Promise<[unknown, unknown]> {
    if (sql.startsWith('SELECT GET_LOCK')) return [[{ acquired: this.acquired }], []];
    if (sql.startsWith('SELECT RELEASE_LOCK')) this.releases++;
    else if (sql.startsWith('INSERT INTO schema_migrations')) this.history.push({ version: Number(values[0]), name: String(values[1]), checksum: String(values[2]), applied_at: null });
    else if (sql.startsWith('UPDATE schema_migrations')) this.history.find((record) => record.version === values[0])!.applied_at = new Date();
    else if (sql.startsWith('INSERT INTO site_state')) this.site ??= String(values[0]);
    return [{}, []];
  }
}
const baseline: Migration = { version: 1, name: 'baseline', sql: 'CREATE TABLE IF NOT EXISTS example (id INT);' };
const upgrade: Migration = { version: 2, name: 'add_label', sql: 'ALTER TABLE example ADD COLUMN label VARCHAR(80);' };

test('migration SQL preserves quoted semicolons and ignores comment delimiters', () => {
  const statements = splitMigrationSql("-- comment;\nINSERT INTO example VALUES ('a;b', 'it''s;fine', `a;b`); /* still; one */\nSELECT \"x;y\"; # trailing; comment");
  assert.equal(statements.length, 2);
  assert.ok(statements[0].includes("'it''s;fine'"));
  assert.ok(statements[1].endsWith('SELECT "x;y"'));
  assert.deepEqual(splitMigrationSql('-- only a comment;\n/* another; comment */'), []);
  for (const sql of ["SELECT 'unfinished", 'SELECT 1; /* unfinished', 'DELIMITER $$\nSELECT 1$$']) assert.throws(() => splitMigrationSql(sql));
});


test('TiDB ALTER statements execute top-level schema changes separately', () => {
  assert.deepEqual(splitTiDbAlterTable(
    "ALTER TABLE site_events MODIFY context VARCHAR(120) NOT NULL, ADD COLUMN view_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL, ADD UNIQUE KEY site_events_view_id (view_id)"
  ), [
    'ALTER TABLE site_events MODIFY context VARCHAR(120) NOT NULL',
    'ALTER TABLE site_events ADD COLUMN view_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL',
    'ALTER TABLE site_events ADD UNIQUE KEY site_events_view_id (view_id)',
  ]);
  assert.deepEqual(splitTiDbAlterTable(
    "ALTER TABLE enquiry_email_jobs ADD COLUMN provider ENUM('resend','smtp') NULL, ADD COLUMN request_payload MEDIUMTEXT NULL, ADD KEY pending (delivered_at,failed_at,next_attempt)"
  ), [
    "ALTER TABLE enquiry_email_jobs ADD COLUMN provider ENUM('resend','smtp') NULL",
    'ALTER TABLE enquiry_email_jobs ADD COLUMN request_payload MEDIUMTEXT NULL',
    'ALTER TABLE enquiry_email_jobs ADD KEY pending (delivered_at,failed_at,next_attempt)',
  ]);
  assert.deepEqual(splitTiDbAlterTable('ALTER TABLE media_files ADD COLUMN mime_type VARCHAR(32) NOT NULL'), [
    'ALTER TABLE media_files ADD COLUMN mime_type VARCHAR(32) NOT NULL',
  ]);
});

test('all shipped migrations can be expanded into TiDB-safe ALTER actions without changing their source SQL', async () => {
  const migrations = await loadMigrations();
  const byVersion = new Map(migrations.map((migration) => [migration.version, migration]));
  const migration2 = byVersion.get(2)!;
  const migration3 = byVersion.get(3)!;
  const migration10 = byVersion.get(10)!;
  const migration12 = byVersion.get(12)!;
  const migration13 = byVersion.get(13)!;
  const migration14 = byVersion.get(14)!;
  const migration15 = byVersion.get(15)!;

  assert.equal(splitMigrationSql(migration2.sql).flatMap(splitTiDbAlterTable).length, 2);

  const statements3 = splitMigrationSql(migration3.sql).flatMap(splitTiDbAlterTable);
  assert.equal(statements3.length, 3);
  assert.match(statements3[2], /ADD UNIQUE KEY site_events_view_id \(view_id\)$/);

  const statements10 = splitMigrationSql(migration10.sql).flatMap(splitTiDbAlterTable);
  assert.ok(statements10.some((sql) => /ADD COLUMN provider_email_id/.test(sql)));
  assert.ok(statements10.some((sql) => /ADD UNIQUE KEY enquiry_email_provider_id \(provider_email_id\)/.test(sql)));
  assert.ok(statements10.findIndex((sql) => /ADD COLUMN provider_email_id/.test(sql)) < statements10.findIndex((sql) => /ADD UNIQUE KEY enquiry_email_provider_id/.test(sql)));

  assert.equal(splitMigrationSql(migration12.sql).flatMap(splitTiDbAlterTable).filter((sql) => /ALTER\s+TABLE/i.test(sql)).length, 4);

  for (const migration of [migration13, migration14]) {
    const expanded = splitMigrationSql(migration.sql).flatMap(splitTiDbAlterTable);
    assert.ok(expanded.length > splitMigrationSql(migration.sql).length);
    for (const sql of expanded.filter((statement)=>/^ALTER/i.test(statement))) assert.equal((sql.match(/\bALTER\s+TABLE\b/gi) ?? []).length, 1);
  }
  assert.equal(splitMigrationSql(migration15.sql).flatMap(splitTiDbAlterTable).length,3);
  assert.equal(migrationChecksum(migration3.sql), migrationChecksum((await loadMigrations()).find((migration) => migration.version === 3)!.sql));
});

test('the baseline and future migration files load with stable cross-platform checksums', async () => {
  const migrations = await loadMigrations();
  assert.equal(migrations[0].version, 1);
  assert.ok(splitMigrationSql(migrations[0].sql).length >= 14);
  assert.equal(migrationChecksum('SELECT 1;\r\n'), migrationChecksum('SELECT 1;\n'));
  assert.notEqual(migrationChecksum('SELECT 1;'), migrationChecksum('SELECT 2;'));
});

test('migrations apply in version order once and preserve existing site content', async () => {
  const connection = new MemoryConnection();
  connection.site = '{"custom":"existing content"}';
  assert.deepEqual(await applyMigrations(connection, [upgrade, baseline]), [1, 2]);
  assert.deepEqual(connection.statements, [baseline.sql.slice(0, -1), upgrade.sql.slice(0, -1)]);
  assert.ok(connection.history.every((record) => record.applied_at));
  assert.equal(connection.site, '{"custom":"existing content"}');
  assert.deepEqual(await applyMigrations(connection, [baseline, upgrade]), []);
  assert.equal(connection.statements.length, 2);
  assert.equal(connection.releases, 2);
});

test('editing applied SQL or omitting deployed history stops before changing schema', async () => {
  const connection = new MemoryConnection();
  await applyMigrations(connection, [baseline]);
  await assert.rejects(applyMigrations(connection, [{ ...baseline, sql: 'DROP TABLE example;' }]), /differs from the database history/);
  await assert.rejects(applyMigrations(connection, [upgrade]), /differs from the database history/);
  assert.equal(connection.statements.length, 1);
  assert.equal(connection.releases, 3);
});

test('new migrations cannot be inserted before applied history', async () => {
  const connection = new MemoryConnection();
  await applyMigrations(connection, [baseline, { ...upgrade, version: 3 }]);
  await assert.rejects(applyMigrations(connection, [baseline, upgrade, { ...upgrade, version: 3 }]), /greater than every applied migration/);
  assert.equal(connection.statements.length, 2);
});

test('a failed DDL migration leaves an unfinished record and blocks unsafe automatic retries', async () => {
  const connection = new MemoryConnection();
  connection.failOn = upgrade.sql.slice(0, -1);
  await assert.rejects(applyMigrations(connection, [baseline, upgrade, { version: 3, name: 'later', sql: 'SELECT 3;' }]), /Migration 2 failed/);
  assert.equal(connection.history.length, 2);
  assert.equal(connection.history[1].applied_at, null);
  assert.equal(connection.releases, 1);
  connection.failOn = '';
  await assert.rejects(applyMigrations(connection, [baseline, upgrade]), /interrupted or failed/);
  assert.equal(connection.statements.length, 2);
  assert.equal(connection.releases, 2);
});

test('migration lock failure performs no schema writes', async () => {
  const connection = new MemoryConnection();
  connection.acquired = 0;
  await assert.rejects(applyMigrations(connection, [baseline], 0), /could not acquire/);
  assert.equal(connection.history.length, 0);
  assert.equal(connection.statements.length, 0);
  assert.equal(connection.releases, 0);
});

test('invalid versions, duplicate versions and empty migrations fail before SQL execution', async () => {
  for (const migrations of [[baseline, baseline], [{ ...baseline, version: -1 }], [{ ...baseline, name: 'Invalid name' }], [{ ...baseline, sql: '-- empty' }]]) {
    const connection = new MemoryConnection();
    await assert.rejects(applyMigrations(connection, migrations));
    assert.equal(connection.history.length, 0);
    assert.equal(connection.statements.length, 0);
  }
});
