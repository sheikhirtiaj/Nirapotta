# Nirapotta — AppQuest 2.0 Project & Demo Guide

## Product definition

Nirapotta is a **Shift-to-Home Safety Network** for women working late shifts in Bangladesh. It connects workers, trusted guardians, factory supervisors and employers across the complete journey from shift-end to safe arrival.

Feature-phone users can access the core service through USSD and SMS without mobile data. Smartphone users may optionally share GPS after granting browser permission. GPS is an enhancement, never a condition for using Nirapotta.

**AppQuest classification:** Theme 2 — Human Potential, Health & Society; Category 06 — Accessibility, Assistive Tech & Inclusion.

## The four product pillars

### A. Worker safety

1. Shift-end SMS prompt based on the worker's saved shift window; enabled only after the employer records worker consent.
2. Worker starts the safety journey by replying `START` or using USSD.
3. Pickup confirmation; if an assigned vehicle code is configured, the code must match.
4. Mid-route checkpoint through SMS `CHECK` or USSD option 5.
5. Safe arrival through a private PIN.
6. Silent Duress PIN: same calm worker-facing response as Safe PIN, but a covert alert is opened.
7. Emergency SOS and Dead-Man's Switch.
8. Optional consent-based smartphone GPS; stop sharing revokes the location.

### B. Employer safety operations

- Worker registration, workplace/unit, shift window, guardian and supervisor contacts.
- Optional assigned vehicle code and worker consent for shift-end prompts.
- Active journey and checkpoint monitoring.
- Supervisor escalation desk with OPEN → ACKNOWLEDGED → RESOLVED states.
- The supervisor acknowledges an alert, contacts or assists the worker, then records the action and resolves the case. Acknowledgement alone does not resolve an incident.
- Event history and optional live GPS map.

### C. Community route intelligence

- Worker reports for poor lighting, harassment, unsafe transport, road obstruction and other route concerns.
- Aggregation by route and Bangladesh time band (Evening, Night, Early Morning, Daytime).
- Cells with fewer than three reports are suppressed to reduce the risk of identifying individual reporters.
- Shared dashboard does not return the free-text report description or reporter identity.
- Route intelligence is not emergency dispatch and no report does not mean a route is safe.

### D. Banglalink / Applink integration

- **USSD:** journey start, arrival PIN and pickup/checkpoint menu.
- **SMS:** shift prompts, journey commands, pickup, checkpoint, SOS and route reports.
- **OTP + Subscription:** separate OTP request and verification for worker and employer subscriptions.
- **CaaS:** optional BDT 5 / 24-hour Escort Pass. OTP generation and OTP verification are separate; the pass activates only after settlement is confirmed by the charging notification in live mode.

## Supervisor escalation — plain-language explanation

A supervisor escalation is a tracked responsibility, not just an SMS alert. For example, if a worker misses a check-in, the case appears as OPEN. The supervisor presses **Acknowledge alert**, contacts the worker or arranges assistance, records the action taken, and presses **Resolve case** once safety is confirmed. The case and action note remain in the event history.

Nirapotta does not itself dispatch police, an ambulance or a physical escort. That depends on the factory's response protocol and external emergency services.

## Business model

- Employer Duty-of-Care Plan: proposed BDT 1 per covered worker per day.
- Optional Escort Pass: proposed BDT 5 for 24 hours, subject to Applink CaaS provisioning and settlement.
- Essential SOS and emergency access should remain free to workers.
- The prototype activates an Applink Subscription on the employer billing number. Per-worker invoicing and final commercial terms need agreement with Banglalink; a production invoicing engine is not included.

## Local run instructions

1. Extract the ZIP and open PowerShell in the project folder.
2. Run `npm ci`.
3. Create `.env.local` from `.env.example`: `Copy-Item .env.example .env.local`.
4. Terminal 1: `npm run mock:applink`.
5. Terminal 2: `npm run dev`.
6. Open `http://localhost:3000`.
7. Local demo dashboard password: `nirapotta-demo-2026` unless changed in `.env.local`.

