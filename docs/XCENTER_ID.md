# X-Center ID

Registration: School Manager, user-confirmed verified. Callback: `https://schoolmanager-api.xcenter.it/api/account/callback`. The OAuth secret remains in the untracked API environment. The official SDK packages are pinned to public upstream revision `9b7af00e3727ca5f984d01dd30b34f8ed3a08195` and packaged as source tarballs in `vendor/`.

Request openid, profile, email, app_data, friends and offline_access. The backend owns PKCE, state and nonce, and authenticates the provider callback. Device pickup must be short-lived, proof-bound, single-use and HTTPS. Existing accounts must be linked explicitly through an authenticated session; never adopt an account solely on matching email.

The service database key is a separate backend credential. The user supplied it and the SDK authenticated an isolated service record read/write, revision conflict check and cleanup. Portal verification and all existing-data migration remain outstanding. Scope requests, issuer activation and user consent are separate evidence. The school institutional address must be independently verified and unique to a membership; the generic verified email scope alone does not prove school affiliation.

No credentials or student data may be committed or logged.

## Legacy migration

On the sign-in page, choose **Migrate an existing School Manager account**. Verify the old account through an email code or an enrolled legacy passkey, then choose X-Center ID on the linking screen. The API binds linking to the verified legacy session and rechecks it at pickup. Parent sessions, stale legacy sessions and backup codes cannot authorize a permanent link. Legacy email codes are consumed atomically and expire after five minutes. The old server master code was removed from the legacy verification route.

The link preserves the School Manager account ID and membership references. The old sign-up route set the teacher flag for every new account. Import preserves established teaching assignments. Someone with only that flag and no teaching assignment starts as a student and can request staff approval. The authenticated account's settings are copied to its private container on first access, with existing copies taking precedence. The remaining storage migration and real browser/device verification are tracked in the active queue.

### Legacy passkeys

Keep the original relying party in `RP_ID` for the lifetime of the old credentials. Configure exact browser origins in `RP_ORIGINS` and the application's allowed origins. For a phone, set `PASSKEY_WEB_ORIGIN` to an approved HTTPS page for that relying party and `PASSKEY_API_ORIGIN` to the HTTPS API origin. The API can derive the latter from the registered X-Center callback. Never change the relying party to make a local test pass. Keys registered for localhost cannot verify a remote site.

Anonymous `POST /api/passkeys/get` reports whether the legacy service is configured for the browser origin or native flow. Authenticated requests list only the current account's key summaries and return `canManage`. Adding, renaming or deleting a key requires an owner proof less than ten minutes old. A signed-in X-Center account manages keys at the provider. Laptop users can migrate in a normal browser or use email in the packaged desktop app.

The API binds the single-use browser request to the requested action, app callback and a proof generated on the phone. For registration, it also records the source account. The return is a single-use code for exactly `schoolmanager://passkeys/add` or `schoolmanager://passkeys/login`. Only the client with the original verifier completes the exchange. A cancelled flow must restart. An open browser session is never a substitute for this proof.

## Managed storage and handoff

The API reads the existing registration from its protected environment. Keep `XCENTER_CLIENT_ID`, `XCENTER_CLIENT_SECRET`, `XCENTER_REDIRECT_URI`, `XCENTER_DATABASE_KEY` and a stable, high-entropy `JWT_SECRET` on the server. Loss of the server secret invalidates sealed login transactions and session grants. Set `XCENTER_WEB_ORIGINS` to an exact comma-separated list of trusted browser origins. In production, host the web frontend and API on the same site so that browser cookie protection does not partition or block the session. A load balancer must preserve HTTPS, Origin, cookie and application headers. Enable `TRUST_LOCAL_PROXY=true` only behind a trusted loopback proxy that replaces forwarded IP headers.

