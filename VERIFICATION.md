# Implementation and verification

## Delivered

- Next.js App Router and TypeScript public pages, authenticated draft preview and responsive administration. Express APIs and MySQL store published content, drafts, revisions, media, enquiries, analytics and team accounts.
- The original nine homepage sections and their section classes were retained. All eight source images were checked against the supplied ZIP byte for byte. Responsive derivatives improve delivery. Service navigation and accessible descriptions were updated.
- Facebook Ads, Google Ads and Web Analytics now have dedicated pages, internal navigation, consultation links, page metadata, Open Graph and JSON-LD. The three primary reference pages and their published portfolio artwork supplied the service material.
- Admin controls cover the homepage, service-page copy and SEO, section order and visibility on the homepage, custom sections, theme palettes, fonts, logo, uploaded media, account roles, enquiry workflow, and consent-based analytics and tags.
- Contact uses an open layout that aligns the heading, contact links and booking form across the same content width. The three service pages use the homepage visual style for the hero, project samples, process and FAQ. Scroll motion respects the visitor's reduced-motion preference.
- Pages & content groups the home, service and contact editors by page. The dashboard reports site activity and recent enquiries. Published services can show up to 24 related projects each.
- Administrators can choose an email recipient. The server queues accepted enquiries for the configured SMTP relay.

## Test results

| Check | Result |
| --- | --- |
| Production Next.js build and TypeScript | Passed |
| Development server and public/admin routes against MySQL | Passed |
| Unit test suite | 10 passed |
| MySQL 8.4.9 setup | Fresh database, repeatable migration, first administrator creation and loading older saved content passed |
| Visual editing and publishing | Click-to-edit preview, desktop/mobile view, draft isolation, one-step publishing, stale draft protection, service cache invalidation and revisions passed |
| Team and sign-in | Role defaults, custom permissions, granting and revoking Publish, restricted content checks, account login address changes and sign-in at the new path passed |
| Images and media | Inline file upload, image URL, linked media, WebP delivery and archiving passed |
| Contact and enquiries | Home form, Contact navigation, WhatsApp cards, consultation booking, slot release, duplicate prevention, status updates and CSV export passed |
| Tracking | Reject/accept preferences, local event collection, campaign and page reporting, and GA4 and Pixel activation with intercepted test URLs passed |
| Responsive Chromium tests | All three layouts across Home, Contact and the three services at 320, 390, 768 and 1440 px. Desktop hover, touch navigation, back/forward, carousel, FAQ, images and mobile card readability passed |
| Detail-page redesign | Contact form and text alignment, five viewport widths, dark theme, keyboard section links, scrolling, parallax, reduced motion and booking step transitions passed |
| Content workspace and dashboard | One page selector, visual and field editing, mobile menu, actual activity and recent enquiries, and adding and reordering related projects passed |
| Email delivery | Both browser forms reached a local SMTP relay using the address set in Admin. The worker retried an SMTP 451 response and queued a repeated submission once |
| Production dependency audit | No known vulnerabilities reported by npm audit |

## Previous release Lighthouse baseline

The earlier full-stack release recorded these results in Lighthouse 13.7.0 against a local MySQL 8.4.9 database with default content and tracking off.

| Page | Profile | Performance | Accessibility | Best Practices | SEO | LCP | TBT | CLS |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `/` | Desktop | 100 | 100 | 100 | 100 | 0.404 s | 0 ms | 0.000 |
| `/` | Mobile | 99 | 100 | 100 | 100 | 1.809 s | 95 ms | 0.000 |
| `/facebook-ads-2` | Desktop | 100 | 100 | 100 | 100 | 0.290 s | 0 ms | 0.000 |
| `/facebook-ads-2` | Mobile | 100 | 100 | 100 | 100 | 1.209 s | 34 ms | 0.000 |
| `/google-ads` | Desktop | 100 | 100 | 100 | 100 | 0.308 s | 0 ms | 0.000 |
| `/google-ads` | Mobile | 100 | 100 | 100 | 100 | 1.208 s | 35 ms | 0.000 |
| `/web-analytics` | Desktop | 100 | 100 | 100 | 100 | 0.309 s | 0 ms | 0.000 |
| `/web-analytics` | Mobile | 100 | 100 | 100 | 100 | 1.214 s | 44 ms | 0.000 |

## Deployment follow-up

