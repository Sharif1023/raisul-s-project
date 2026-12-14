# TiDB Cloud Starter setup (Windows PowerShell)

This guide is for a **new, empty TiDB database**. The previous `raisul_marketing_lab` database used during troubleshooting has an unfinished migration record. Leave it untouched; do not drop it or edit its migration history. Create a second empty database for the clean setup.

## 1. Create a new database in the same TiDB cluster

In TiDB Cloud, open the existing Starter cluster and its SQL Editor. Run:

```sql
CREATE DATABASE IF NOT EXISTS raisul_marketing_lab_clean;
```

The app will create its own tables. Do not manually create application tables.

## 2. Open this project in PowerShell

Open PowerShell in the project root (the directory containing `package.json`). Install the exact locked dependencies:

```powershell
npm ci
```

## 3. Set the TiDB connection for this PowerShell window

Copy the host and username from the TiDB **Connect** dialog. Use the new database name below. Keep the password private.

```powershell
$env:DB_HOST = "YOUR_TIDB_HOST"
$env:DB_PORT = "4000"
$env:DB_NAME = "raisul_marketing_lab_clean"
$env:DB_USER = "YOUR_TIDB_USERNAME"
$env:DB_DIALECT = "tidb"
$env:DB_SSL = "true"

$secure = Read-Host "Enter TiDB Password" -AsSecureString
$credential = New-Object System.Net.NetworkCredential("", $secure)
$env:DB_PASSWORD = $credential.Password
```

Do not put the password inside the `Read-Host` prompt text. The prompt should say only `Enter TiDB Password`.

`DB_DIALECT=tidb` is important. It enables the TiDB-specific migration execution mode. The migration files and their checksums stay unchanged, while comma-separated top-level actions in `ALTER TABLE` statements are executed one at a time. TiDB validates multi-action ALTER statements against the original table schema, which can fail when an index references a column added in the same statement.

## 4. Run all migrations

```powershell
npm run db:migrate
```

The expected success message says that migration versions 1 through 15 were applied. If a migration fails, stop and share the full error output. Do not delete a row from `schema_migrations`, mark a migration as applied manually, or rerun against an unfinished database without checking the actual schema.

## 5. Verify all migrations in TiDB SQL Editor

Select `raisul_marketing_lab_clean` and run:

```sql
SELECT
  COUNT(*) AS total_migrations,
  SUM(applied_at IS NOT NULL) AS completed_migrations,
  SUM(applied_at IS NULL) AS incomplete_migrations
FROM schema_migrations;
```

Expected result:

- `total_migrations`: 14
- `completed_migrations`: 14
- `incomplete_migrations`: 0

You can also inspect the names:

```sql
SELECT version, name, applied_at
FROM schema_migrations
ORDER BY version;
```

## 6. Create the first Admin account

Only do this after all 15 migrations are complete and this new database has no users. In the same PowerShell window:

```powershell
$env:ADMIN_EMAIL = "YOUR_ADMIN_EMAIL"
$env:ADMIN_NAME = "Site Administrator"
$secureAdmin = Read-Host "Enter a new admin password (14-128 characters)" -AsSecureString
$adminCredential = New-Object System.Net.NetworkCredential("", $secureAdmin)
$env:ADMIN_PASSWORD = $adminCredential.Password
npm run db:admin
Remove-Item Env:ADMIN_PASSWORD
Remove-Item Env:ADMIN_EMAIL
Remove-Item Env:ADMIN_NAME
```

Use a unique password of at least 14 characters. Do not send it in chat or commit it to Git.

## 7. Start the website locally

Set the local origin, then start the app:

```powershell
$env:SITE_ORIGIN = "http://localhost:3000"
npm run dev
```

Open `http://localhost:3000`. Test the public pages, `/api/health`, Admin login, content editing, booking/enquiry forms, and media uploads before configuring public hosting.

## Notes

- A `.env` file is optional when environment variables are already set in PowerShell. The variables last only for that PowerShell window.
- If you choose to use `.env`, copy `.env.example` to `.env`, fill in the values, and ensure `.env` remains ignored by Git.
- Do not set `NEXT_PUBLIC_` on database credentials or secrets.
- Keep the original `raisul_marketing_lab` database as a troubleshooting copy until the new database is verified. Do not drop it as part of this setup.
