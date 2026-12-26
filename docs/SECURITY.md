# Security and privacy

School Manager processes student identity, class membership, grades, communication and shared resources. The API is the trust boundary for class and school authorization. X-Center ID owns credential verification and user consent; provider credentials stay on the backend. The service key is used for app-owned shared records only, and user records use delegated tokens. Existing MongoDB records are retained during the migration to protect data and stable ownership; a verified import and reconciliation must precede retirement.

Threats include account linking takeover, replay, stolen pickup proof, concurrent refreshes, cross-class access, school impersonation, unsafe uploads and unauthorized analytics. The integration binds issuer+subject, uses single-use state/PKCE/nonce, verifies the pickup challenge, checks class membership, checks exact institutional email domains, and restricts file formats by content. Existing legacy authentication and shared records still require audit and migration. No complete security or privacy compliance is claimed; see the active queue.

## Identity and record controls

The API derives owner and membership from the authenticated session on each request. A product token references an expiring service session. The server checks its issuer, audience, session record, owner and disabled state. A refresh reservation is conditional on the record revision. If a response is lost after rotation begins, the session fails closed and may need a new sign-in. Deleting the local service session takes precedence over remote grant revocation. A failed remote revocation must still be reported.

Assume that a browser origin, invite recipient or device may be untrusted. Limit redirect destinations, require the browser session marker and exact origin, verify both a recent legacy primary proof and provider identity for permanent links, and reject matching by email alone. Email challenges last five minutes and use a keyed digest bound to their purpose and address. Configure the existing mail adapter on the API. Throttling is per process and should be complemented by shared edge limits for a multi-instance deployment. Enable request logs only with approved retention. Logs contain route templates and response timing without submitted URLs or bodies.

Threats covered by the isolated integration suite include cross-owner reads, role escalation, lost updates, double booking, stale admissions, login cancellation and replay, grant refresh races and account takeover during import. It uses synthetic records only. Physical security keys, real grant scopes, SMTP delivery, proxy behavior, browser privacy settings, backup recovery and production retention remain separate checks.

### Restricted classwork

Treat priority designations as sensitive. The dedicated roster is teacher-only and excluded from normal class records returned by the API. Membership changes use conditional writes. The server filters references and checks direct assignment, booking and grade routes independently. Student responses never include the recipient list. The client skips disk caching when an authorized response carries `onlineOnly`, including teacher booking rosters. A fresh read evicts any older ordinary copy at the same key. Previously downloaded public content cannot be withdrawn from a disconnected device instantly. Search and calendar exports must respect the current class and subject links. Do not put personal labels in alerts, screenshots or system calendars. Verify with two student accounts, exclusions, a changed roster and direct requests using known IDs.

## Push delivery

The user's delegated X-Center ID container stores a session-specific consent receipt. A private service record holds the encrypted transport address, registration handle, session reference, language and timestamp required for delivery. Only the authenticated holder may change the corresponding consent. Session expiry, revocation and account suspension invalidate delivery. The worker removes invalid addresses. Device rotation uses revision checks, so a delayed receipt cannot remove a newer registration. Browser endpoints must use HTTPS on an explicit list of browser push hosts. Delivery sends generic activity text and a fixed destination through Expo or browser push services. Neither the payload nor diagnostic logs should contain a school record, address, name, access token or DSA designation.

The service queue discards class events after 24 hours and delivery claims after 48 hours while running. Conditional leases suppress concurrent sends. Transient errors have bounded backoff and claims recheck consent and eligibility on retry. Receipt lookup starts after 15 minutes. A network failure after a provider accepted a request can still cause a duplicate. Provider acceptance does not prove display. Disabled workers require an operational cleanup check before retirement. Live provider and device behavior must be tested with consenting test recipients before deployment.

## Device lock

The native lock is a local privacy control around the router, including direct route and shortcut entry. It does not substitute for API authorization or encrypt files. An existing enabled preference is migrated to device-only SecureStore. Later changes are local to the installation and require the OS owner prompt, with device passcode fallback. The lock can be set to reappear on return from the background. Missing authentication, an unreadable setting and a cancelled prompt leave the lock closed. Re-enable the device passcode and try again if the OS has lost its enrollment. Web users rely on the browser and account session. No custom PIN is requested or stored.

### Credential retention

The service checks expiry on every protected use. With X-Center ID configured, a bounded five-minute pass in `server/db/expiry.js` removes expired login transactions, QR and email challenges, mail quotas, family invitation proofs and product sessions. Multiple batches may be needed. Each removal requires the observed revision so that resending a code or renewing a session wins the race. Permanent owner and membership records, class information and personal containers are outside this worker. Process restarts reset traversal, never authentication deadlines. Repeated `credentials.expire` warnings require checking service permissions and reachability.

### Independent hosts

An attacker offering an alternative URL, replaying an old challenge, or swapping the X-Center registration must not receive the current credentials. TLS and a separately delivered public key bind a fresh challenge to the origin and client. The app rejects unexpected authorization destinations, including duplicate client and callback parameters. Explicit sign-out and serialized account changes separate hosts. Operator allowlisting is independent of gesture access. A malicious authorized operator can still read service records under its own registration. Give codes only to intended users of a trusted deployment. See [server setup and recovery](HOSTING.md).

