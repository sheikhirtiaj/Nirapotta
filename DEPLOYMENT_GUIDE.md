# Nirapotta — final competition deployment guide

## What this build is

Nirapotta is a **responsive web application**: a protected employer/supervisor operations console, with SMS-first worker workflows and an optional consent-based GPS map for smartphone users. The feature-phone panel in the web console is a simulator for the SMS/USSD journey. This repository does not contain a native Android or iOS application, and the booklet does not require separate native mobile apps.

This release is packaged for a **single-instance Docker deployment on a VPS with a persistent volume**. It is suitable for a hosted competition demonstration using synthetic records and a local AppLink mock. It is **not a certified or production-pilot emergency response service**. Do not onboard real workers or send real charges in mock mode.

## Architecture

- Next.js 16 / React 19 server-rendered web app.
- Node.js 22 runtime.
- Encrypted AES-256-GCM local state file at `/app/data/nirapotta-state.enc`.
- Docker named volume `nirapotta-data` for persistence across container restarts.
- Caddy reverse proxy for HTTPS certificates and TLS termination.
- A small scheduler container calls the protected safety-sweep endpoint every 60 seconds.
- In mock mode, the local AppLink mock server runs inside the same application container and is reachable only on loopback.

**Do not scale this deployment horizontally.** The current store and duplicate/job state are single-process/single-host. Do not deploy this file-backed build to Vercel or another ephemeral/serverless filesystem host.

## AppLink configuration captured from the portal

The screenshots supplied for AppLink application `APP_019328` (portal display name `Nirapod`) show:

| Portal field | Captured value |
|---|---|
| SMS shortcode | `21213` |
| SMS keyword | `nirapod` |
| Mobile-originated SMS | Enabled |
| Mobile-terminated SMS | Enabled |
| Message receiving callback | `/api/applink/sms/receive` |
| SMS limit | 5 messages/second; 20,000/day |
| Subscription notification | Enabled |
| OTP-based subscription requests | Enabled |
| Subscription through USSD | Disabled |
| Maximum broadcast messages/day | 9,999 |
| Subscription charging | Enabled |
| Charged party | Subscriber |
| Frequency / amount | Daily / BDT 1.00 |
| Free trial | Disabled |
| Revenue share field | 40% (commercial allocation needs AppLink confirmation) |
| Allowed host field | `0.0.0.0` plus one temporary ngrok-observed address |
| Whitelisted number | One MSISDN is configured (masked here for privacy) |

The second allowed-host value shown in the screenshot was also visible as the source IP in an ngrok test inspector. It is not proven to be a permanent hosting egress IP. Ask AppLink which address belongs in the Allowed Host field and obtain the official AppLink callback source IPs separately.

The subscription amount configured in the portal is **BDT 1 per subscriber per day**. Do not describe this as an employer-paid per-worker plan unless AppLink confirms that commercial arrangement. The 40% revenue-share field is recorded as shown; who receives which share and how settlement works must be confirmed in writing.

## Local Windows PowerShell run

1. Install Node.js 22 LTS.
2. Extract the project ZIP and open PowerShell in the project directory.
3. Install packages:

   ```powershell
   npm ci
   ```

4. Create local settings:

   ```powershell
   Copy-Item .env.example .env.local
   ```

5. Start the local AppLink mock in Terminal 1:

   ```powershell
   npm run mock:applink
   ```

6. Start the web app in Terminal 2:

   ```powershell
   npm run dev -- -p 3001
   ```

7. Open `http://localhost:3001`.

The local demo password in `.env.example` is only for local development. Change it before exposing the app to any network.

## VPS deployment (recommended for the competition URL)

Requirements:

- A Linux VPS with Docker Engine and the Docker Compose plugin.
- A domain name with an A record pointing to the VPS public IP.
- TCP ports 80 and 443 open in the VPS firewall.
- At least 2 GB RAM; 4 GB is preferable for building the Next.js image.

1. Copy the project folder to the VPS (or clone the public GitHub repository).
2. Create the deployment environment file:

   ```bash
   cp .env.production.example .env.production
   nano .env.production
   ```

3. Set `NIRAPOTTA_DOMAIN` to your real domain. Replace every `CHANGE_ME` secret with a different random value. Keep `APPLINK_MODE=mock` for the jury demonstration until AppLink issues live credentials and API endpoints.
4. Build and start:

   ```bash
   docker compose up -d --build
   ```

5. Check service status and logs:

   ```bash
   docker compose ps
   docker compose logs -f app
   docker compose logs -f safety-cron
   docker compose logs -f caddy
   ```

