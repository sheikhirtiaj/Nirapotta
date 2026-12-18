# Nirapotta multi-page release — Windows run guide

## 1. Stop the old local services
In the two PowerShell windows running the previous Nirapotta mock server and Next.js app, press `Ctrl+C`. Do not run two copies of the mock service on port 8089.

## 2. Extract this release
Extract `Nirapotta_MultiPage_Banglalink_UI_Release.zip` into a new folder, for example:

`E:\Competitions\AppQuest 2.0\Nirapotta_MultiPage_Banglalink_UI_Release`

Do not extract over the previous folder. Keep the old folder as a backup.

## 3. Create local environment
Open PowerShell in the new folder:

```powershell
cd "E:\Competitions\AppQuest 2.0\Nirapotta_MultiPage_Banglalink_UI_Release"
Copy-Item .env.example .env.local
notepad .env.local
```

Make sure these lines exist inside Notepad (not at the PowerShell prompt):

```env
APPLINK_MODE=mock
NIRAPOTTA_SEED_DEMO_DATA=true
```

Save and close Notepad. The `.env.example` already contains local mock endpoints and local-only demo secrets. Do not expose this configuration publicly.

## 4. Install dependencies

```powershell
npm ci
```

Do not run `npm audit fix` automatically. Review dependency advisories separately after the application has been tested.

## 5. Run AppLink mock service (Terminal 1)

```powershell
cd "E:\Competitions\AppQuest 2.0\Nirapotta_MultiPage_Banglalink_UI_Release"
npm run mock:applink
```

Keep this terminal open. Expected: mock server listening on `http://127.0.0.1:8089`.

## 6. Run Next.js (Terminal 2)

```powershell
cd "E:\Competitions\AppQuest 2.0\Nirapotta_MultiPage_Banglalink_UI_Release"
npm run dev -- -p 3001
```

Open `http://localhost:3001/dashboard`.

Local demo password: `nirapotta-demo-2026`.

## 7. Pages added

- `/dashboard` — safety overview and priority cases.
- `/workers` — worker directory and worker registration.
- `/worker` — operator-controlled worker / feature-phone simulator preview.
- `/journeys` — journey start, pickup and checkpoint controls.
- `/alerts` — supervisor escalation desk.
- `/community` — incident submission and aggregated route-risk matrix.
- `/employers` — employer Duty-of-Care subscription workflow.
- `/map` — consent-based GPS map.
- `/reports` — safety event timeline.
- `/integrations` — AppLink mode, request trace and callback paths.
- `/settings` — configuration and privacy boundaries.

All pages use the existing shared operator password gate. Separate worker/supervisor/admin identities and full role-based access control are not implemented in this release.

## 8. Required local verification

Run these from the project folder after both services are stopped (or in a third terminal):

```powershell
npm run typecheck
npm run lint
npm run build
```

Then test the pages and safety workflows in the browser. If any command fails, capture the full error and stop before deployment.

## 9. Integration and deployment boundary

The local AppLink service is a mock. SMS, OTP, subscription and charging responses are simulated. Do not switch `APPLINK_MODE` to `live` without AppLink approval, production credentials, provisioned API endpoints, callback source-IP confirmation and successful end-to-end carrier tests.

A Cloudflare Quick Tunnel may be used later for a temporary free public preview after local tests pass. It is not permanent hosting and does not provide an always-on production service.
