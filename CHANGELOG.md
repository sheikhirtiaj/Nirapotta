# Changelog — Nirapotta Hybrid MVP

## Updated build

- Repositioned product as hybrid GPS + USSD + SMS: feature-phone safety remains GPS-free; smartphone GPS sharing is optional and permission-based.
- Added browser geolocation consent, periodic location updates, revocation/clear action, stale-location expiry and OpenStreetMap live safety map.
- Added Emergency SOS from the worker dashboard, USSD menu option 4 and inbound SMS keyword `SOS`.
- Added worker registration/profile updates and guardian/supervisor contact management with Bangladesh mobile-number and PIN validation.
- Added a shared demo dashboard password gate with signed HttpOnly session cookie; dashboard data/action and mock-report endpoints require login.
- Added production environment template and deployment/security checklist.
- Updated README, mentor demo guide and manual testing checklist.

## Verification

- `npm run typecheck` — passed.
- `npm run lint` — passed.
- Local mock server health check — passed.
- Mock API smoke checks for SMS, USSD, OTP, Subscription and CaaS — passed.
- Dashboard auth helper checks — passed.
- `npm run build` could not be completed in the Linux build container because the archive only included the Windows SWC binary and the Linux SWC download was blocked by unavailable registry DNS. Run `npm ci` and `npm run build` on the target Windows laptop before deployment.

## Not production-ready yet

The store remains in-memory, the shared password is demo-only, and no live Applink credentials/endpoints were present in the supplied archive. Production use still requires durable storage, individual role-based authentication, security/privacy hardening, approved Applink credentials, callback allowlisting and end-to-end live tests.

## Shift-to-Home Safety Network expansion

- Added encrypted local persistence for the demo state (`.data/nirapotta-state.enc`) using AES-256-GCM; worker Safe/Duress PINs are now stored as keyed HMAC hashes rather than plaintext.
- Added shift-end SMS prompts based on the worker's saved shift window in `Asia/Dhaka`, with explicit consent gating and a protected cron endpoint.
- Added pickup confirmation with optional assigned-vehicle-code matching and a mid-route checkpoint, available through dashboard controls, SMS and USSD option 5.
- Added supervisor escalation cases for SOS, Duress and overdue journeys, including OPEN → ACKNOWLEDGED → RESOLVED workflow and mandatory resolution notes.
- Added worker-submitted route incident reports and route/time-band risk aggregation. Cells with fewer than three reports are suppressed; raw descriptions and reporter identities are not returned to the dashboard.
- Added employer-level Duty-of-Care Subscription flow and separated OTP request from OTP verification for employer and worker subscriptions.
- Split CaaS Escort Pass into separate OTP generation and confirmation steps; OTP generation is not treated as a completed charge.
- Added OTP request throttling, updated SMS command documentation, demo steps and test checklist.
- Updated deployment notes to distinguish local encrypted persistence from a production-grade managed database.

## Verification status for this expansion

- Source-level implementation completed in this working copy.
- Dependency installation and full Next.js build/typecheck could not be run in this environment because npm registry DNS was unavailable during `npm ci`.
- Do not interpret the original verification section above as verification of these new changes. Run the updated `TESTING_GUIDE.md` on the target Windows machine after `npm ci`.

## Remaining production blockers

- The file-backed store is single-host prototype persistence only; use a managed database before real user data.
- Add individual employer/worker authentication, roles, consent records, production queue/scheduler and durable OTP rate limits.
- Obtain approved Applink credentials/endpoints and test live callbacks, SMS, USSD, OTP, Subscription and CaaS settlement.
- Define a staffed factory escalation protocol. Nirapotta records and tracks alerts; it does not dispatch emergency responders.

## 1.0.0 — AppQuest 2.0 final competition package

- Added Banglalink-inspired orange/magenta/plum dashboard theme and responsive web-app metadata.
- Added runtime public configuration, PWA manifest/icon and health endpoint.
- Added optional synthetic-data seeding for controlled demo deployments.
- Added GET/HEAD callback health responses while preserving POST event handlers.
- Added single-instance Docker deployment, persistent volume, Caddy HTTPS proxy and safety-sweep scheduler.
- Updated AppLink SMS keyword to `nirapod` to match the portal screenshot.
- Added eight-page AppQuest proposal and release checklist.
- Kept live carrier integration explicitly gated on AppLink approval, credentials and end-to-end tests.


## Multi-page Banglalink-inspired UI refresh — 18 December 2026

- Replaced the single crowded dashboard presentation with a persistent navigation shell and dedicated route pages.
- Added Overview, Workers, Worker Experience Preview, Journeys, SOS & Alerts, Community Safety, Employers, Live Map, Reports & Activity, AppLink Integration and Settings routes.
- Preserved the existing API actions, callback routes, data store, worker PIN verification, SMS/USSD simulator and escalation workflows.
- Refreshed the visual system to a warm light interface with Banglalink-inspired orange and magenta accents; this is not an official Banglalink brand asset or endorsement.
- Added responsive desktop sidebar and mobile horizontal navigation.
- Added dashboard priority-case snapshot, worker directory table, AppLink callback reference panel and platform settings summary.
- Clarified that `/worker` is an operator-controlled simulator and that the existing authentication is a shared operator password, not true multi-user RBAC.
- Updated PWA start URL, theme metadata and app icon.
- TypeScript/TSX syntax transpilation passed. Full Next.js build, browser-level functional test and live AppLink integration remain to be verified on the user's Windows machine.

## GPS reliability patch

- Added network-assisted geolocation before high-accuracy device GPS fallback.
- Extended location lookup timeouts and improved permission/unavailable/timeout guidance.
- Added a 30-second low-power refresh alongside `watchPosition()` so stationary devices can refresh their location timestamp.
- Kept the browser GPS watcher alive across Next.js page navigation; explicit Stop GPS Sharing and sign-out stop it.
- Stopped silently revoking GPS consent when location updates pause. Coordinates older than two minutes are removed from the live map while consent remains active.
- Added recent/stale status indicators to the worker GPS panel and live safety map.
- Left non-GPS application features and existing AppLink/SMS/USSD workflows unchanged.
