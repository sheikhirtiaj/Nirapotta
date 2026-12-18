# AppLink integration status — submission disclosure

## What is implemented
- Server-side AppLink client wrappers for SMS, Subscription, OTP, USSD and optional CaaS operations.
- Next.js callback handlers for mobile-originated SMS, SMS delivery reports, subscription notifications and USSD callbacks.
- A local mock provider (`npm run mock:applink`) that returns synthetic AppLink-style responses and records requests at `http://127.0.0.1:8089/__report`.
- AppLink portal application and service configuration are recorded in the proposal and deployment notes.

## What is not yet evidenced as live
- Production AppLink credentials and provisioned outbound API endpoints.
- Confirmed AppLink approval and source-IP allowlisting.
- A real carrier SMS send/receive transaction with a consented test SIM.
- A real subscription opt-in/opt-out lifecycle and delivery report.

## Submission rule
Do not describe a mock response as a real Banglalink/AppLink transaction. If the live test is not completed, label the recording as a mock/sandbox integration demonstration and disclose that production provisioning is pending. The competition requirement asks for AppLink integration working, so a mock-only video may not satisfy that requirement.
