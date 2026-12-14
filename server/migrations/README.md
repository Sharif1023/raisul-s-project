# Database migrations

`server/schema.sql` is the immutable version 1 baseline. On an existing installation, its `CREATE TABLE IF NOT EXISTS` statements adopt existing tables and create any missing baseline tables. The seed insert preserves existing site content. No existing column definitions are guessed or rewritten.

Add future explicit schema changes as `002_description.sql`, `003_description.sql`, and so on in this directory. Versions must be unique and greater than applied versions. Ordinary MySQL SQL is supported, including quoted semicolons and comments; client `DELIMITER` directives/stored program bodies are not supported. Keep migrations small and review any `ALTER TABLE` for existing-data compatibility. Do not edit or rename applied migrations: their names and SHA-256 checksums are recorded in `schema_migrations`.

`npm run db:migrate` holds a database-specific MySQL advisory lock on one connection, so simultaneous application starts cannot apply a migration twice. The lock wait is 30 seconds. The runner stops if deployed files differ from recorded history.

MySQL DDL can commit without a transaction. The runner records a migration as started before executing it and completed only after all statements succeed. A failed/interrupted migration blocks subsequent runs instead of guessing which changes to repeat. Back up the database before upgrades. To recover, inspect the exact SQL and actual schema, then either finish the intended changes and set that version's `applied_at`, or reverse only the verified partial changes and remove that unfinished ledger row before rerunning. Never mark a migration complete without checking every statement. Recovery is a deliberate operator action; the runner does not perform destructive repair.


## TiDB Cloud Starter

Set `DB_DIALECT=tidb` and `DB_SSL=true` for TiDB Cloud Starter. The migration runner keeps each migration's original SQL checksum, but expands comma-separated top-level `ALTER TABLE` actions into separate `ALTER TABLE` statements at execution time. This is important because TiDB validates multi-action ALTER statements against the original table schema; a newly added column may not be visible to another action in that same statement (for example, adding a column and an index on it together). This compatibility handling applies to the existing migrations without rewriting their recorded source SQL or checksums.

For a database that already contains an unfinished migration record (`applied_at IS NULL`), do not rerun migrations blindly. Inspect the exact partial schema first. For a fresh deployment, create a new empty database/schema and run the updated migration runner there; leave the interrupted schema untouched until it has been reviewed.