- The homepage mobile LCP was 1.809 s in this run. Its requested target is below 1.5 s.
- Production field INP requires real visitor interactions. The Lighthouse table reports laboratory TBT. [Web.dev INP documentation](https://web.dev/articles/inp)
- For live conversion delivery, configure your own tracking IDs, consent choices and vendor-side tags. The test environment used intercepted GA4 and Pixel script URLs.
- The documented Docker stack is provided for deployment. Verification ran the Next.js and Express processes directly against a local MySQL 8.4.9 server.

## Admin update Lighthouse results

Lighthouse 13.7.0 tested the updated production build against MySQL 8.4.9. All pages used the Original layout, default content and tracking off.

| Page | Profile | Performance | Accessibility | Best Practices | SEO | LCP | TBT | CLS |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `/` | Desktop | 100 | 100 | 100 | 100 | 0.394 s | 0 ms | 0.000 |
| `/facebook-ads-2` | Desktop | 100 | 100 | 100 | 100 | 0.288 s | 0 ms | 0.000 |
| `/google-ads` | Desktop | 100 | 100 | 100 | 100 | 0.309 s | 0 ms | 0.000 |
| `/web-analytics` | Desktop | 100 | 100 | 100 | 100 | 0.311 s | 0 ms | 0.000 |
| `/contact` | Desktop | 100 | 100 | 100 | 100 | 0.227 s | 0 ms | 0.000 |
| `/` | Mobile | 99 | 100 | 100 | 100 | 1.808 s | 61 ms | 0.000 |
| `/facebook-ads-2` | Mobile | 100 | 100 | 100 | 100 | 1.214 s | 35 ms | 0.000 |
| `/google-ads` | Mobile | 100 | 100 | 100 | 100 | 1.209 s | 42 ms | 0.000 |
| `/web-analytics` | Mobile | 100 | 100 | 100 | 100 | 1.212 s | 34 ms | 0.000 |
| `/contact` | Mobile | 100 | 100 | 100 | 100 | 0.762 s | 31 ms | 0.000 |

The homepage mobile LCP was 1.808 seconds against a target below 1.5 seconds. The other nine measurements were within the LCP target. Production field INP requires real visitor interactions. The table reports laboratory TBT.

## Website and dashboard update Lighthouse results

Lighthouse 13.7.0 tested the production build with MySQL 8.4.9, the Original layout and default content.

| Page | Profile | Performance | Accessibility | Best Practices | SEO | LCP | TBT | CLS |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `/` | Desktop | 100 | 100 | 100 | 100 | 0.408 s | 0 ms | 0.000 |
| `/facebook-ads-2` | Desktop | 100 | 100 | 100 | 100 | 0.311 s | 0 ms | 0.000 |
| `/google-ads` | Desktop | 100 | 100 | 100 | 100 | 0.305 s | 0 ms | 0.000 |
| `/web-analytics` | Desktop | 100 | 100 | 100 | 100 | 0.312 s | 0 ms | 0.000 |
| `/contact` | Desktop | 100 | 100 | 100 | 100 | 0.217 s | 0 ms | 0.000 |
| `/` | Mobile | 99 | 100 | 100 | 100 | 1.806 s | 37 ms | 0.000 |
| `/facebook-ads-2` | Mobile | 100 | 100 | 100 | 100 | 1.207 s | 38 ms | 0.000 |
| `/google-ads` | Mobile | 100 | 100 | 100 | 100 | 1.210 s | 62 ms | 0.000 |
| `/web-analytics` | Mobile | 100 | 100 | 100 | 100 | 1.209 s | 29 ms | 0.000 |
| `/contact` | Mobile | 100 | 100 | 100 | 100 | 0.775 s | 38 ms | 0.000 |

The homepage mobile LCP was 1.806 seconds. Its target is below 1.5 seconds. The other nine measurements met the LCP target.

## Regression fixes verified on 10 December 2026

This run used Node.js 24.21.0, Next.js 16.5.1 and the local MariaDB 10.11.19 server. Database writes and browser editing/publishing used newly created disposable `rml_test_*` schemas. The existing site's version, enquiries and audit counts remained unchanged. Historical Lighthouse/MySQL results above were not rerun or substituted for current results.

| Check | Current result |
| --- | --- |
| TypeScript and optimized production build | Passed |
| `npm test` | 22 unit/regression tests passed, including shipped carousel/form/theme behavior and migration history/locking/error handling |
| `npm run test:integration` | 13 database/API scenarios passed (14 reported tests including their parent) |
| Migration adoption and upgrades | Existing content survived baseline adoption and concurrent startup; real ALTER ran once; edited history and incomplete DDL were rejected |
| Authentication and permissions | Origin checks, role restrictions, live Publish grants/revocation, password change and old-session invalidation passed |
| Content lifecycle | Concurrent saves, stale version rejection, draft isolation, publication and revision restoration passed |
| Enquiries and consultations | Validation, idempotent submission, unique email jobs, concurrent slot conflict, slot release, status, CSV escaping and permission-gated deletion passed |
| SMTP worker | A loopback-only relay rejected one attempt with SMTP 451; retry delivered exactly one message in this test |
| Media and analytics | Image upload/WebP delivery/archive restoration, event collection and reports passed |
| Trusted client IP forwarding | Separate forwarded visitor addresses received independent rate-limit buckets through the actual Next API route |
| Unsaved draft browser regression | Account blocked password change while edits were dirty; returning to the editor retained the edit; saving re-enabled password change; save/publish succeeded |
| Slow settings browser regressions | Recipient/toggle, team fields and login address locked during saves; a later recipient edit survived the earlier delayed GET refresh and was saved |
| Public browser regressions | Correct local heading font applied; one-character name received an inline error; valid Home enquiry and full Contact booking reached success states; carousel focus pause and keyboard navigation worked |
| Layout matrix | Original, Performance Studio and Editorial on Home, Contact and all three services at 320px and 1280px: 30 route/layout/width combinations rendered with one H1 and no horizontal overflow |

The unchanged layout styles were visually inspected in Chromium. Docker/MySQL 8.4, production SMTP/ingress and the original HTML import were not executed in this run; the original import source and Python lxml were unavailable. Importer syntax and generated-data consistency were checked. Test SMTP never used an external recipient or configured production relay.

## About, footer, social profiles and hero heading verification

The requested additions preserve the site's shared palettes, typography and three layout choices. About is available at `/about`, in the sitemap, in draft preview and in the visual canvas. Home's About section has an editable full-story link; default header/footer About links open the new page. Footer has an explicit fields workspace. Contact supports optional Facebook, LinkedIn, Instagram and X profiles.

| Check | Result |
| --- | --- |
| Unit and regression tests | 35 passed, including legacy defaults, About/social URL validation, actual rendered content, admin permissions, Footer field coverage, hero sizing and legacy admin-route recovery |
| Database/API integration | 15 scenarios passed (16 reported tests including their parent), including content-vs-SEO rights, draft isolation and publishing About/footer/social changes |
| About admin fields | Changed heading, full-story link text and SEO; added/removed an experience highlight; saved draft showed changes in authenticated preview while published content stayed isolated |
| About visual editor | Clicked the About heading in canvas, edited its content and verified the mobile canvas updated before publishing |
| Shared footer | Changed description, About link label and destination in the new Footer selection; published changes appeared on About and Contact |
| Social profiles | Published all four platform URLs, checked links, cleared Instagram and confirmed it disappeared, then restored it |
| Layout matrix | 63 route/layout/width combinations across Original, Performance Studio and Editorial at 240, 320, 390, 768 and 1280 pixels; rendered pages had one H1 and no horizontal overflow |
| Heading line layout | Default heading checked from 240 through 1920 pixels; three complete lines fit after layout/font settling. Editorial 768/1280 cases were rechecked after rendering settled |
| Edited heading | A longer CMS first line retained three complete lines at 240, 320, 390, 768 and 1280 pixels; the original text was restored in the disposable fixture |
| Palette/typography changes | All seven palettes checked on desktop and mobile: 14 heading-fit checks passed |
| About metadata and navigation | Published SEO title, canonical `/about` and current navigation state were correct; desktop and mobile Night mode were visually inspected |
| Existing installations | Missing About/social fields receive defaults without replacing edits. A saved admin path of `about` falls back to `/admin` without rewriting the setting or weakening authentication |

All browser editing and publishing used disposable databases with external email delivery disabled. The existing site database was preserved. Build, TypeScript and whitespace checks passed. Production hosting and Docker were not redeployed as part of this local change.

## About portrait reference styling

The existing portrait now uses a translucent rounded frame, soft background shapes, a sparkle accent and two floating cards sourced from the first two editable About experience highlights. Longer card content and screens below 320px use an in-flow card layout to retain all text. The image remains contained without cropping the portrait.

- Original layout checked at 240, 320, 390, 768 and 1280px: image loaded, cards stayed within the figure and no horizontal overflow appeared.
- Performance Studio and Editorial checked in the 390px and 1280px visual canvas; the portrait retained its rounded frame and contained cards.
- Light and Night modes visually inspected on desktop and mobile. No browser console errors appeared during the final public check.
- Clicking a floating card opened its experience fields; clicking the image opened portrait controls. A 60-character value and 120-character label updated in the mobile canvas without clipping or overlap. All admin checks used a disposable database.
- All 35 unit/regression tests and the optimized TypeScript production build passed.

## Home client reviews and Footer integration

Home now includes a theme-aware quote-card carousel before Contact by default. Client reviews and Footer settings live under Home → Page fields, with matching visual inspector controls. Existing saved layouts gain the new section without resetting content, order or visibility. Initial quotes are visibly marked as samples; no genuine client attribution was supplied for this update.

| Check | Result |
| --- | --- |
| Unit and regression suite | 51 passed, including review validation/legacy layouts, rendered content, permissions in admin selection, and the shipped scrolling runtime |
| Database/API integration | 15 scenarios passed (16 reported tests), including content-only review saves, SEO-only rejection, draft isolation and publication |
| Scrolling behavior | Automatic advance observed in browser; previous/next, keyboard Home navigation, persistent Pause and aligned settled cards verified. Runtime tests also cover wrap, focus/hover/touch/offscreen/hidden-page pauses, reduced motion and cleanup |
| Public responsive layout | 240, 320, 390, 768 and 1280px: review text and controls fit, with no horizontal page overflow |
| Layouts and modes | Original publicly checked; Performance Studio and Editorial checked in 390px/1280px visual canvas. Light and Night modes visually inspected on desktop/mobile |
| Review editing | Added, reordered and removed an item; changed quote, attribution, rating and sample marker; saved/published values rendered correctly. Clicking a card opened its review inspector. A maximum 1800-character unbroken quote and 180-character heading fit the mobile canvas |
| Visibility and previews | Toggle hid/restored the section; admin canvas kept automatic motion off. Empty/single-review output is covered by rendering/runtime tests |
| Footer inside Home | Home's Footer tab exposed all shared controls and logo; visual shortcut opened that tab. Published description appeared on Home and Contact; Contact retained one H1 and no Home review section |
| Final browser check | No console errors on the checked public flow |

All browser edits and publishing used the disposable `rml_test_*` fixture with external mail disabled. The configured site database was preserved. TypeScript and the optimized production build passed; no production deployment was performed.

## Admin, booking, Blog and public site update

| Check | Result |
| --- | --- |
| Automated checks | All 69 unit and regression tests, all 19 database/API test results, and the TypeScript production build passed. |
| Client reviews | Opened from the Home toolbar, reopened after selecting Footer, selected from Content fields, and verified in the visual canvas. |
| Appearance, footer and navigation | Admin showed 21 palette swatches. Published Home used the admin theme, centered copyright and Contact's configured social icons. The Services disclosure aligned underneath its label on desktop and mobile. |
| Fonts and responsive pages | All eight font choices applied to the body and heading in the mobile canvas and kept the three Home headline lines within bounds. Home, About, Contact, all three services, Blog and an article were checked at 240, 390, 960 and 1280px with one H1 and no horizontal overflow. |
| Page sections and service work | Verified section controls, an About section hidden after publishing, and three service carousels each moving 1 → 2 → 3 → 1. Automated checks cover configured ordering, visibility, older data, and the heading fallback. |
| Booking | Selected an available New York slot, switched to Dhaka without changing the slot, answered a question and submitted. Confirmation and Enquiries showed both times. Integration tests cover DST labels, required answers, exact UTC persistence and repeat requests. |
| Blog | Created, saved and published a test article, followed the navbar and article links, and verified the canonical URL, article headings and BlogPosting structured data. Tests cover hidden drafts, SEO permissions and section ordering. |
| Page visits | With analytics enabled and consent accepted, Home, Contact, Blog and its article appeared as separate counts. Integration tests cover zero counts, unknown routes and one count for a repeated view ID. |
| Local database | Adopted the existing baseline and applied migrations 002 and 003. Compared the saved draft and published content, booking slots, and enquiry, account and visit counts before and after. A second migration run applied nothing. |

Browser bookings, articles and publishing used disposable databases. Production hosting was not deployed.

## Security Center and customer location

| Check | Result |
| --- | --- |
| Automated checks | 74 unit and regression tests, 34 database/API test results, and the optimized production build passed. |
| Admin protection | Verified encrypted authenticator enrollment, expired and replayed challenges, recovery code reuse prevention, account and IP lockouts, session revocation, and administrator-only security data. |
| Alerts and audit | In the browser, a failed sign-in raised the unread count. Acknowledgement and resolution updated the timeline. A reserved test IP could be blocked and unblocked. Audit and alert timestamps matched on a database using a non-UTC local clock. Integration tests covered filtering, safe CSV export, alert deduplication, and rejected traffic signals. |
| Customer location | Both public forms disclosed approximate IP lookup and offered optional precise sharing. Submitted a Home enquiry without GPS and confirmed the success message. A synthetic consented submission showed separate IP and GPS records, accuracy, and a Google Maps link in the admin view. Integration tests covered trusted client IP, valid consent, retries, role restrictions, and cleanup. |
| System health and mail | Checked the real API and database, completed and stale backup files, and SMTP delivery. A local SMTP relay rejected the first critical alert attempt and accepted the queued retry. |
| Responsive layout | Checked Security Center at 390, 768, and 1280 pixels without page overflow and opened authenticator settings from the mobile menu. |
| Local database | Applied migrations 004–007 with existing content, accounts, enquiries, bookings, and audit records preserved. A repeat migration applied nothing. |

Browser and integration writes used disposable schemas. Precise coordinates came from a synthetic submission. Live delivery and location enrichment require the server configuration described in the README.
