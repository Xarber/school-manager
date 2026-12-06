# Testing

API: run npm test in server to exercise encryption, identity claims, institutional domain matching, file detection, and private preferences conflict handling. Tests use isolated in-memory fakes and never contact student accounts. Expo: run npx tsc --noEmit and npm run lint under app. Device and browser checks must be recorded separately. No application release build should begin until independent queue work is complete.

The X-Center integration requires real sign-in, callback, user consent, per-account storage and native browser verification. A service-record test does not establish these.

## Source checkpoint

API 745ec3b and client 6fa703a passed seven Node API tests, two Node tests using isolated storage for offline creation, TypeScript, and ESLint with 147 warnings and zero errors. Checked JavaScript syntax including the service worker. Verified the SDK against an isolated service database record. Native picker behavior, browser guest setup, live account migration, school and chat flows, and release screenshots require runtime verification. No Android device was attached and simctl was unavailable on this host.