The official server SDK handles the issuer grant. The browser receives a session-specific marker paired with a Secure, HttpOnly cookie. The API requires the origin and marker for cookie authentication. Native clients receive the product session. Neither receives the issuer grants. A one-use device verifier and a separate issuer transaction protect pickup. A login has ten minutes to finish and at most two minutes to collect an approved grant. An approved pickup binds to the same recent, unrevoked legacy session if migration was selected. A canceled login is never redeemed.

The issuer, registered client and subject select a single principal. The second index, `legacy-owners`, prevents a second subject from taking ownership of the same original account. Only a completed import grants a session. The importer keeps original IDs and publishes class roots last. It copies class rosters, subjects, schedules, lessons, homework, messages and replies, grades, material and remaining invitations. File imports use a resumable transfer with metadata verification. Missing linked source records prevent publication. Retry with the same X-Center ID once the source has been recovered. Repair a missing source file before retrying. Original records remain available for recovery. After switching writers, rolling back to the old server alone would hide new X-Center edits. Reconcile both sources first.

Shared data and sealed grants use private service records. Personal profile settings, bookmarks, completed homework, plans and study notes use the delegated user container. Students receive a private copy of their own grade and attendance entries when they read them. The teacher register remains authoritative. Never grant a class from a bookmark. Managed requests cannot fall through to the old storage router. MongoDB remains an optional source for legacy credentials, verification, old sessions and migration. New installations can omit `MONGODB_URI`. When it is configured an outage must prevent a new, unverified legacy match.

Set `SCHOOL_ADMIN_SUBJECTS` to explicitly approved provider subjects before their first sign-in. Subsequent sign-in preserves the approved role. Never infer staff status from an email suffix or a user-submitted role.

## Returning from sign-in

Web returns to the exact allowed origin at `/welcome/account/login`. The app retains the proof in per-tab storage until the return and verifies the cookie with a profile request before accepting the marker. Only a provider grant with a refresh token enables a durable web marker. Turning off persistent login leaves it in tab storage. The account overview reads the authenticated photo separately from UserInfo and requests a storage summary. A missing photo or unavailable storage summary does not invalidate a complete identity.

Android starts the system authentication session through Expo WebBrowser. The release app requests only the HTTPS App Link `https://schoolmanager-api.xcenter.it/welcome/account/login`. Keep the original API callback out of the intent filter. The App Link carries no secrets. A short-lived proof in SecureStore allows Android to resume after process loss. Cancellation clears that proof. When a browser keeps the page open, closing it checks readiness without consuming the transaction. Only an already approved login presents a final confirmation in the app. iOS uses the official Account Overview backend sign-in adapter and the same API pickup.

Set `ANDROID_APP_SIGNING_SHA256` to a comma-separated list of trusted release certificate SHA-256 fingerprints in colon-separated hex. The public association at `/.well-known/assetlinks.json` serves an empty array without that configuration or with the historical v1.0.5 debug signer. Keep it accessible over HTTPS without redirects. Verify the served association and the installed application's link handling before distribution. The v1.0.5 APK on GitHub matched its published digest but its signing block identifies Android Debug. A change to a separate release identity may prevent an in-place update. Never change signers or remove an installation without an approved continuity and data recovery plan.

## Account recovery

The authenticated connection endpoint uses the SDK's subject-checked connection status. Opening Account Overview, returning to it and active foreground checks refresh that status. An email eligibility issue pauses protected requests. The app keeps the same session and last known name, username and email, hides the avatar, summary and sync controls, and offers the SDK's reauthorization action. Sign-out still works. A normal service outage preserves the last valid same-session photo and summary with a refresh warning. A missing or forbidden photo is removed.

Reauthorization binds the new transaction to the active product session and the same issuer, application and subject. Pickup rechecks the old session and refuses a different subject before importing any data. After success, the old product session is retired. A persistent browser cookie renews on successful provider refresh. A temporary service failure must not invalidate the user's session.

### Reconciliation before retiring legacy storage

