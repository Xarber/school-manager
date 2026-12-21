# Testing

API: run npm test in server to exercise encryption, identity claims, institutional domain matching, file detection, and private preferences conflict handling. Tests use isolated in-memory fakes and never contact student accounts. Expo: run npx tsc --noEmit and npm run lint under app. Device and browser checks must be recorded separately. No application release build should begin until independent queue work is complete.

The X-Center integration requires real sign-in, callback, user consent, per-account storage and native browser verification. A service-record test does not establish these.

## Source checkpoint

API 745ec3b and client 6fa703a passed seven Node API tests, two Node tests using isolated storage for offline creation, TypeScript, and ESLint with 147 warnings and zero errors. Checked JavaScript syntax including the service worker. Verified the SDK against an isolated service database record. Native picker behavior, browser guest setup, live account migration, school and chat flows, and release screenshots require runtime verification. No Android device was attached and simctl was unavailable on this host.

## 21 December dependency review

Restored both locked Node installations with npm 11.9 on Node 24.14. Removed unused server authentication packages and unused calendar/scripting dependencies, refreshed compatible dependencies and moved the server mail transport to Nodemailer 10 (Node 20 or newer). A mail message rendered in memory without delivery. The initial production audit reported 20 server and 36 app findings. After remediation, npm audit --omit=dev reported zero server findings and nine moderate app findings in the SVG, glob and Expo fingerprint trees. No forced framework downgrade was applied. Remote mail delivery and native bundling are separate checks.
