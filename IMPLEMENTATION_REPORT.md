# Nirapotta — final source audit and release report

## Release classification

This source is a **deployable single-instance competition demonstration web app**, not a certified production emergency-response service. The interface is a responsive Next.js web operations console. Worker-facing journeys are SMS-first; the feature-phone simulator demonstrates the callback flow. Optional GPS sharing is available to smartphone users only after browser permission. No native Android/iOS app is included or required by the AppQuest booklet.

## Application functionality present in the supplied source

### Worker safety
- Worker profiles and trusted contacts.
- Consent-gated shift-end SMS prompt.
- SMS/USSD journey activation flow.
- Pickup and mid-route checkpoint verification.
- Safe PIN and Silent Duress PIN (stored as keyed hashes).
- SOS and missed-check-in escalation cases.
- Optional consent-based GPS sharing.

### Employer / supervisor operations
- Worker and shift configuration.
- Active journey and checkpoint monitoring.
- OPEN / ACKNOWLEDGED / RESOLVED escalation workflow.
- Resolution note and event history.

### Community route intelligence
- Worker-submitted safety reports.
- Route and time-band aggregation.
- Small groups below three reports are suppressed.
- Shared dashboard avoids exposing reporter phone numbers and raw report descriptions.

### AppLink integration architecture
- Outbound client wrappers for SMS, USSD, Subscription, OTP and CaaS.
- Callback handlers for SMS receive, SMS delivery report, USSD receive, Subscription notification and CaaS charging notification.
- Callback POST handlers retain event processing; GET/HEAD health responses were added for portal URL probes.
- Mock AppLink server is available for controlled demonstration only.

## Changes in this final package

1. Reworked the dashboard surfaces and accents to a Banglalink-inspired orange/magenta/plum palette. This is a palette inspiration, not an official Banglalink brand asset or endorsement.
2. Updated copy to describe the product as a responsive operations web app and to distinguish SMS-first worker interaction from the employer dashboard.
3. Removed the local demo password from the login screen; deployment must set a private operator password.
4. Added a runtime public-config endpoint so the UI reflects mock/live mode and application ID from runtime environment values.
5. Added a production-only seed-data switch. Local development seeds sample records; production seeds them only when `NIRAPOTTA_SEED_DEMO_DATA=true` is explicitly set.
6. Added a PWA manifest and app icon for installable-web-app metadata. This does not turn the project into a native mobile app or provide offline-first behavior.
7. Added `/api/health` for hosting health checks.
8. Added Dockerfile, Docker Compose, Caddy HTTPS proxy, persistent encrypted-data volume and a 60-second safety-sweep scheduler service.
9. Removed the Vercel deployment configuration because the current encrypted file store is not safe on ephemeral/serverless storage.
10. Removed experimental Next.js cache-component flags that were not needed for the Node.js route-handler deployment.
11. Updated local SMS keyword to match the AppLink portal screenshot: `nirapod`.
12. In mock mode, public callback routes can be exercised by the deployed simulator. Live mode fails closed until official AppLink callback source IPs are configured.

## AppLink portal details captured from screenshots

- Portal application display name: `Nirapod`.
- Application ID: `APP_019328`.
- SMS shortcode: `21213`.
- SMS keyword: `nirapod`.
- Mobile-originated and mobile-terminated SMS enabled.
- SMS receiving callback configured.
- Subscription notification enabled.
- OTP-based subscription requests enabled.
- Subscription via USSD disabled.
- Subscriber charging enabled: daily BDT 1.00; free trial disabled.
- Revenue-share field displays 40%; settlement interpretation needs AppLink confirmation.
- Allowed-host field contains `0.0.0.0` and a temporary ngrok-observed address. Confirm the correct static egress/allowed-host value with AppLink before production.

These portal settings do not prove live API credentials, successful carrier delivery or a completed charging settlement. The AppLink approval state and production credentials must be confirmed with AppLink support.

## Validation performed in this environment

- Unpacked and inspected the supplied 90-file project ZIP.
- Confirmed 25 TypeScript/TSX source files transpile without syntax diagnostics using the installed TypeScript transpiler.
- `npm ci` could not complete in this environment because package installation timed out; the working `node_modules` directory is incomplete.
- Full `npm run typecheck`, ESLint and Next.js production build could not be completed because Next.js and several type packages are absent from the partial install.
- Docker is not installed in this environment, so the image and Compose stack were not executed here.

**Before publishing:** On a machine with registry access and Docker, run `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, and `docker compose up -d --build`. Do not describe the build as fully tested until these checks pass.

## Not yet production-pilot ready

- One shared operator password, not individual employer/supervisor/worker authentication or role-based authorization.
- Encrypted local file store, not a managed database with migrations, point-in-time recovery or multi-instance consistency.
- In-memory callback job processing and duplicate suppression, not a durable queue/idempotency store.
- No full worker identity proofing, secure PIN recovery, consent ledger, data retention/deletion policy or formal security review.
- CaaS flow is a prototype until the service is enabled and settlement callbacks are tested.
- SOS creates and tracks an alert; it does not dispatch emergency services. A staffed factory response protocol is required.

The correct public description for this submission is: **“Nirapotta is a deployable, single-host competition demonstration web app with an AppLink integration architecture; live carrier integration remains subject to AppLink approval, credentials, provisioned endpoints and end-to-end testing.”**


## Multi-page UI refresh (18 December 2026)

The interface has been reorganized into dedicated Next.js routes:
`/dashboard`, `/workers`, `/worker`, `/journeys`, `/alerts`, `/community`, `/employers`, `/map`, `/reports`, `/integrations`, and `/settings`.

The desktop layout uses a persistent left navigation and the mobile layout uses horizontally scrollable navigation. The design uses warm white / pale peach surfaces with orange and magenta accents inspired by Banglalink's digital brand direction. It does not use Banglalink's official logo or imply endorsement.

Existing API handlers and safety operations are retained. The `/worker` page is an operator-controlled feature-phone/SMS simulator, not a separate worker login. Authentication remains one shared operator password; role-based accounts and authorization are future work and must not be claimed as implemented.

Validation in this environment: all TypeScript/TSX source files passed TypeScript `transpileModule` syntax transpilation. `npm ci` timed out in this environment, so a complete Next.js typecheck, lint and production build could not be executed here. Run those checks on the Windows machine after extracting the package.
