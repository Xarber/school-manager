# Independent School Manager servers

An operator runs the same Express API with an independent, verified X-Center ID registration and private service database. Personal information continues to use each user's container in that registration. The code identifies an instance and its registration. It grants no permissions and carries no secrets.

## Configure an instance

1. Configure the service as in [X-Center ID](XCENTER_ID.md). Set the absolute HTTPS callback to the API origin followed by `/api/account/callback`. Use a separate client ID, database key, credential encryption secret, web origin allowlist and email delivery configuration for each instance. Do not copy production credentials. Leave MongoDB unset for new installations.
2. Set `SCHOOL_SERVER_NAME`, `APP_ENV` (development, staging, beta or production), the 40-character `BUILD_COMMIT` and an absolute `SCHOOL_SERVER_KEY_FILE` in protected storage outside the checkout. The key must be owner-only, unencrypted Ed25519 PKCS#8 PEM. With the service environment loaded, run `node scripts/serverIdentity.js --create` once from server. It validates the callback and refuses to overwrite an existing file. Run the same command without the flag to display the public code. Keep the private key in the server secret store and recovery backup. No key means custom discovery and management are disabled.
3. Put the API behind HTTPS with a trusted certificate. Pass through the callback, authenticated routes and well-known paths. Restrict its network access, logs, service user and process permissions. Use a single application origin for the web app and API where possible. Configure trusted web origins explicitly. If a local proxy supplies the real client IP, use `TRUST_LOCAL_PROXY=true` only with a protected loopback proxy that overwrites incoming forwarding headers.
4. Configure `SCHOOL_ADMIN_SUBJECTS` to bootstrap appropriate admins. Operators also need their exact X-Center subject in `SCHOOL_OPERATOR_SUBJECTS`. Both checks run on the server for every management request. Entitlement changes must be reflected in the current principal. Verify with a test identity before onboarding users.
5. Give the public code to students through a trusted channel separate from the server being added. Never substitute a key returned by an untrusted discovery request. If a key has to be replaced, notify users out of band and require a new verified code. A compromised server cannot be made trustworthy merely by replacing its key.

## Connection and administration

The code has four space-separated fields, the literal SM1, canonical HTTPS origin, X-Center client ID and 64 hexadecimal public key characters. The client sends an anonymous 32-byte random challenge, checks the signed origin, registration, nonce, timestamp and name, and shows a SHA-256 fingerprint of the hexadecimal key text. The challenge expires in 60 seconds. A device clock over 30 seconds behind the server may reject it. A response proves possession of a configured key. It cannot certify the operator's handling of school information or guarantee the integrity of the server program.

The client uses its configured API unless a developer explicitly selects a tested code while signed out. Public deployment settings are `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_XCENTER_CLIENT_ID` and optionally `EXPO_PUBLIC_SERVER_CODE`. A mismatched deployment pin fails closed. Optional presets are `EXPO_PUBLIC_DEVELOPMENT_SERVER_CODE`, `EXPO_PUBLIC_STAGING_SERVER_CODE`, `EXPO_PUBLIC_BETA_SERVER_CODE` and `EXPO_PUBLIC_PRODUCTION_SERVER_CODE`. Never bundle service credentials. The app allows HTTP only for a local development default. X-Center sign-in requires HTTPS.

Server changes never transfer account data or sessions. The app verifies the selected pin again on connection checks and at most 30 seconds after the last successful proof before API requests. Web selection remains in one tab. A native override needs matching installation state in SecureStore and application storage. A failed proof blocks requests. Restore the default while signed out. Unsynced records stay bound to the old origin and account.

Operators open Profile → Access → Manage this server to inspect the deployment, copy its public code, or temporarily pause new enrollments, uploads or shared publishing. Changes are conditional on the displayed revision. Record the previous values and reason before changing a server. Reload after editing to confirm. Restore the previous switches to undo a pause. Ordinary reads, sign-in, session revocation and personal notes remain available. Existing uploads and writes already accepted can still finish.

## Recovery and verification

Keep the previous binary, service configuration and protected key available for rollback. Test a replacement in isolation first. Restore the matching profile, registration and key together, then verify liveness, readiness, a fresh code challenge, X-Center sign-in and the operator status screen. Do not merge unrelated school containers or point an existing client registration at a different deployment. Credential and data migration require an independent review.

## Desktop app

The Tauri 2.10.2 shell loads the same React components in a single window. The packaged WebView stays on a local application origin. External HTTPS links are passed to the system browser. The sign-in command accepts the exact X-Center authorization origin and path. The app checks registration, callback and state before opening the browser. Closing the sign-in flow cancels local pickup. A short-lived pending grant on the service expires automatically.

Desktop session tokens remain in memory. Relaunching requires a new sign-in. Web cookies are never authorized from Tauri origins. The desktop legacy migration option uses email verification. System-browser X-Center authentication remains available for provider-managed passkeys and security keys. Desktop startup omits the web landing page, service worker and install prompts. Browser and native device validation are independent.
