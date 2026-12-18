# NIRAPOTTA — Worker Safety Network

**AppQuest 2.0 | Bangladesh | Banglalink-Inspired Responsive Web Application**

**GitHub Repository:** https://github.com/sheikhirtiaj/Nirapotta

Nirapotta is a hybrid GPS + Zero-GPS worker-safety platform designed primarily for Bangladesh's Ready-Made Garments (RMG) workforce and other shift workers.

It combines SMS-first journey activation, shift-end safety prompts, pickup and checkpoint verification, Safe PIN, Silent Duress PIN, SOS alerts, missed-check-in escalation, supervisor operations, optional consent-based GPS tracking and privacy-preserving community route intelligence.

Our central objective is to make worker safety accessible regardless of smartphone ownership, mobile data availability or continuous GPS connectivity.

---

## 1. Project Overview

Nirapotta is a responsive, multi-page Next.js web application with a Banglalink-inspired visual identity.

The platform consists of:

- A responsive employer and supervisor operations dashboard.
- Dedicated pages for workers, journeys, alerts, community safety and reporting.
- A worker-experience preview for SMS and feature-phone interactions.
- An optional GPS-sharing interface with live location visualization.
- AppLink integration adapters and callback endpoints.
- A community-based route-risk intelligence system.

### Application Architecture

| Component | Technology |
|---|---|
| Frontend | Next.js 16.4.6 |
| Language | TypeScript |
| UI | React, Tailwind CSS |
| Backend | Next.js API routes |
| Runtime | Node.js 22 LTS |
| Data storage | Encrypted file-based persistence |
| External integration | AppLink API adapters |
| Maps | OpenStreetMap |
| Deployment | Docker, Docker Compose, Caddy or temporary ngrok tunnel |

## 2. Banglalink-Inspired UI and Design

Nirapotta uses a visual identity inspired by Banglalink's vibrant digital branding.

**Primary design elements:**
- Vibrant orange as the primary brand color.
- Magenta and plum as secondary colors.
- Warm white and light backgrounds.
- Clear typography and operational dashboard cards.
- Responsive sidebar navigation on desktop.
- Horizontally scrollable navigation on mobile.
- Consistent icons, status indicators and visual feedback.

The application is designed to provide a professional, accessible and mobile-responsive experience.

This is an independent project inspired by Banglalink's visual identity and is not an official Banglalink product.

## 3. Application Routes and Modules

Nirapotta uses a multi-page application structure with separate routes for different operational functions.

| Route | Module | Purpose |
|---|---|---|
| `/dashboard` | Overview | Safety KPIs, active journeys and priority cases |
| `/workers` | Worker Management | Worker directory, profiles and registration |
| `/worker` | Worker Experience | Operator-controlled SMS and feature-phone simulator |
| `/journeys` | Journey Management | Journey activation, pickup and checkpoint operations |
| `/alerts` | SOS & Alerts | Emergency escalation and supervisor response |
| `/community` | Community Safety | Route-risk reporting and aggregated intelligence |
| `/employers` | Employer Management | Employer and Duty-of-Care subscription workflows |
| `/map` | Live Safety Map | Consent-based GPS location visualization |
| `/reports` | Reports | Safety event timeline and transaction history |
| `/integrations` | AppLink Integration | Integration mode, request traces and callback information |
| `/settings` | Settings | Privacy, configuration and operating boundaries |

The application has a shared operator authentication gate. Separate worker, supervisor and administrator accounts with full role-based authorization are planned but are not yet implemented.

## 4. Core Features

### A. Worker Safety

- Worker profiles and shift information.
- Shift-end safety prompts.
- SMS-first journey activation.
- 30-minute transit journey workflow.
- Verified pickup and checkpoint operations.
- Safe PIN for safe-arrival confirmation.
- Silent Duress PIN for discreet emergency escalation.
- SOS emergency reporting.
- Missed-check-in and Dead-Man's Switch escalation.

### B. Employer and Supervisor Operations

- Worker and shift monitoring.
- Active journey visibility.
- Emergency alert management.
- Supervisor acknowledgement.
- Contact and response tracking.
- Resolution notes.
- Employer Duty-of-Care workflow.

### C. GPS and Location Intelligence

The latest release includes GPS reliability improvements.

Features include:

