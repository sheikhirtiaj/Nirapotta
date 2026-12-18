# Nirapotta — AppQuest 2.0 demo video plan (maximum 2 minutes)

## Important: choose the truthful recording path

**Path A — live AppLink test completed:** Use this only after AppLink has issued the production/test credentials and the actual carrier SMS test succeeds. Do not show passwords, API secrets, full phone numbers or subscriber details.

**Path B — only local mock is available:** Record the same product flow but visibly label the AppLink response as `LOCAL MOCK / SIMULATED`. Say that live carrier provisioning is pending. This is honest, but may not satisfy a requirement for working live AppLink integration.

## Path A — 1:50 live integration script

| Time | Screen / action | Narration |
|---|---|---|
| 0:00–0:08 | Title card: Nirapotta — Worker Safety Network | “Nirapotta is an SMS-first worker safety platform for shift workers, designed to work even when a worker has no mobile data or smartphone.” |
| 0:08–0:22 | Open `/dashboard`; briefly show active journeys and alert queue | “The operations console gives supervisors a clear view of journeys, check-ins and incidents that need a human response.” |
| 0:22–0:38 | Open AppLink portal; show app name, shortcode 21213 and keyword `nirapod`. Hide credentials and personal data. | “Nirapotta is configured as an AppLink application. The SMS channel connects feature-phone users to the safety workflow.” |
| 0:38–1:00 | From an enrolled test SIM, send `nirapod START` to the approved shortcode. Show the real inbound SMS and the callback arriving at `/api/applink/sms/receive`. | “A worker starts a 30-minute journey by SMS. AppLink delivers the message to Nirapotta, which creates the journey and returns a confirmation.” |
| 1:00–1:18 | Send `nirapod PICKUP BUS-12`, then `nirapod CHECK`; show the worker journey/checkpoint update. | “Pickup and mid-route check-ins update the journey without requiring a smartphone app or mobile data.” |
| 1:18–1:35 | Send `nirapod SOS` from the test SIM; show the real SMS callback, resulting alert in `/alerts`. | “If the worker needs help, SOS creates an escalation for the responsible supervisor.” |
| 1:35–1:48 | Supervisor acknowledges alert; show SMS delivery report or AppLink transaction evidence. | “The supervisor acknowledges the case and records the response. The callback and delivery evidence make the flow auditable.” |
| 1:48–1:55 | End card with project name and repository URL | “Nirapotta turns ordinary connectivity into a more accountable safety journey.” |

### Live recording prerequisites
- AppLink confirms the app and service are approved for test/production use.
- Credentials and exact outbound API URLs are configured privately on the server.
- The callback hostname is public HTTPS and accepted by AppLink.
- AppLink's official callback source IPs are allowlisted in `APPLINK_SOURCE_IPS`.
- A consented test MSISDN is enrolled as a Nirapotta worker.
- SMS receive, outbound reply, delivery report and SOS workflow are verified.
- Keep subscription charging disabled for the demo unless AppLink has explicitly approved a controlled charge test.

## Path B — 1:50 mock/sandbox script

| Time | Screen / action | Narration |
|---|---|---|
| 0:00–0:08 | Title card | “Nirapotta is an SMS-first worker safety platform for shift workers.” |
| 0:08–0:25 | Dashboard | “Supervisors can monitor journeys, check-ins and emergency cases from one operations console.” |
| 0:25–0:42 | Worker experience preview; show `START`, pickup and checkpoint simulation | “The worker workflow supports journey activation, pickup confirmation, mid-route check-in and safe-arrival confirmation.” |
| 0:42–1:05 | AppLink integration page; visibly show `MOCK PROVIDER · DEMO`; trigger a test SMS/API request | “The AppLink adapter is connected to a local mock provider for this prototype demonstration. It simulates AppLink-style API responses; this is not a live carrier transaction.” |
| 1:05–1:25 | Open `http://127.0.0.1:8089/__report`; show request, endpoint and synthetic `S1000` response | “The request trace records the service call and response, allowing us to validate the integration flow before production credentials are provisioned.” |
| 1:25–1:43 | Show `/alerts`; acknowledge a demo SOS; show map with consent-based GPS | “SOS creates a supervisor escalation, while optional GPS is shared only with worker consent.” |
| 1:43–1:55 | End card | “Live AppLink credentials and carrier-level verification remain subject to AppLink approval and provisioning.” |

## Recording instructions (Windows)
1. Use OBS Studio or Windows Snipping Tool screen recording. OBS is preferable for a clean 1920×1080 capture.
2. Close unrelated windows and notifications. Use synthetic worker data only.
3. Zoom the browser to 90–100%; hide bookmarks and personal account details.
4. Record one continuous take or edit simple cuts. Keep the final runtime below 2:00.
5. Do not show `.env.local`, API passwords, private keys, full MSISDNs, OTPs or personal worker data.
6. Export MP4, H.264, 1080p, 30 fps. Review the full video and verify every visible “success” is supported by an actual test.
7. Upload the MP4 to an accessible Google Drive/YouTube unlisted link if the submission portal accepts links, or follow the portal's specified upload method.
