# Raisul’s Marketing Lab performance and release report

13 December 2026 · Local production-build verification

## Overall health

The project builds on Node.js 24 with Next.js 16.5.1, the existing Express API and the existing MySQL-compatible data model. Existing published content, design controls, user accounts, bookings, enquiries, uploads and earlier email records remain compatible. Database verification used a disposable MariaDB 11.8.9 schema. The project’s deployment definition continues to target MySQL 8.4.

The updated public pages transferred less data on Home and all three service pages. The Contact calendar performed less JavaScript work when grouping available slots. Lighthouse’s simulated-mobile LCP target of 2.5 seconds remains open. See the route-by-route results below.

## Findings and changes

| Area | Finding | Change and result |
| --- | --- | --- |
| Home media | The mobile portrait was declared wider than its rendered frame and Lighthouse selected the 960 px file. The second portrait used the same large source without responsive variants. | Matched responsive sizes to the visual layout and reused the existing variants for the second portrait. The mobile hero request changed from 88.7 KB to 35.8 KB. |
| Service pages | The work carousel introduced a distinct animation and icon dependency on all three service routes. | Kept the stacked images, navigation, keyboard controls, autoplay behavior and reduced-motion support. Moved the effects to CSS and used the existing Lucide icons. Removed two runtime dependencies. |
| Admin | The login and dashboard bundled the page editing workspace before the user opened it. Changes to draft content also recreated the image-upload context. | Split the content workspace and Email Settings into their own chunks and stabilized the image-upload context. The login page now skips the initial session request when a session cookie is absent. |
| Calendar | Grouping the slots constructed a date formatter for each slot. Rendering the time list repeated the pattern. | Reused formatters for each zone and display format. A local Node microbenchmark with 240 half-hour slots and 30 iterations measured 22.28 ms before and 1.45 ms after. Both implementations returned the same groups. |
| Navigation | Repeated pointer/focus events could schedule the same route prefetch. Touch and constrained-network users could incur speculative downloads. | Deduplicated prefetches per route. Skip touch prefetches and respect data-saving and 2G settings. Click, keyboard and browser-history navigation still use the existing controller. |
| Availability API | The query read all future bookings, including those outside the displayed schedule. | Restricted the query to the actual offered time range using the existing unique `slot_at` index. Skip the query when there are no offered times. Local `EXPLAIN` identified `slot_at` as the available range index. |
| Media API | Video byte ranges, HEAD and cache revalidation loaded the full database blob. | Fetch metadata for those requests. Single-range requests read only the requested slice from the database. Immutable media IDs provide stable validators. Verified HTTP 206, 304, 416, HEAD and the exact returned bytes with a 2 MiB fixture. |
| Enquiries and database | The enquiry list/export always evaluated status and substring predicates, even when empty. | Omit inactive predicates so normal listings use the existing date/status index paths. Preserve existing filters and limits. Added queue indexes only for managed work selection and recent history. |
| Booking writes | Mail delivery can time out or fail independently of reservations. | Persist each reservation and its two email jobs in one transaction. SMTP runs in the background using the existing queue tables and pooled connections. |
| SMTP and Admin security | Multiple custom SMTP providers create a new outbound connection surface and need durable credential handling. | Added admin-only access, CSRF/origin controls through the existing middleware, bounded test calls, public address validation, pinned DNS resolution, mandatory TLS with certificate checks, authenticated credential encryption and sanitized errors. |

The review covered route rendering and hydration, shared CSS, media loading, fonts, navigation and animation lifecycles, public and admin APIs, authentication, analytics, database schema and indexes, queues, retention and deployment. Existing font preloads, lazy galleries, the public content cache, and the shared connection pool were retained. The existing scroll and navigation handlers already clean up their listeners and observers. The browser checks did not profile long-running heap behavior.

## Lighthouse results

Lighthouse 12.8.2 and Chromium headless ran against two local production builds with the same seeded content. Public mobile rows show the median of three cold navigations for each build. Desktop rows show one run per build. Transfers are compressed network bytes in decimal KB. Score is out of 100, and timing columns use seconds unless marked milliseconds.

