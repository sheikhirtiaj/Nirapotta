# Nirapotta — Worker Safety Network

**AppQuest 2.0 | Bangladesh | Responsive web application**

Nirapotta is a hybrid GPS + zero-GPS worker-safety concept for Bangladesh's RMG workforce and other shift workers. It combines shift-end prompts, SMS-first journey activation, pickup/checkpoint verification, Safe PIN, Silent Duress PIN, SOS, missed-check-in escalation, supervisor operations and privacy-preserving community route intelligence.

## What this project is

- A responsive, multi-page Next.js web application for employer/supervisor operations.
- A persistent left navigation on desktop and horizontally scrollable navigation on mobile.
- Separate workspaces for overview, workers, worker experience preview, journeys, alerts, community safety, employers, map, reports, AppLink integration and settings.
- The current authentication remains a single shared operator password gate. Separate worker/supervisor/admin accounts and true role-based authorization are not yet implemented.
- Worker access is designed around SMS-first feature-phone interactions; optional GPS is available only after browser permission.
- The worker experience page is an operator-controlled feature-phone/SMS simulator; it is not a separate worker login or native mobile app.
- This repository does not include a native Android/iOS app.
- The default configuration is a **mock demonstration**. It does not send real Banglalink SMS or collect real charges.

## Application routes

| Route | Purpose |
|---|---|
| `/dashboard` | Safety overview, KPIs and priority cases |
| `/workers` | Worker directory and registration |
| `/worker` | Operator-controlled worker channel simulator |
| `/journeys` | Journey simulator, pickup and checkpoint operations |
| `/alerts` | Supervisor escalation desk |
| `/community` | Route-safety reporting and aggregated risk matrix |
| `/employers` | Employer Duty-of-Care subscription workflow |
| `/map` | Consent-based GPS map |
| `/reports` | Safety event timeline and transaction history |
| `/integrations` | AppLink mode, request trace and callback paths |
| `/settings` | Privacy, configuration and operating boundaries |

## Key features in the current MVP

- Worker profiles, shift windows and trusted contacts.
- Consent-gated shift-end safety prompt.
- 30-minute transit journey with pickup and mid-route checkpoint.
- Safe PIN and silent Duress PIN.
- SOS and Dead-Man's Switch escalation cases.
- Supervisor acknowledgement and resolution notes.
- Optional GPS sharing with a live map.
- Community route-risk aggregation with small-cell suppression (`<3`).
- AppLink client wrappers and callbacks for SMS, Subscription, OTP, USSD and CaaS flows.

## Quick start — Windows PowerShell

Requirements: Node.js 22 LTS.

```powershell
npm ci
Copy-Item .env.example .env.local
```

Terminal 1:

```powershell
npm run mock:applink
```

Terminal 2:

```powershell
npm run dev -- -p 3001
```

Open `http://localhost:3001/dashboard`. The local-only demo password is stored in `.env.local` as `NIRAPOTTA_DASHBOARD_PASSWORD`. The mock OTP is `123456`; sample PINs are shown in the demo PIN reference panel.

## Deploy the competition demo

This build uses a persistent encrypted file store and must run as a single Node process on a host with persistent storage. **Do not deploy this file-backed version to Vercel/serverless ephemeral storage.** Use the included Docker Compose package on a VPS with a persistent Docker volume and Caddy HTTPS proxy.

See [`DEPLOYMENT_GUIDE.md`](DEPLOYMENT_GUIDE.md) for setup, environment variables, callback URLs and the transition checklist for live AppLink credentials.

```bash
cp .env.production.example .env.production
# Edit .env.production: domain + unique secrets; keep APPLINK_MODE=mock for demo

docker compose up -d --build
```

## AppLink portal configuration captured

Application ID `APP_019328` (portal display name `Nirapod`), SMS shortcode `21213`, keyword `nirapod`, SMS MO/MT enabled, Subscription Notification enabled, OTP-based subscription requests enabled, Subscription charging configured as BDT 1/day to the subscriber, free trial disabled, and revenue-share field showing 40%. These are portal settings only; live API credentials, outbound endpoints, commercial settlement and successful end-to-end transactions still require AppLink confirmation.

## Safety, privacy and deployment limitations

- Use synthetic data in the public competition demo.
- Never expose demo PINs or demo credentials to real workers.
- Keep `APPLINK_MODE=mock` until AppLink confirms approval and supplies production credentials/endpoints.
- The shared operator password is not individual role-based authentication.
- The encrypted file store is single-host only; one replica is required.
- SOS creates and tracks an escalation; it does not itself dispatch emergency services.
- Do not enable real charging until the commercial terms and settlement callback are confirmed.

## Competition submission

The AppQuest booklet requires an English eight-core-page proposal PDF, jury-accessible GitHub repository, a demo video of up to two minutes showing AppLink integration working, and the portal submission form. A deployed URL is optional but encouraged. The eighth proposal page is the **Blank Page Challenge**, which should communicate the team's distinctive edge. See the prepared proposal document delivered alongside this source package.

## Disclosure

The codebase includes a local mock AppLink server, third-party open-source packages (Next.js, React, Tailwind CSS, ESLint and TypeScript), OpenStreetMap tiles/attribution, and AI-assisted development. Review package licences and declare the exact tools/assets used by the team in the submission.