- Browser-based geolocation.
- Explicit worker consent before location sharing.
- High-accuracy and fallback location acquisition.
- Improved location timeout and retry handling.
- Periodic location refresh while sharing is active.
- Last-updated and location freshness monitoring.
- Stale-location identification.
- Live Safety Map visualization.
- Explicit location-sharing stop functionality.

**GPS limitations:**

- Location accuracy depends on the device, browser, network and available positioning hardware.
- Browser location access requires permission and a secure context (HTTPS or localhost).
- Desktop location may rely on network-based positioning rather than a physical GPS receiver.
- The current implementation is not a complete historical GPS breadcrumb or journey-replay system.
- Continuous background GPS tracking on a smartphone is not guaranteed when the browser is closed or suspended.

GPS information is optional and must be shared with the worker's consent.

### D. Community Route Intelligence

- Worker-submitted safety incidents.
- Harassment and poor-lighting reports.
- Route-risk aggregation.
- High-risk time and location patterns.
- Small-cell suppression for aggregated data (`<3`).
- Privacy-conscious community intelligence.

### E. AppLink Integration

Nirapotta includes AppLink integration adapters and callback handlers for:

- SMS mobile-originated messages.
- SMS mobile-terminated operations.
- SMS delivery reports.
- Subscription notifications.
- OTP-based subscription workflows.
- USSD callback compatibility.
- Optional CaaS workflows.

SMS-first operation is the primary integration strategy. Nirapotta does not depend on USSD because AppLink previously advised that its USSD service was undergoing enhancements.

## 5. AppLink Configuration

**Application ID:** `APP_019328`

**Portal Display Name:** `Nirapod`

| Configuration | Value |
|---|---|
| SMS Shortcode | `21213` |
| SMS Keyword | `nirapod` |
| SMS MO | Enabled |
| SMS MT | Configured |
| Subscription Notification | Enabled |
| OTP-based Subscription | Configured |
| Free Trial | Disabled |
| Portal Revenue Share | 40% |
| Subscription Price Displayed | BDT 1/day |

The above represents the application configuration captured in the AppLink portal. The commercial configuration and actual billing behavior must be confirmed with AppLink before production activation.

### Callback Endpoints

| Callback | API Path |
|---|---|
| SMS Receiving | `/api/applink/sms/receive` |
| SMS Delivery Report | `/api/applink/sms/report` |
| Subscription Notification | `/api/applink/subscription/notify` |

Public callback URLs must use the currently active HTTPS tunnel or approved production domain.

**Important integration status:**

The current default configuration uses a local AppLink mock provider.

The mock server simulates API responses and records requests for integration testing. It does not demonstrate actual Banglalink SMS delivery, real subscriber charging or a completed carrier transaction.

Live integration requires:

1. AppLink application and service approval.
2. Production or authorized test credentials.
3. Confirmed outbound API endpoints.
4. Callback URL and source-IP configuration.
5. Successful end-to-end SMS testing.
6. Verification of delivery reports and subscription notifications.

Keep `APPLINK_MODE=mock` until live credentials and integration have been verified.

## 6. Quick Start — Windows PowerShell

### Requirements

- Windows 10/11.
- Node.js 22 LTS.
- npm.
- Git.

### Step 1: Clone the repository

```powershell
git clone https://github.com/sheikhirtiaj/Nirapotta.git

cd Nirapotta
```

### Step 2: Install dependencies

```powershell
npm ci
```

### Step 3: Configure environment variables

```powershell
Copy-Item .env.example .env.local

notepad .env.local
```

Configure the required environment variables inside `.env.local`.

For local demonstration:

```env
APPLINK_MODE=mock
NIRAPOTTA_SEED_DEMO_DATA=true
```

Set a private dashboard password and unique application secrets before exposing the application publicly.

Never commit `.env.local` or production credentials to GitHub.

### Step 4: Start the AppLink mock server

Open Terminal 1:

```powershell
npm run mock:applink
```

The mock server listens at:

```text
http://127.0.0.1:8089
```

Request trace:

```text
http://127.0.0.1:8089/__report
```

### Step 5: Start the Next.js application

Open Terminal 2:

```powershell
npm run dev -- -p 3001
```

Open the application:

```text
http://localhost:3001/dashboard
```

### Demo Configuration

