# Raisul’s Marketing Lab deployment

## Current status

The uploaded project has been adapted for one Next.js Vercel project. Frontend routes render with the existing App Router. The same-origin Node API runs the existing Express application at `/api/*`. A separate Express process is still available for Docker and conventional Node hosting.

No public deployment, paid plan, cloud database, scheduler, or object store was created. The connected Vercel team is on Hobby. The existing site advertises marketing services and accepts bookings. Vercel treats advertising the sale of services as commercial use and requires Pro or Enterprise for that use. A public demo of the existing commercial site therefore needs an eligible team or a different host. A transient free trial is outside the no-charge requirement. [Vercel Fair Use Guidelines](https://vercel.com/docs/limits/fair-use-guidelines)

TiDB Cloud Starter is the chosen MySQL-compatible candidate. It has not been verified against a live TiDB Cloud instance. The ZIP contains the application schema, migrations and initial site content. It does not contain a database dump, production content revisions, users, enquiries, booking records, or previously uploaded media. Use an authorized database dump if those records should appear in the deployment.

## Source assessment

| Area | Existing project and deployment adaptation |
| --- | --- |
| Framework and assets | Next.js App Router, TypeScript, React and Tailwind. Static fonts, images, brand assets, application CSS and route layouts stay in the project. |
| Public application | Home, About, all three services, Contact and booking, Blog and article routes, confirmation links, sitemap and robots directives. Existing route URLs and redirects are preserved. |
| Express API | The original application owns health, public content, submissions, availability, verification, tracking, webhooks, admin authentication, the CMS, media, revisions, team, analytics and security. The native Node handler in `pages/api/[...path].ts` serves it without a loopback listener on Vercel. Conventional hosting keeps the existing two-process runner. |
| Database | mysql2 binds parameterized SQL to a pooled MySQL-compatible connection. MySQL tables hold content, users, sessions, permissions, submissions, uploads and queues. Numbered migrations retain their original checksums. Migration 014 adds upload chunks and cloud rate-limit counters. |
| Authentication | Existing signed-in database sessions, HttpOnly cookies, role permissions, 2FA and durable login protection remain. HTTPS enables the original secure cookie. Preview and custom login routes query the existing database policies without a self-fetch. Express still validates request origin and permissions. |
| Background operations | The conventional runner uses the existing workers. Function mode wakes the durable mail queue after qualifying requests and exposes secret-authenticated task endpoints. Daily retention and scheduled retries do not depend on a long-running process. |
| Uploads | Uploaded files already live in the database and use stable `/api/media/<id>` URLs. Cloud uploads and large stored media are split into small parts. Existing 7 MiB image and 12 MiB video limits remain. Uploaded images still go through Sharp. Archived media stays reachable from previously published references. |

## Provider choices and free limits

| Service | Status and limits |
| --- | --- |
| Vercel Hobby | Free for eligible personal non-commercial use. The plan lists 1 million function invocations, 4 Active CPU hours and 360 GB-hours of provisioned memory in its included usage. It is not eligible for this public business site. [Vercel Hobby](https://vercel.com/docs/plans/hobby) |
| Vercel Pro or Enterprise | Appropriate for commercial use if the owner supplies an approved team. A budgeted team is required before publishing this site. [Vercel Pricing](https://vercel.com/pricing) |
| TiDB Cloud Starter, MySQL-compatible | The first five eligible free instances each include 5 GiB row storage, 5 GiB columnar storage and 50 million request units per month. The free connection cap is 400. Select the free tier and leave spending disabled. Quota exhaustion can reject new connections. [TiDB Starter limits](https://docs.pingcap.com/tidbcloud/serverless-limitations/) |
| Aiven for MySQL | No new free services since 6 November 2026. Existing free services are scheduled for shutdown on 21 December 2026. [Aiven retirement notice](https://aiven.io/docs/products/mysql/howto/mysql-free-tier-migration-options) |
| Media | Persistent SQL storage is already part of the app. No object-store cost or credentials are required. Storage and transfer consume the database quota. |

TiDB Starter requires TLS on its public endpoint. The project’s TiDB mode avoids the MySQL `SKIP LOCKED` and shared-lock behaviors the queue/account logic cannot assume on TiDB. Both engines use transactions, a migration advisory lock and foreign keys. The project keeps each uploaded media part at 2 MiB, below TiDB’s default 6 MiB single-row limit. The package was tested against MariaDB in the normal and TiDB-compatible SQL modes. Verification against the actual Starter instance is still required before sending traffic. [TiDB TLS](https://docs.pingcap.com/tidbcloud/secure-connections-to-serverless-clusters/) · [TiDB row limits](https://docs.pingcap.com/tidbcloud/tidb-limitations/) · [TiDB locking functions](https://docs.pingcap.com/tidb/stable/locking-functions/)

## Environment configuration

Enter secrets in the hosting provider’s server-side Environment Variables interface. Use independent Production and Preview databases and credentials. Keep variables unprefixed by `NEXT_PUBLIC_`.

| Variable | Use |
| --- | --- |
| `SITE_ORIGIN` | Canonical HTTPS app origin with no path. Set it to the final Vercel subdomain or approved host URL before verification. |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Database provider’s MySQL connection settings. TiDB commonly uses port 4000 and a username with the instance prefix shown by the connection dialog. |
| `DB_DIALECT=tidb` | Use for TiDB Cloud, with its MySQL-compatible instance. Leave unset for standard MySQL. |
| `DB_SSL=true`, `DB_SSL_CA` | Verify the certificate and hostname. TLS is automatic with the TiDB dialect. Set the verified CA PEM if the provider does not use a system-trusted issuer. |
| `CRON_SECRET` | Private random bearer secret for `/api/tasks/email` and `/api/tasks/maintenance`. Generate at least 24 characters. Vercel’s scheduled request includes it automatically. |
| `BOOKING_SMTP_KEY` | Stable 32-byte base64 key for managed booking credentials. Keep the effective existing key when transferring encrypted email settings. |
| `GMAIL_MAILBOX_KEY`, `CONTACT_CONFIRMATION_SECRET` | Preserve if already in use. They protect the older Gmail settings and visitor verification links. |
| `RESEND_API_KEY`, `RESEND_FROM`, `RESEND_WEBHOOK_SECRET`, `SMTP_*`, `SECURITY_*` | Optional existing enquiry and security integrations. See `.env.example`. Enter managed booking addresses and credentials in Admin → Email Settings. |
| `RML_RUNTIME=serverless` | Opt-in for local embedded-mode testing. Vercel is detected automatically. |
| `INTERNAL_API_URL`, `API_PORT`, `TRUSTED_CLIENT_IP_HEADER` | Optional conventional hosting settings. Vercel does not require an external Express URL or a user-defined IP header. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | One-time local administration variables for the bootstrap command. Remove them from the shell afterwards. They are unnecessary in deployed function settings. |

No JWT secret is necessary. Sessions are hashed and stored by the existing server, and the project installs no paid dependency or storage service.

## TiDB Cloud Starter migration compatibility

When `DB_DIALECT=tidb` is set, the migration runner executes each top-level action in a comma-separated `ALTER TABLE` as its own statement. This preserves the original migration file checksums while avoiding TiDB's validation behavior for multi-action ALTER statements that add a column and reference it in another action in the same statement. See [TIDB-SETUP.md](TIDB-SETUP.md) for the Windows PowerShell setup.

If a previous attempt left an unfinished `schema_migrations` record, do not run the migration command again against that schema. For a clean deployment, create a new empty database in the same TiDB instance and use it for the corrected migration run; keep the interrupted database untouched until it has been reviewed.

## Database preparation

1. Create an isolated **MySQL-compatible** Starter instance without a spending limit in the TiDB Cloud console. Choose a region close to the Vercel Node function region. Configure the provider’s required connectivity controls and collect the TLS endpoint details.
2. For an empty demo, point a secure local shell at the intended empty schema, then run `npm ci` and `npm run db:migrate`. Migrations 001 through 014 create the application tables and install the supplied initial site content.
3. To preserve records, obtain an authorized SQL dump first. Restore a copy to an isolated MySQL schema and retain all existing `schema_migrations` records. Apply pending migrations. Run `npm run db:split-media` on that copy to move oversized legacy blobs into lossless 2 MiB parts. Export the prepared schema and data with the MySQL client’s TiDB-compatible options and import them into a separate empty cloud schema. Preserve UUIDs, existing session/password hashes and active-email ciphertext. Re-run `npm run db:migrate` to validate migration history and verify counts and relationships before cutover. Do not initialize a team before restoring a dump that already includes users.
4. For an empty team only, set `ADMIN_EMAIL` and a new `ADMIN_PASSWORD` of at least 14 characters in the secure local shell. Optionally set `ADMIN_NAME`, then run `npm run db:admin`. Use an environment prompt or secret injection, clear the variables afterward, and use the login form to enable 2FA. The bootstrap checks that the team is empty.
5. Test TLS, content CRUD, a scheduled booking and a profile upload from a staging deployment. Confirm the image and any restored large media load on the public site. Database schema changes run out of band and are never applied implicitly by a public request or deployment build.

## New Vercel project

After the hosting account is approved, import the source into a **new** Vercel Next.js project from an authorized private repository, or upload the source securely using the Vercel CLI. Keep Git push protection enabled and exclude `.env`, dumps, keys, `node_modules` and build output. Do not link to an existing production project unless the owner explicitly approves.

Use Next.js detection, Node.js 24, `npm ci` and `npm run build`. Keep the framework output setting at its default. Configure production environment values before deployment, and use an isolated environment for Preview. Set the function region close to the database. Activate the Vercel subdomain and make it the configured site origin. The API is available at the same origin under `/api/*`.

Check `/api/health`, public routes and direct URL refresh. Verify the admin can sign in over HTTPS, save and publish content, edit a service offering, upload media, change the active email, and view a test booking. Check that both email recipients are correct using approved test addresses, then verify media and stored settings after redeployment. Use deployment logs to confirm scheduler invocations.

## Mail, scheduled retries and storage

- New enquiries, bookings and verification resends can start a bounded drain after the HTTP response. The database keeps pending jobs, retries and stable sender snapshots across cold starts.
- `vercel.json` runs `GET /api/tasks/maintenance` once daily for retention, security checks and background queues. For dependable short-interval retry and critical-mail delivery, schedule `POST /api/tasks/email` around once per minute with `Authorization: Bearer <CRON_SECRET>` using an approved scheduler. Vercel Hobby’s built-in Cron is limited to daily precision, so it cannot provide the minute retry schedule. Export/import and setup use no paid background services. [Vercel Cron limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)
- In Node/Docker mode the existing interval workers still run. Vercel blocks outgoing SMTP on port 25. Verify live provider connections on the configured supported port before enabling delivery. [Vercel SMTP notes](https://vercel.com/kb/guide/serverless-functions-and-smtp)
- Media is durable in SQL. The server stages upload parts on disk-independent database rows and only publishes validated, complete media. Abandoned uploads expire. Retrieval streams large videos and supports byte ranges on existing URLs. [Vercel Functions body limits](https://vercel.com/docs/functions/limitations)

## Redeployment and rollback

Take a verified database snapshot before applying a new migration. For a compatible release, redeploy the last good Vercel build or previous branch revision using the Vercel dashboard. A Vercel rollback changes app code, so the database state and published edits remain. Keep the database in place when switching between Vercel and the updated Node/Docker runner.

For releases preceding migration 014, the old code cannot serve media whose bytes are stored only in parts. Keep a compatible version available as the rollback target. For a full pre-014 recovery, restore the pre-migration snapshot into an isolated database, review and export the newer records first, and only then perform an approved restoration or reconciliation. Never run destructive schema changes on the live database as part of a deployment rollback.

## Local verification

- The final production build and TypeScript checks passed. The 92 existing unit/regression tests and 42 database/integration results passed. The repository does not have an ESLint configuration.
- `npm run test:integration` and, after a production build, `npm run test:serverless` against a disposable MySQL-compatible test database. The serverless smoke checks passed with a normal local database and with verified TLS in TiDB SQL mode against MariaDB. The suite disables the loopback Express API, then verifies login/logout, role protection, content and blog changes, uploads above the Vercel request limit, ranges, database persistence, scheduling and both submission forms.
- `npm run test:browser` uses a disposable database for UI testing. Chromium checks passed for 40 route/viewport combinations in both runtime modes, plus the Contact and booking forms, navigation and Email Settings. No browser console errors were observed.

Live provider authentication, cloud schema import, cloud mail delivery, production browser smoke tests and a public URL are pending an eligible hosting account and secure database access.
