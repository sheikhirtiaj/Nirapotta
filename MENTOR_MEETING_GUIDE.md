# Nirapotta — AppQuest 2.0 Mentor Session Guide

**Session format:** 10-minute team presentation + 5-minute mentor feedback. At least two team members should attend; join five minutes early and have the repository and working build open.

## Correct theme and category

- **Theme 2:** Human Potential, Health & Society
- **Category 06:** Accessibility, Assistive Tech & Inclusion

## 10-minute presentation outline

### 0:00–1:15 — The problem

Women working night shifts in RMG factories, hospitals and other workplaces may travel home late at night. Many use basic phones or have limited mobile data. GPS-based safety apps can be unavailable, battery-intensive or unsuitable for these users. Nirapotta focuses on a low-data, feature-phone-friendly check-in flow.

### 1:15–2:15 — The solution

Nirapotta creates a timed Transit Seal. The worker starts a journey window using USSD or SMS. A guardian is notified. On arrival, the worker enters a four-digit PIN. A Safe PIN closes the trip normally. A Silent Duress PIN shows the same calm confirmation while silently requesting alerts to the guardian and supervisor. If the worker does not check in before the timer expires, the Dead-Man's Switch escalates the event.

### 2:15–3:00 — Theme, category and zero-GPS design

We selected Theme 2, Human Potential, Health & Society, and Category 06, Accessibility, Assistive Tech & Inclusion. The product does not require GPS or mobile data for the core check-in concept. It uses a mobile network's USSD and SMS capabilities.

### 3:00–7:30 — Live demonstration

Recommended order:

1. Ping Applink API.
2. Dial `*213*99#` to demonstrate the inbound USSD callback and outbound USSD menu request.
3. Start a Transit Seal and show the guardian SMS request in the API trace.
4. Enter Fatema's Duress PIN `9999`. Point out that the worker-facing message remains calm while the employer event timeline shows a critical alert.
5. Trigger the Dead-Man's Switch and show the overdue escalation.
6. Enter OTP `123456` and buy the 5 BDT Escort Pass. Show the CaaS two-step flow and ledger.
7. Briefly show the Subscription API toggle.

**Be transparent:** this meeting build uses a local mock server. It proves the application flow and request/response handling, but it does not send real SMS/USSD messages or deduct real money.

### 7:30–8:45 — Business model

- **B2B:** Employer duty-of-care plan proposed at BDT 1 per worker per day (approximately BDT 30 per month), subject to employer agreement and final pricing validation.
- **B2C:** Optional 24-hour Late-Night Escort Pass proposed at BDT 5, using Applink CaaS.
- **Distribution:** Start with RMG factories and hospitals through HR/admin partnerships, worker orientation and shift supervisors.

### 8:45–10:00 — Current status and blockers

Built: Next.js dashboard, worker feature-phone simulator, in-memory safety ledger, transit start/check-in, Safe/Duress handling, overdue escalation, callback routes, server-side Applink client, local mock server and request trace.

Not yet production-ready: persistent storage, employer authentication, hardened PIN storage, rate limiting, durable webhook processing, HTTPS deployment and live Applink credentials.

Current external blocker: the SP account is awaiting manual Applink activation. The application portal's draft/approval actions have been failing while that activation is pending. USSD keyword assignment also needs confirmation.

## Questions to ask the mentors

1. Can you help confirm the SP account activation status and the exact next step to unblock application approval?
2. What is the correct process to obtain an available USSD keyword/shortcode if the requested short codes appear occupied?
3. Which production callback URLs and source IP ranges should we configure, and is there a recommended webhook security mechanism?
4. For CaaS, should the Escort Pass be activated only after the charging notification callback, and what exact settlement fields should we reconcile?
5. Is the proposed daily BDT 1 employer subscription and BDT 5 one-day pass commercially and technically suitable for this use case?
6. What minimum security, consent and data-retention requirements should we satisfy before a pilot with real workers?

## Honest status statement to use

"The end-to-end product flow is implemented and is currently demonstrated against a local Applink-compatible mock server. Our SP account is still awaiting manual activation, so we have not claimed live production API access. We need your guidance on account approval, USSD keyword assignment and the production callback requirements."

## Final submission checklist

- Eight core pages in the English proposal PDF.
- Public GitHub repository accessible to the jury.
- English demo video, maximum two minutes, showing the Applink integration working.
- Portal submission completed before 30 November 2026, 11:59 PM BST.
- Declare earlier code/assets and disclose AI/open-source usage.
- Keep a deployed URL available if possible; it is optional but encouraged.
