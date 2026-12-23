# X-Center ID

Registration: School Manager, user-confirmed verified. Callback: `https://schoolmanager-api.xcenter.it/api/account/callback`. The OAuth secret remains in the untracked API environment. The official SDK packages are pinned to public upstream revision `9b7af00e3727ca5f984d01dd30b34f8ed3a08195` and packaged as source tarballs in `vendor/`.

Request openid, profile, email, app_data, friends and offline_access. The backend owns PKCE, state and nonce, and authenticates the provider callback. Device pickup must be short-lived, proof-bound, single-use and HTTPS. Existing accounts must be linked explicitly through an authenticated session; never adopt an account solely on matching email.

The service database key is a separate backend credential. The user supplied it and the SDK authenticated an isolated service record read/write, revision conflict check and cleanup. Portal verification and all existing-data migration remain outstanding. Scope requests, issuer activation and user consent are separate evidence. The school institutional address must be independently verified and unique to a membership; the generic verified email scope alone does not prove school affiliation.

No credentials or student data may be committed or logged.

## Legacy migration

On the sign-in page, choose **Migrate an existing School Manager account**. Verify the old account through an email code or an enrolled legacy passkey, then choose X-Center ID on the linking screen. The API binds linking to the verified legacy session and rechecks it at pickup. Parent sessions, stale legacy sessions and backup codes cannot authorize a permanent link. Legacy email codes are consumed atomically and expire after five minutes. The old server master code was removed from the legacy verification route.

The link preserves the School Manager account ID, role and membership references. The authenticated account's settings are copied to its private container on first access, with existing copies taking precedence. The remaining storage migration and real browser/device verification are tracked in the active queue.

## Managed storage and handoff

The API reads the existing registration from its protected environment. Keep `XCENTER_CLIENT_ID`, `XCENTER_CLIENT_SECRET`, `XCENTER_REDIRECT_URI`, `XCENTER_DATABASE_KEY` and a stable, high-entropy `JWT_SECRET` on the server. Loss of the server secret invalidates sealed login transactions and session grants. Set `XCENTER_WEB_ORIGINS` to an exact comma-separated list of trusted browser origins. In production, host the web frontend and API on the same site so that browser cookie protection does not partition or block the session. A load balancer must preserve HTTPS, Origin, cookie and application headers. Enable `TRUST_LOCAL_PROXY=true` only behind a trusted loopback proxy that replaces forwarded IP headers.

The official server SDK handles the issuer grant. The browser receives a session-specific marker paired with a Secure, HttpOnly cookie. The API requires the origin and marker for cookie authentication. Native clients receive the product session. Neither receives the issuer grants. A one-use device verifier and a separate issuer transaction protect pickup. A login has ten minutes to finish and at most two minutes to collect an approved grant. An approved pickup binds to the same recent, unrevoked legacy session if migration was selected. A canceled login is never redeemed.

The issuer, registered client and subject select a single principal. The second index, `legacy-owners`, prevents a second subject from taking ownership of the same original account. Only a completed import grants a session. The importer keeps original IDs and publishes class roots last. It copies class rosters, subjects, schedules, lessons, homework, messages and replies, grades, material and remaining invitations. File imports verify length and check the returned digest when available. Repair a missing source file before retrying. Original records remain available for recovery. After switching writers, rolling back to the old server alone would hide new X-Center edits. Reconcile both sources first.

Shared data and sealed grants use private service records. Personal profile settings, bookmarks, completed homework, plans and study notes use the delegated user container. Students receive a private copy of their own grade and attendance entries when they read them. The teacher register remains authoritative. Never grant a class from a bookmark. Managed requests cannot fall through to the old storage router. MongoDB remains an optional source for legacy credentials, verification, old sessions and migration. New installations can omit `MONGODB_URI`. When it is configured an outage must prevent a new, unverified legacy match.

Set `SCHOOL_ADMIN_SUBJECTS` to explicitly approved provider subjects before their first sign-in. Existing roles are retained on relinking. Never infer staff status from an email suffix or a user-submitted role.

## Returning from sign-in

Web returns to the exact allowed origin at `/welcome/account/login`. The app retains the proof in per-tab storage until the return and verifies the cookie with a profile request before accepting the marker. Only a provider grant with a refresh token enables a durable web marker. Turning off persistent login leaves it in tab storage. The account overview reads the authenticated photo separately from UserInfo and requests a storage summary. A missing photo or unavailable storage summary does not invalidate a complete identity.

Android starts the system authentication session through Expo WebBrowser. The release app requests only the HTTPS App Link `https://schoolmanager-api.xcenter.it/welcome/account/login`. Keep the original API callback out of the intent filter. The App Link carries no secrets. A short-lived proof in SecureStore allows Android to resume after process loss. Cancellation clears that proof. When a browser keeps the page open, closing it checks readiness without consuming the transaction. Only an already approved login presents a final confirmation in the app. iOS uses the official Account Overview backend sign-in adapter and the same API pickup.

Set `ANDROID_APP_SIGNING_SHA256` to a comma-separated list of trusted release certificate SHA-256 fingerprints in colon-separated hex. The public association at `/.well-known/assetlinks.json` serves an empty array without that configuration or with the historical v1.0.5 debug signer. Keep it accessible over HTTPS without redirects. Verify the served association and the installed application's link handling before distribution. The v1.0.5 APK on GitHub matched its published digest but its signing block identifies Android Debug. A change to a separate release identity may prevent an in-place update. Never change signers or remove an installation without an approved continuity and data recovery plan.

## Account recovery

The authenticated connection endpoint uses the SDK's subject-checked connection status. Opening Account Overview, returning to it and active foreground checks refresh that status. An email eligibility issue pauses protected requests. The app keeps the same session and last known name, username and email, hides the avatar, summary and sync controls, and offers the SDK's reauthorization action. Sign-out still works. A normal service outage preserves the last valid same-session photo and summary with a refresh warning. A missing or forbidden photo is removed.

Reauthorization binds the new transaction to the active product session and the same issuer, application and subject. Pickup rechecks the old session and refuses a different subject before importing any data. After success, the old product session is retired. A persistent browser cookie renews on successful provider refresh. A temporary service failure must not invalidate the user's session.
