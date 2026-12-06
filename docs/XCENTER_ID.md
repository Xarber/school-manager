# X-Center ID

Registration: School Manager, user-confirmed verified. Callback: `https://schoolmanager-api.xcenter.it/api/account/callback`. The OAuth secret remains in the untracked API environment. The official SDK packages are pinned to public upstream revision `9b7af00e3727ca5f984d01dd30b34f8ed3a08195` and packaged as source tarballs in `vendor/`.

Request openid, profile, email, app_data, friends and offline_access. The backend owns PKCE, state and nonce, and authenticates the provider callback. Device pickup must be short-lived, proof-bound, single-use and HTTPS. Existing accounts must be linked explicitly through an authenticated session; never adopt an account solely on matching email.

The service database key is a separate backend credential. The user supplied it and the SDK authenticated an isolated service record read/write, revision conflict check and cleanup. Portal verification and all existing-data migration remain outstanding. Scope requests, issuer activation and user consent are separate evidence. The school institutional address must be independently verified and unique to a membership; the generic verified email scope alone does not prove school affiliation.

No credentials or student data may be committed or logged.

## Legacy migration

On the sign-in page, choose **Migrate an existing School Manager account**. Verify the old account through an email code or an enrolled legacy passkey, then choose X-Center ID on the linking screen. The API binds linking to the verified legacy session and rechecks it at pickup. Parent sessions, stale legacy sessions and backup codes cannot authorize a permanent link. Legacy email codes are consumed atomically and expire after five minutes. The old server master code was removed from the legacy verification route.

The link preserves the School Manager account ID, role and membership references. The authenticated account's settings are copied to its private container on first access, with existing copies taking precedence. The remaining storage migration and real browser/device verification are tracked in the active queue.