The encrypted demo state is stored in `.data/nirapotta-state.enc`. Keep `NIRAPOTTA_DATA_ENCRYPTION_KEY` safe; losing it makes the local data unreadable. The local file store is single-host demo persistence only, not a production database.

## Recommended 10-minute demo order

1. **Problem and positioning (45 sec):** Nirapotta covers the full shift-to-home journey, not just SOS.
2. **Applink health and worker selection (45 sec):** ping the mock API and show a worker profile, shift window and assigned vehicle code.
3. **Feature-phone journey (1.5 min):** dial `*213*99#`, start a journey, confirm pickup with `BL-204`, and confirm a mid-route checkpoint.
4. **Safe / Duress distinction (1 min):** show Safe PIN and then Duress PIN in separate journeys; both show a calm response to the worker, but Duress creates a supervisor case.
5. **Supervisor escalation (1.5 min):** trigger Dead-Man's Switch, acknowledge the case, record an action note and resolve it.
6. **Community route intelligence (1 min):** submit three reports for one route/time band; show that cells with fewer than three reports are suppressed.
7. **Employer subscription (1 min):** request OTP, enter mock OTP `123456`, activate the Duty-of-Care plan.
8. **CaaS (45 sec):** request Escort Pass OTP, enter `123456`, confirm the local mock charge; no real money is deducted.
9. **Optional GPS (45 sec):** grant browser permission, show the map and stop sharing.
10. **Commercial/production honesty (45 sec):** explain employer-funded model and remaining live Applink/managed database requirements.

## Demo PINs — seeded test data only

| Worker | Safe PIN | Silent Duress PIN | Vehicle code |
|---|---:|---:|---|
| Fatema Akter | `1234` | `9999` | `BL-204` |
| Nusrat Jahan | `2580` | `0000` | `HN-118` |
| Sadia Islam | `4321` | `8888` | `BL-317` |

Never use these demo PINs or vehicle codes for real workers.

## Important honesty / integration status

The supplied `.env.example` uses local mock service URLs at `127.0.0.1`. The mock proves local request/response flow only; it does not deliver carrier SMS, establish a real carrier USSD session or deduct airtime. Live service requires an activated Applink SP account, approved application, exact provisioned endpoints and production credentials.

For SMS commands, set `APPLINK_SMS_KEYWORD` to the exact provisioned inbound keyword. Ask Applink to confirm the USSD keyword, callback formats, official source IP ranges/signature requirements and CaaS settlement fields.

## Remaining production requirements

- Replace the local encrypted file store with a managed encrypted database and migrations.
- Add individual employer/worker identities, role-based access and secure authentication.
- Add durable distributed scheduling/queues for shift prompts and Dead-Man's Switch.
- Add production PIN attempt lockouts, worker enrolment/identity verification and account recovery.
- Protect precise GPS and trusted contacts with strict access control, consent, retention and deletion controls.
- Configure HTTPS callback URLs and official Applink source allowlisting/authentication.
- Test live SMS, USSD, OTP, Subscription and CaaS end-to-end before any real worker pilot.
- Define a staffed factory escalation protocol and emergency response contacts.

## Questions for mentors

1. What is the current status of the SP account and application approval?
2. Which USSD shortcode and keyword will be provisioned for the live service?
3. What exact production endpoint URLs and credentials will be issued after approval?
4. Which official source IPs/signature method must secure callbacks?
5. What callback fields determine final CaaS settlement and Escort Pass activation?
6. What security and privacy requirements must be completed before a controlled pilot?

## Submission reminders

The AppQuest Delegate Booklet requests an eight-core-page English proposal, a public GitHub repository, a demo video up to two minutes in English showing Applink integration, and portal submission by 30 November 2026, 11:59 PM BST. Declare pre-existing code/assets and disclose AI/open-source usage.