| Page | Score | FCP (s) | LCP (s) | Speed Index (s) | TBT (ms) | CLS | Transfer (KB) | JS (KB) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 90 → 91 | 1.42 → 1.44 | 3.60 → 3.45 | 1.42 → 1.69 | 33 → 90 | 0.037 → 0.037 | 513.0 → 460.4 | 203.9 → 204.0 |
| About | 91 → 91 | 1.36 → 1.36 | 3.51 → 3.48 | 1.36 → 1.36 | 40 → 50 | 0.000 → 0.000 | 372.3 → 372.4 | 199.7 → 199.8 |
| Contact | 90 → 93 | 1.36 → 1.36 | 3.48 → 3.20 | 1.36 → 1.36 | 95 → 111 | 0.000 → 0.000 | 360.2 → 360.4 | 213.8 → 214.0 |
| Blog listing | 91 → 91 | 1.36 → 1.36 | 3.41 → 3.42 | 1.36 → 1.36 | 26 → 29 | 0.000 → 0.000 | 438.1 → 438.2 | 196.5 → 196.7 |
| Blog article | 91 → 91 | 1.36 → 1.36 | 3.50 → 3.50 | 1.36 → 1.36 | 40 → 36 | 0.000 → 0.000 | 397.5 → 397.6 | 196.5 → 196.7 |
| Facebook Ads | 91 → 92 | 1.37 → 1.36 | 3.53 → 3.33 | 1.40 → 1.73 | 44 → 34 | 0.000 → 0.000 | 401.1 → 359.2 | 246.5 → 204.8 |
| Google Ads | 91 → 92 | 1.36 → 1.36 | 3.49 → 3.35 | 1.79 → 1.69 | 28 → 24 | 0.000 → 0.000 | 401.5 → 359.6 | 246.5 → 204.8 |
| Web Analytics | 91 → 92 | 1.36 → 1.36 | 3.50 → 3.38 | 1.36 → 1.36 | 34 → 46 | 0.000 → 0.000 | 404.5 → 362.8 | 246.5 → 204.8 |
| Home desktop | 100 → 100 | 0.38 → 0.38 | 0.79 → 0.76 | 0.47 → 0.43 | 0 → 0 | 0.009 → 0.009 | 552.8 → 494.7 | 203.9 → 204.0 |
| Contact desktop | 100 → 100 | 0.34 → 0.33 | 0.74 → 0.77 | 0.36 → 0.33 | 0 → 22 | 0.000 → 0.000 | 360.2 → 360.4 | 213.8 → 214.0 |

Lighthouse captures loading and blocking in the lab. INP needs interaction data and cannot be inferred as a passing field metric from TBT alone. Home and Contact recorded higher median mobile TBT even though the calendar benchmark improved. Home and Facebook Ads also recorded higher Speed Index. A live deployment may differ in database latency, CDN behavior, cache state, devices and network conditions. [Core Web Vitals measurement guidance](https://web.dev/articles/vitals)

## Verification performed

| Check | Observed result |
| --- | --- |
| Production build and TypeScript | `npm run build` and `npm run typecheck` passed. An ESLint configuration was absent in the supplied project. |
| Automated tests | 92 unit/regression checks and 42 integration results passed. They covered migrations, database connectivity, permission boundaries, bookings, enquiries, site publishing, media, notifications and mail routing. |
| SMTP and queue behavior | A separate SMTP wire test passed with two local relays. Verified authentication, sender and recipient addresses, encrypted snapshots, idempotent booking retries, safe retries for explicit temporary errors and conservative handling when acceptance is uncertain. |
| Browser layouts and functionality | 40 combinations across 390, 768, 1,024, 1,440 and 2,560 CSS pixels. Verified service offering grids, Blog navigation and Back, a scheduled booking, an enquiry without reserving a slot, and the authenticated Email Settings workflow. No page overflow or browser console errors in the final run. |
| Throttled mobile network | Chrome loaded Home and Contact under the same emulated 150 ms latency profile at about 185 KB/s download and 84 KB/s upload. Public route timing comparisons are in the Lighthouse table. |
| Production dependency audit | `npm audit --omit=dev` reported zero known vulnerabilities for the locked runtime dependencies. |

The TLS fixtures used a Gmail configuration and a hosting configuration with separate recipient captures and valid test certificates. The test sent SMTP wire traffic through the production transport using implicit TLS and STARTTLS. It checked both messages for each booking, their sender and recipient, and persistence after starting a fresh Express process. A certificate-name mismatch was rejected. This setup verifies the application’s role in delivery. Gmail and the hosting provider must independently accept the real account credentials and place the messages in the inbox.

## Release status

| Status | Follow-through |
| --- | --- |
| Fixed | Managed account add/edit/remove, testing, activation and switching. Transactional two-message booking workflow. Password secrecy, snapshot preservation, bounded retry and failure reporting. Asset, animation, calendar, media and query changes listed above. |
| Partially met | Mobile LCP is above the 2.5 s target on the measured routes. See individual score, TBT and Speed Index changes above. Some timing changes vary between local runs. |
| Requires production verification | Run the migration against a backed-up MySQL 8.4 staging or production replica, check SMTP egress and test a real Gmail and hosting account using **Admin → Email Settings**. Confirm inbox placement after switching. Capture production RUM for LCP, CLS and INP at the 75th percentile. |
| Future improvements | Use production traces to prioritize any additional LCP work and review query plans with representative volumes. Add queue-health monitoring and an alert for persistent SMTP failures when the production monitoring service is available. |

For initial deployment, apply migration 013 and configure the stable encryption secret if the existing Gmail encryption key is unavailable. Keep the Express process and its workers running. Routine account changes happen in **Admin → Email Settings**. Detailed setup and account behavior are in the project README.