From the server directory, `node scripts/legacyInventory.js` requires explicit `BRANCH`, the existing Mongo URI and the app's service credentials. Use the intended read-only source snapshot and its corresponding service container. The script disables schema creation and automatic indexes. It prints counts and comparisons only. Exit 1 indicates a configuration or service failure. Exit 2 requires review of unclaimed or partial owners, old school rows or class dependencies. Exit 0 means these comparisons agreed. It cannot verify private containers on a user's behalf or authorize a cutover.

- The original account, user and diagnostic IDs link the private profile, settings, per-user completion history and selected diagnostic counters. Never copy device push tokens, old errors, OTP seeds, session grants, passkeys, exchange codes, parent login aliases or verification challenges to a new identity. Require new family approval and device consent. Keep the source for authorized recovery.
- Class migration includes the timetable, member cards, subjects, linked lessons, homework, scheduled seats, grades with original maximum, communications, responses, materials, invitations and verified attachments. Only publish class roots after all referenced records are present. Roster membership controls access to the migrated ID. Legacy MP4 files are downloadable if their format and length match. New uploads remain restricted to PDF, PNG and JPEG.
- The previous School model had no registration route. Any pre-existing school rows require manual reconciliation with a verified school domain. Their administrators and membership arrays cannot substitute for staff approval and the institutional verification flow. Never grant membership or merge by email.
- A failed import keeps the source and unpublished owner. Once ownership is claimed, retry with the original X-Center ID. Confirm private data from the signed-in app, reconcile counts and restore a backup in isolation before any separately approved retirement.

### Cross-site web sign-in

The established Expo web host and API may be on different sites. The API sets a secure HttpOnly host-only cookie with SameSite=None and [Partitioned](https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/Third-party_cookies/Partitioned_cookies) at pickup and refresh. The grant belongs to the site that collected it. Browser support and user policy still matter. Prefer a same-site web deployment. If cookies are unavailable, the profile probe prevents an unusable login from being persisted. Never store a bearer token in browser storage as a fallback.

During an upgrade both the older cookie and a partitioned cookie may arrive. Only the exact marker for the current tab selects a session. Logout expires both forms. Tests cover ambiguous order, absence of the marker, a mismatched marker, renewal and revocation. Test browser behavior separately, including tracking prevention.

### Returning to an existing account

The browser uses a single product cookie. During account linking or reauthorization, older requests can receive a 401 while the callback is issuing a new session. The app serializes each pickup, cookie probe and save with automatic renewal and expiry handling in `app/utils/sessionChange.ts`. Waiting for user input in the system browser holds no lock. A queued expiry rechecks its marker against storage and conditionally clears only that session. Renewals stay off the account entry screens. An explicit sign-out or a server switch still invalidates outstanding saves through the account version and origin checks.

The sign-in tests cover delayed and failed writes. The browser test in `app/scripts/ci/browser-classroom.test.js` starts with a synthetic legacy database, exchanges an emailed code against the loopback API and checks that the original lesson URL still works after linking.

### SDK integration check

The local integration in `server/db/sdk.test.js` starts the actual API on loopback with `@xcenter-id/server` and `@xcenter-id/client` 0.8.0 and openid-client 6.9.1. Only provider HTTP responses are simulated. The fixture creates a temporary signing key, serves public verification material, binds the issued grant to the SDK transaction, accepts conditional private writes and keeps the two stores separate. It does not read the API environment file, sign in a real user, change the registered client or contact the issuer.

On 26 December 2026 a separate unauthenticated read of the [issuer discovery document](https://id.xcenter.it/.well-known/openid-configuration) returned HTTP 200. It listed the six requested scopes, S256 and RS256. There was no `revocation_endpoint`. When upstream revocation is unavailable, the product session is still removed immediately. The client explains that the remaining app grant is managed on X-Center ID. Confirm the current discovery data and real registration at rollout. Scope support in discovery does not demonstrate consent by a user.