### Update trust boundary

A compromised mirror, partial transfer or stale client must not allow arbitrary application code to replace a trusted installation. The public catalog accepts matched owner, release, version, GitHub digest and supported artifact metadata. The PWA shell pins public file integrity to its worker, delivered by the site over TLS. The site and its release pipeline remain trusted. Never cache authenticated API responses. Refresh an invalid or evicted public shell without clearing account data.

On Android, the direct variant rechecks its installer source, allows only the intended repository and recognized HTTPS release hosts, and never opens a user-provided local package path. Size and checksum are checked before parsing an archive. Compare the package, minimum OS, supported ABIs, newer build, expected version and exact single non-debug signer against the installed package and the release metadata twice, including immediately before installation. This deliberately fails closed on a signing change. Use [PackageInstaller](https://developer.android.com/reference/android/content/pm/PackageInstaller.Session) with an explicit unexported callback and request system confirmation. No uninstall, silent install or downgrade is attempted. Play builds omit the entire direct path. Test a genuine old/new signed pair and the negative cases in RELEASES.md before distributing. A leaked production signing key or compromised release account remains an incident, outside the protection of a metadata digest.

### Legacy compatibility review

The non-destructive migration window still allows reading existing classes. Use the same member projection for peers, class lists, class invitations, senders and replies. It contains the member ID, first name, surname and role. A user's own account response remains separate. Object IDs used for legacy records must be scalar IDs. Legacy handler failures return their localized public error. Do not send database exceptions, query input or connection strings in responses or logs. The request correlation ID, operation, status and elapsed time remain available for investigating failures.

The isolated migration test now reads the old roster and a single member before linking, checks the allowed fields, verifies malformed selectors are rejected, injects a database failure, and confirms unsuccessful reads disclose no record or exception details. The same test verifies class IDs and the new account after migration.

### Legacy verification

The email challenge is consumed by a conditional delete. The older authenticator fallback claims the accepted 30-second step in the same account document and refuses replay, including a code accepted with clock skew. That fallback cannot authorize a permanent link. Limit verification attempts by address and by the combination of source IP and address. A family contact cannot use the student's authenticator. The migration test covers replay and the separate ownership proof.

The local `createSecret` helper preserves the existing AUTH_SECRET command. For an empty installation `npm run createSecret -- --jwt` initializes only an absent JWT_SECRET, without printing it. The script refuses to replace environment or file values. Never run this as a rotation procedure. Provider credentials and the Android signing identity are configured separately.

### Appearance assignments

A user-controlled web client can modify its local rendering. It cannot grant an appearance to a different account, obtain administration privileges from a hidden menu or forge policy using a settings write. The service uses the verified principal, checks application administrator access and rejects stale assignment revisions. A single conditional record avoids two simultaneous recipients of an exclusive grant. Red opt-outs are tied to both principal and grant. These records contain internal IDs and the latest change, never contact details or a hard-coded target. A full record over the provider limit is rejected without replacing the existing policy. Recheck the storage design before broad rollout beyond a small group of special recipients.

## Retention and requests for access

The service uses the minimum role and membership information required to share work, enforce booking rules and grant family access. Do not record diagnoses in a priority list. A school deploying the service must identify the responsible operator, document its authority to process each category, notify families of the purpose and approved recipients and set a retention schedule before importing records. Provider consent to connect an account does not establish a school's authority to process educational records.

- A guest controls the local class on the original device. Shared-device users should use separate browser profiles. Signing out clears downloaded classroom copies but preserves offline work and owner-bound drafts.
- The expiry worker in `server/db/expiry.js` handles temporary sessions and verification records. The API checks expiration even when cleanup has not run. The mail delivery service receives the address and verification message. Push providers receive device delivery information and generic alerts when enabled.
- Personal records follow the authenticated owner. Shared records, grades, messages, administrative changes and attachments remain subject to the school's retention policy. The delete menu preserves recoverable records. No automatic permanent erasure deadline is assumed. The operator must also account for legacy copies, operational logs and [backup retention](OPERATIONS.md).
- To handle an export, correction or erasure request, verify the requesting owner and the institution's authority, identify the affected container, service records and backups, and separate other members' data before any disclosure. Obtain approval for destructive changes, document required holds and record the disposition. This branch has no automatic school-wide erasure or cross-owner export. Revocation of access and permanent erasure have different effects.

### Desktop styles

Tauri 2 stamps each HTML document with a [per-response content policy](https://v2.tauri.app/security/csp/). A style tag created after that step does not automatically have the required nonce. The desktop export reserves the named React Native Web, Expo font and Reanimated sheets in `scripts/ci/desktop-styles.js`. For animation keyframes, the touch viewport fix, navigation feedback and the private screenshot copy, `scripts/patch-desktop-styles.js` passes the existing style nonce from `expo-reset` only at the reviewed insertion sites. Each dependency file must match its original or patched SHA-256 digest. Check new versions before changing the digests.

No global DOM interceptor, static nonce or additional allowed origin is needed. The nonce never enters storage, logs or metadata. Unrelated inline styles must still be rejected. Check with the desktop policy test and the live WebKit driver after an Expo, Tauri or renderer upgrade. The browser test models nonce assignment. Only a packaged window can verify Tauri processing.
