# Nirapotta — release checklist for AppQuest 2.0

## Before deployment
- [ ] Confirm the Team Lead's registered email has sent the AppLink SP-account approval request and application-approval request.
- [ ] Confirm AppLink has approved both the SP account and API application; account/app creation alone is not approval.
- [ ] Keep `APPLINK_MODE=mock` until production credentials and outbound API URLs are received.
- [ ] Obtain the correct static host egress IP and official AppLink callback source IPs; do not treat a temporary ngrok request IP as static.
- [ ] Generate unique secrets and put them only in `.env.production` on the VPS.
- [ ] Set the real domain in `NIRAPOTTA_DOMAIN` and point DNS to the VPS.
- [ ] Set `NIRAPOTTA_SEED_DEMO_DATA=true` only for the synthetic competition demonstration.

## Build and deploy
- [ ] Run `npm ci`.
- [ ] Run `npm run typecheck`.
- [ ] Run `npm run lint`.
- [ ] Run `npm run build`.
- [ ] Run `docker compose up -d --build` on the VPS.
- [ ] Check `docker compose ps` and logs for app, safety-cron and Caddy.
- [ ] Confirm `https://YOUR_DOMAIN/api/health` returns `ok: true`.
- [ ] Confirm HTTPS is valid and the app login works.
- [ ] Confirm the header says `MOCK PROVIDER · DEMO` if mock mode is active.
- [ ] Test worker journey, pickup, checkpoint, safe PIN, duress PIN, SOS and supervisor acknowledgement using synthetic records.
- [ ] Test community reports and `<3` privacy suppression.
- [ ] Confirm the mock trace is explicitly labelled mock; do not show it as live carrier delivery.

## Submission package
- [ ] Fill in team name, track, member names, Team Lead and university/organization in the proposal.
- [ ] Verify the eight core pages in English and retain the Blank Page Challenge as page 8.
- [ ] Add public GitHub repository URL and test jury access.
- [ ] Record an English demo video of no more than two minutes.
- [ ] The video must show a genuine AppLink integration working. If only mock mode is available, disclose that and urgently obtain organizer guidance; the booklet says mock-only is not enough for eligibility.
- [ ] Add the deployed URL if available.
- [ ] Disclose earlier code/ideas/assets and AI/open-source tools used.
- [ ] Complete the portal form and verify the final uploaded entry.

## Do not claim
- [ ] Do not claim a live Banglalink SMS delivery if only the mock server was used.
- [ ] Do not claim CaaS money movement without a confirmed settlement callback.
- [ ] Do not call the current single-password/file-store MVP production-pilot ready.
- [ ] Do not describe the feature-phone simulator as a live USSD session unless AppLink has provisioned and tested USSD.