6. Verify health:

   ```bash
   curl https://YOUR_DOMAIN/api/health
   ```

7. Open `https://YOUR_DOMAIN`. Sign in using the private password in `.env.production`.
8. Press **Ping AppLink API**. In mock mode, the interface must clearly show `MOCK PROVIDER · DEMO`; the mock is not carrier delivery.

Caddy obtains and renews HTTPS certificates automatically after DNS and firewall are correct. Do not publish the raw port 3000 directly; use the HTTPS domain for the public app and callback URLs.

### Generate secrets on Windows PowerShell

Run this four times to create separate values:

```powershell
-join ((1..48 | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) }))
```

Use different outputs for `NIRAPOTTA_DASHBOARD_PASSWORD`, `NIRAPOTTA_SESSION_SECRET`, `NIRAPOTTA_DATA_ENCRYPTION_KEY`, `NIRAPOTTA_PIN_PEPPER`, and `NIRAPOTTA_CRON_SECRET`. Do not send these secrets in email or chat.

### Persistent data warning

The named Docker volume keeps the encrypted state file across container rebuilds. `docker compose down` keeps the volume. **Do not run `docker compose down -v` unless you intentionally want to delete the stored demo records.** Back up the volume and the encryption key together; losing the key makes the encrypted data unrecoverable.

## Public callback URLs after deployment

Replace `YOUR_DOMAIN` with the actual HTTPS domain. Configure only the callback services AppLink has approved and provisioned:

- SMS receiving: `https://YOUR_DOMAIN/api/applink/sms/receive`
- SMS delivery report: `https://YOUR_DOMAIN/api/applink/sms/report`
- Subscription notification: `https://YOUR_DOMAIN/api/applink/subscription/notify`
- USSD receive (only if AppLink provisions it): `https://YOUR_DOMAIN/api/applink/ussd/receive`
- CaaS charging notification (only if provisioned): `https://YOUR_DOMAIN/api/applink/caas/charging-notification`

The GET/HEAD responses are lightweight URL health responses. Actual AppLink event payloads must arrive by POST. AppLink must confirm its validation contract and callback source IPs. The current ngrok hostname is temporary and must not be used as the final public callback domain.

## Switch from mock to live AppLink

Only do this after **both the SP account and API application are approved** and AppLink provides production credentials and exact outbound API URLs.

1. Back up the data volume.
2. Set `APPLINK_MODE=live`.
3. Set `APPLINK_APP_ID=APP_019328` only after AppLink confirms this is the live application ID.
4. Set `APPLINK_PASSWORD` to the credential supplied by AppLink.
5. Replace all outbound `APPLINK_*_URL` values with the exact provisioned API URLs from AppLink. Callback URLs are not outbound API URLs; do not guess them.
6. Set `APPLINK_SOURCE_IPS` to the official callback source IP ranges supplied by AppLink.
7. Set `NIRAPOTTA_SEED_DEMO_DATA=false`. For a clean live environment, use a new/empty data volume after backing up the demo volume.
8. Remove demo OTP values; the UI only auto-fills `123456` in mock mode.
9. Rebuild and restart: `docker compose up -d --build`.
10. Test one controlled SMS receive/send and subscription lifecycle with an explicitly consented test SIM. Do not test charging against a real subscriber without written commercial approval and a clear opt-in.

If the AppLink API app is created but not approved, or if production credentials/endpoints have not been issued, keep mock mode and describe the integration as **configured in the portal / awaiting live provisioning**, not live.

## Current limitations before a real worker pilot

1. Authentication is one protected operations-console password, not individual worker/employer/supervisor identities or role-based access control.
2. Data uses an encrypted single-host file, not a managed database with migrations, point-in-time recovery or multi-instance consistency.
3. Callback jobs and duplicate suppression are in-memory; production needs a durable queue and idempotency store.
4. The scheduler calls a safety sweep every minute, but alert delivery and escalation require a staffed factory response roster and verified delivery receipts.
5. GPS is optional and browser-permission based. Consent records, retention/deletion controls and strict role-based location access need a production policy.
6. The app records and routes SOS/Duress/overdue alerts; it does not dispatch police, ambulances or physical escorts.
7. CaaS/escort pass is a prototype flow. Do not charge real money until AppLink enables it and settlement callbacks are verified.
8. SMS/Subscription/OTP portal settings are not proof of a successful live transaction. The demo mode simulates all outbound carrier services.

This package is a deployable, single-host **competition demonstration web app**. A real RMG workforce pilot requires the controls above plus security review and operational agreements.
