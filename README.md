# Nirapotta — Zero-GPS Night-Shift Transit Safety

Nirapotta is an AppQuest 2.0 prototype for women working late shifts in Bangladesh. It is designed for workers who may have a basic feature phone and may not have mobile data or GPS access during their commute.

The prototype demonstrates a timed transit check-in, a Safe/Duress PIN flow, overdue escalation, an employer duty-of-care dashboard, and Applink service workflows.

> **Important demo disclosure:** the included local Applink mock server simulates API responses. It does not deliver real SMS/USSD messages and does not deduct real money. The SP account and application must be approved and production credentials issued before live integration.

## AppQuest classification

- **Theme 2:** Human Potential, Health & Society
- **Category 06:** Accessibility, Assistive Tech & Inclusion
- **Target users:** RMG workers, hospital nurses and other women working late shifts

## What is implemented in this prototype

### Worker experience

- USSD callback route for `*213*99#` and a feature-phone screen simulator.
- Start a 30-minute Transit Seal for a selected commute corridor.
- Send a guardian notification through the SMS client when a Transit Seal starts.
- Four-digit arrival PIN verification.
- Safe PIN: records a safe arrival and requests a guardian SMS.
- Silent Duress PIN: returns the same calm confirmation message as the Safe PIN while recording a critical event and requesting alerts to the guardian and supervisor.
- Dead-Man's Switch: overdue active trips are escalated by the timer sweep.
- A 5 BDT / 24-hour Late-Night Escort Pass charging flow.
- OTP + Subscription API workflow for activating or cancelling the Safety Plan.

### Employer experience

- Duty-of-care transit table with active, safe and escalated states.
- KPI cards for active seals, escalations, safe arrivals and demo revenue.
- Safety event timeline.
- CaaS transaction ledger.
- Outbound Applink mock request trace, including endpoint and response code.
- Reset button to restore seeded demo data for a repeatable presentation.

### Applink integration modules

The server-side client is in `src/lib/applink/` and uses environment variables for service endpoints. The callback handlers are in `src/lib/applink/callbacks-nextjs.ts` and are exposed at:

| Service | Callback / outbound route |
|---|---|
| SMS inbound (MO) | `/api/applink/sms/receive` |
| SMS delivery report | `/api/applink/sms/report` |
| USSD inbound | `/api/applink/ussd/receive` |
| Subscription notification | `/api/applink/subscription/notify` |
| CaaS charging notification | `/api/applink/caas/charging-notification` |
| Dashboard actions | `/api/dashboard` |

Outbound services configured in `.env.example`:

- SMS send
- USSD send
- Subscription register / unregister
- Subscription base query
- OTP request / verify
- CaaS OTP generation / verification

## Local setup — Windows PowerShell

Use Node.js 22 or later.

1. Extract the project ZIP.
2. Open PowerShell in the `Nirapotta` project folder.
3. Install dependencies:

   ```powershell
   npm ci
   ```

4. Create the local environment file:

   ```powershell
   Copy-Item .env.example .env.local
   ```

5. Open **Terminal 1** and start the mock Applink server. If your original Applink-as-a-skill mock server is already running on port 8089, stop it first or keep using that existing server instead; do not start two servers on the same port.

   ```powershell
   npm run mock:applink
   ```

   Keep this terminal running. It listens only on `127.0.0.1:8089`.

6. Open **Terminal 2** in the same project folder and start Next.js:

   ```powershell
   npm run dev
   ```

7. Open [http://localhost:3000](http://localhost:3000).

For macOS/Linux, use `cp .env.example .env.local` in step 4. The remaining commands are the same.

## Recommended mentor-demo sequence

1. Click **Ping Applink API**. The dashboard should show a successful subscriber-base query.
2. Click **Dial *213*99#**. The USSD callback is accepted and the outbound `/ussd/send` call appears in the API trace.
3. Select Fatema Akter and click **Start seal**. The transit table should show an active trip and the mock API trace should show `/sms/send`.
4. Open **local test PIN reference**. Enter Fatema's Duress PIN `9999`. The feature-phone confirmation is deliberately calm; the event timeline should show a critical silent-duress event.
5. Click **Reset demo data** if you want to repeat the PIN demonstration. Then start a seal and enter the Safe PIN `1234` to show a safe arrival.
6. Click **Trigger Dead-Man's Switch**. The trip should become overdue-escalated and the SMS mock should record an alert request.
7. Enter the mock OTP `123456` and click **Buy 5 BDT Escort Pass**. The local CaaS flow should show OTP generation (`P1003`), OTP verification (`S1000`) and a charged row in the demo ledger. No money is deducted.
8. Toggle the Safety Plan to show the OTP and Subscription calls.

Other seeded test PINs:

| Worker | Safe PIN | Silent Duress PIN |
|---|---:|---:|
| Fatema Akter | `1234` | `9999` |
| Nusrat Jahan | `2580` | `0000` |
| Sadia Islam | `4321` | `8888` |

These are demonstration credentials only. Do not reuse them for real workers.

## Mock server inspection

- Health: `http://127.0.0.1:8089/__health`
- Full redacted request report: `http://127.0.0.1:8089/__report`
- Clear the mock request report: `POST http://127.0.0.1:8089/__reset`

The mock server removes the Applink `password` field before storing request details.

## Production work still required

This is a hackathon prototype, not a production safety service. Before real users or live charges are enabled:

1. Obtain manual SP account activation and application approval from Applink.
2. Confirm USSD keyword/shortcode assignment and obtain the production endpoint details and credentials.
3. Set `APPLINK_MODE=live` and replace all localhost endpoints with the exact provisioned HTTPS endpoints.
4. Deploy the callback routes over HTTPS and configure the official Applink source IP allowlist in `APPLINK_SOURCE_IPS`.
5. Add authenticated employer access and role-based authorization to the dashboard and action API.
6. Replace the in-memory store with a durable database and a reliable background job/queue mechanism.
7. Hash PINs at rest, add rate limits and lockout rules, and complete a threat-model and privacy review.
8. Make OTP entry a real subscriber flow; never use the demo OTP in production.
9. Treat the CaaS charging notification as the authoritative settlement event. Do not activate a paid pass merely because OTP generation succeeded.
10. Add consent records, data-retention controls, monitoring, backups and incident procedures.

Webhook source checking is permissive in local development only. In production, callbacks are rejected until `APPLINK_SOURCE_IPS` is configured with the official source ranges.

## AppQuest submission reminders

The AppQuest 2.0 Delegate Booklet asks for an eight-core-page English proposal PDF, an accessible GitHub repository, a demo video up to two minutes in English showing the Applink integration, and the portal submission by **30 November 2026, 11:59 PM BST**. A deployed URL is optional but encouraged. Keep the same project through the finalist enhancement sprint.

The booklet also requires teams to declare code, ideas or assets created before the hackathon and disclose the use of AI tools and open-source libraries. Review their licences and include the appropriate disclosures in the proposal.