- AppLink mode: Mock.
- Mock OTP: `123456`.
- Sample PINs: Available in the demonstration PIN reference panel.
- Demo data: Synthetic records.

These values are strictly for demonstration and must never be used as production worker credentials.

## 7. Production Build

Before deployment, verify the application:

```powershell
npm run typecheck
npm run lint
npm run build
```

Start the production application:

```powershell
npm run start -- -p 3001
```

Check the health endpoint:

```powershell
Invoke-RestMethod http://localhost:3001/api/health
```

## 8. Public Demonstration and Deployment

Nirapotta can be exposed through a temporary HTTPS tunnel for competition demonstrations.

### ngrok

The existing AppLink callback configuration was developed using ngrok.

Start the tunnel:

```powershell
ngrok http 3001
```

Use the currently assigned HTTPS forwarding address for public access and callback configuration.

Previously configured callback hostname:

```text
https://engraving-unashamed-wheat.ngrok-free.dev
```

Always verify the active forwarding hostname before using it.

The local application and AppLink mock server must remain running while using the tunnel.

### Persistent Hosting

For persistent deployment, the application requires a single Node.js process and persistent storage.

The repository includes:

- `Dockerfile`
- `docker-compose.yml`
- `Caddyfile`
- `.env.production.example`
- `DEPLOYMENT_GUIDE.md`

The encrypted file store is designed for a single-host deployment.

**Do not deploy this file-backed version to Vercel or other serverless platforms with ephemeral filesystem storage.**

A persistent database and appropriate backup strategy are recommended before scaling to production.

## 9. Security, Privacy and Operational Limitations

- Use synthetic worker data in public demonstrations.
- Never expose dashboard passwords, OTPs, PINs or API credentials.
- Do not commit environment files containing secrets.
- GPS collection requires explicit consent.
- Community intelligence uses small-cell suppression to reduce disclosure risks.
- The current shared operator password is not a substitute for individual role-based authentication.
- Encrypted file storage supports a single application instance.
- SOS creates and tracks an escalation; it does not independently dispatch emergency services.
- Real subscription charging must not be activated without explicit commercial and technical approval.
- Mock AppLink responses must not be represented as real carrier transactions.

## 10. Current Development Status

| Component | Status |
|---|---|
| Multi-page responsive web application | Implemented |
| Banglalink-inspired UI | Implemented |
| Worker management | MVP implemented |
| Journey operations | MVP implemented |
| SOS and Silent Duress | MVP implemented |
| Supervisor escalation | MVP implemented |
| Community route intelligence | MVP implemented |
| Consent-based GPS | Implemented with reliability improvements |
| GPS historical journey replay | Not yet implemented |
| AppLink adapters and callbacks | Implemented |
| Local AppLink mock server | Implemented |
| Live Banglalink SMS verification | Pending |
| Production AppLink credentials | Pending |
| Individual role-based authentication | Pending |
| Native Android/iOS application | Not included |

Nirapotta is currently a functional web-based MVP and competition prototype, not yet a fully production-certified telecom safety service.

## 11. AppQuest 2.0 Submission

The competition submission package requires:

1. An English proposal PDF containing eight core pages.
2. A jury-accessible GitHub repository.
3. A demonstration video of up to two minutes showing AppLink integration working.
4. Completion of the official submission form.

**GitHub Repository:**

https://github.com/sheikhirtiaj/Nirapotta

The eighth proposal page is the Blank Page Challenge. It communicates the team's distinctive reasoning behind Nirapotta: worker safety should not depend on smartphone ownership, continuous GPS access or mobile data availability.

The demo video must accurately distinguish a live AppLink transaction from a local mock demonstration. A mock-only recording should not be presented as proof of live carrier integration.

## 12. Third-Party Software and Development Disclosure

This project uses:

- Next.js
- React
- TypeScript
- Tailwind CSS
- ESLint
- OpenStreetMap and associated map resources
- AppLink integration interfaces
- AI-assisted development tools

Third-party package licences and map attribution must be retained as applicable.

The team should disclose the exact AI tools, open-source packages, external resources and development contributions used in the final competition submission.

---

**NIRAPOTTA — Worker Safety Network**

*Safer journeys. Smarter supervision. Connectivity for everyone.*

**Designed for Bangladesh's workforce. Built around accessible worker safety.**
