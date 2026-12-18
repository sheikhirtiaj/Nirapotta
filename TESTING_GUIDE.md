# Nirapotta — manual test checklist

Run `npm ci`, copy `.env.example` to `.env.local`, start `npm run mock:applink` in Terminal 1 and `npm run dev` in Terminal 2. Sign in at `http://localhost:3000` with the local demo password from `.env.local` (default `nirapotta-demo-2026`).

## Worker journey and checkpoints

- [ ] Dial `*213*99#`; confirm the root USSD menu includes option 5 for Pickup / Checkpoint.
- [ ] Select Start Journey and a route; confirm a trip appears and guardian/supervisor SMS requests are recorded.
- [ ] Confirm pickup for Fatema using `BL-204`; confirm a wrong code is rejected.
- [ ] Confirm the mid-route checkpoint; confirm it is rejected if pickup has not been confirmed.
- [ ] Start a journey and enter a seeded Safe PIN; confirm SAFE_ARRIVAL and a safe-arrival notification.
- [ ] Start a journey and enter the seeded Duress PIN; confirm the worker-facing confirmation remains calm and a DURESS escalation case is created.
- [ ] Trigger Emergency SOS; confirm an SOS escalation case and trusted-contact SMS requests.
- [ ] Trigger Dead-Man's Switch; confirm OVERDUE_ESCALATED and an OPEN supervisor case.
- [ ] Test SMS commands through the callback: `START`, `PICKUP BL-204`, `CHECK`, `SOS`, and `REPORT LIGHT | RMG Gate-3 -> Board Bazar | Poor lighting near the bus stop`.
- [ ] Test the USSD checkpoint flow using option 5, option 1, vehicle code, then option 2.

## Shift-end prompts

- [ ] Register a worker with a valid shift window and tick the explicit worker-consent checkbox.
- [ ] Confirm the worker appears with shift-end prompts enabled.
- [ ] Disable and re-enable prompts from the operations panel; confirm the consent confirmation is shown when enabling.
- [ ] For a controlled test, temporarily set a shift window ending within the next hour and run `GET /api/cron/safety-sweep` with the configured Bearer secret (or keep the authenticated dashboard open). Confirm one SMS prompt is requested after shift end and is not repeated for the same shift date.
- [ ] Confirm the prompt asks the worker to reply `START` or enter their Safe PIN; it does not automatically start a trip.

## Supervisor escalation desk

- [ ] Trigger a Duress, SOS or overdue event; confirm it appears as OPEN.
- [ ] Click **Acknowledge alert**; confirm status changes to ACKNOWLEDGED.
- [ ] Try resolving with fewer than five characters; confirm the action is disabled or rejected.
- [ ] Enter the action taken and resolve the case; confirm status changes to RESOLVED and the action appears in the event timeline.
- [ ] Confirm acknowledgement alone does not mark a case resolved.

## Community route intelligence

- [ ] Submit a report for poor lighting, harassment, unsafe transport, road obstruction or other concern.
- [ ] Confirm the dashboard lists category, route, severity and time bucket, but not reporter identity or free-text description.
- [ ] Submit one or two reports in the same route/time cell; confirm the risk value is suppressed as `<3`.
- [ ] Submit at least three reports in the same route/time cell; confirm a risk band appears.
- [ ] Confirm the UI states that the report matrix is not emergency dispatch and absence of reports does not prove a route is safe.

## Employer and Applink business flows

- [ ] Request employer OTP; confirm the OTP reference is kept server-side and the UI only shows that the code was requested.
- [ ] Enter mock OTP `123456` and activate the employer Duty-of-Care subscription; confirm the employer plan status updates.
- [ ] Cancel the employer subscription; confirm the local status changes only after the mock Applink call succeeds.
- [ ] Request worker Safety Plan OTP, then verify and activate; confirm two separate steps.
- [ ] Request the BDT 5 Escort Pass OTP, enter `123456`, and confirm payment; confirm the local mock ledger settles only after OTP confirmation. No real money is deducted.
- [ ] Confirm repeated OTP requests are rate-limited (one per minute, maximum five per hour per number in this prototype).
- [ ] Ping Applink API; confirm `/subscription/query-base` in the local report.
- [ ] Open `http://127.0.0.1:8089/__report`; verify request/response traces and confirm passwords are redacted.

## GPS consent and map

- [ ] Use localhost or HTTPS on a GPS-capable device.
- [ ] Select a test worker and click Enable GPS sharing.
- [ ] Grant browser location permission.
- [ ] Confirm coordinates/accuracy/update time appear and a marker is visible on the employer Live Safety Map.
- [ ] Click Stop GPS sharing; confirm the marker and stored location disappear.
- [ ] Confirm feature-phone USSD/SMS features remain available when GPS sharing is off.

## Persistence and authentication

- [ ] Create a worker or incident report; restart the local Next.js server; confirm the record remains.
- [ ] Confirm `.data/nirapotta-state.enc` is created and is not readable as plain JSON.
- [ ] Stop the server, change `NIRAPOTTA_DATA_ENCRYPTION_KEY`, restart and confirm the app refuses to overwrite or silently reset the encrypted data file. Restore the original key to continue.
- [ ] Confirm worker PINs and trusted contact numbers are not returned by `GET /api/dashboard`.
- [ ] Sign out; confirm dashboard APIs return 401 until login.

## Known production gaps

The encrypted file store is single-host prototype persistence, not a managed database. The shared dashboard password is a controlled demo gate, not individual role-based authentication. OTP throttling is in-process only. A production pilot still needs a managed database, distributed durable scheduler/queue, individual identity and access control, consent/retention controls, security testing and approved live Applink credentials.
