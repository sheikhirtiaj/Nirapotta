# Nirapotta multi-page UI refresh

## Visual direction
- Warm white / pale peach surfaces with Banglalink-inspired orange and magenta accents.
- Dark plum/charcoal typography for readable contrast.
- Persistent desktop sidebar; compact horizontally scrollable mobile navigation.
- Responsive page header, cards, tables, service badges and mobile layouts.
- No official Banglalink logo or endorsement is implied; this is an inspired palette only.

## Page information architecture
- `/dashboard`: overview and priority cases.
- `/workers`: worker directory and registration.
- `/worker`: operator-controlled worker channel simulator.
- `/journeys`: feature-phone simulator, timed journey, pickup and checkpoint controls.
- `/alerts`: supervisor escalation queue and resolution.
- `/community`: privacy-preserving route reports and risk matrix.
- `/employers`: employer subscription flow.
- `/map`: opt-in location map.
- `/reports`: event timeline and transaction records.
- `/integrations`: AppLink configuration, request trace and callback paths.
- `/settings`: current mode, data and privacy boundaries.

## Important product boundary
The existing shared operator password is retained. The redesign does not create separate worker, supervisor or administrator identities. Do not market it as full RBAC until individual accounts, authorization policies and audit controls are implemented and tested. The `/worker` route is an operator-controlled demonstration of SMS/feature-phone flows, not an authenticated worker portal.

## Validation
The UI source was syntax-transpiled using TypeScript's transpileModule. A complete Next.js production build and runtime browser test still need to be run after dependencies are installed on the user's Windows machine.
