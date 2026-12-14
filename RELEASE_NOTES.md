# Raisul’s Marketing Lab website update

This release continues the existing application and includes the prior Vercel and TiDB deployment changes.

## Website and Admin

- Email Settings owns managed sending accounts. Contact displays the active sender and connection status. Notification recipients and preferences can be saved independently.
- Scheduled bookings produce separate visitor and administrator emails. The visitor sees the date, time, selected zone, duration and reference. The administrative message includes the customer details and booking status.
- The public Contact flow supports browser time-zone detection, searchable time zones and dedicated booking and email verification screens.
- Enquiries includes summary counts, message search, date and status filters, desktop tables, mobile cards, a detail panel and filtered CSV export.
- Account provides authenticator QR enrollment, a manual key, recovery code copy and download, and sign-in verification. Older Security Center URLs lead to Account.
- The public website uses reversible, scroll-linked reveals with reduced-motion support. It includes the floating mobile navigation, sequential text fill in the Home heading, three desktop review cards and the original mobile review tracks. Service offering images are editable and display in three columns on desktop and two on mobile.

## Run locally

1. Install Node.js 22.13 or later and use an existing MySQL 8.4 instance or the project’s Docker Compose setup.
2. Copy `.env.example` to `.env` and set your database values. Keep existing secrets during an upgrade.
3. Run `npm ci` and `npm run db:migrate`.
4. For a new database, set `ADMIN_EMAIL` and `ADMIN_PASSWORD`, then run `npm run db:admin`.
5. Run `npm run dev` and open `http://localhost:3000`. For a local production build, run `npm run build` and `npm start`.

Migration 015 adds an independent Contact notification recipient, records the original sender for newly queued legacy Gmail notifications, and extends enquiry statuses. Migrations 001–014 and the original assets are preserved. No new environment variables are required. The existing `BOOKING_SMTP_KEY`, `CONTACT_CONFIRMATION_SECRET` and `SECURITY_TOTP_KEY` enable managed SMTP, verification links and authenticator enrollment respectively.

## Verification

- TypeScript checking and the production build passed.
- All 94 unit and regression tests passed.
- All 43 database integration tests passed against a disposable MariaDB instance, including preservation of existing enquiry states, the managed email queue, recipient routing, bookings, 2FA and recovery codes.
- The built serverless smoke test passed with the standalone Express process disabled.
- Chromium checks covered desktop, laptop, tablet and mobile widths. Tests exercised motion reversal and reduced motion, review pause/resume, booking, email verification, the Enquiries panel, and 2FA setup and recovery sign-in.

Mail delivery was exercised with test transports. The production mailbox, hosted database and live deployment were outside the verification environment. The requested mobile-menu source was unavailable in the project files, so the included component follows the described appearance and navigation behavior.

## Source changes

The file list compares this release with the prior Vercel/TiDB checkpoint.

### Added

- `RELEASE_NOTES.md`
- `app/admin/enquiries.tsx`
- `app/contact/booking-confirmed/page.tsx`
- `app/contact/booking-receipt.tsx`
- `components/ui/animated-menu-bar.tsx`
- `public/scroll-reveal.js`
- `server/migrations/015_contact_email_and_enquiries.sql`

### Updated

- `.env.example`
- `README.md`
- `TIDB-SETUP.md`
- `VERCEL-DEPLOY.md`
- `app/about/about.css`
- `app/admin/admin.css`
- `app/admin/booking-email.tsx`
- `app/admin/content-workspace.tsx`
- `app/admin/dashboard.tsx`
- `app/admin/enquiry-email.tsx`
- `app/admin/operations.tsx`
- `app/admin/security-account.tsx`
- `app/contact/booking-form.tsx`
- `app/contact/booking-time-zone-picker.tsx`
- `app/contact/confirm-email/confirmation-view.tsx`
- `app/contact/confirm-email/confirmation.css`
- `app/detail-page.css`
- `app/hero-heading.css`
- `app/hero-heading.tsx`
- `app/public-motion.css`
- `app/public-navigation.tsx`
- `app/review-marquee.tsx`
- `app/reviews-view.tsx`
- `app/reviews.css`
- `app/service.css`
- `app/site-view.tsx`
- `app/tracking.tsx`
- `components/ui/gradient-card.tsx`
- `lib/contact-confirmation.ts`
- `lib/site.ts`
- `next.config.ts`
- `package-lock.json`
- `package.json`
- `public/interactions.js`
- `public/service-interactions.js`
- `server/admin-auth.ts`
- `server/app.ts`
- `server/booking-email-delivery.ts`
- `server/booking-email-settings.ts`
- `server/booking-messages.ts`
- `server/contact-confirmation.ts`
- `server/enquiry-email.ts`
- `server/security-operations.ts`
- `tests/integration/auth-protection.test.ts`
- `tests/integration/booking-email.test.ts`
- `tests/integration/booking.test.ts`
- `tests/integration/browser-server.ts`
- `tests/integration/serverless-smoke.ts`
- `tests/migrations.test.ts`

