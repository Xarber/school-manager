# Running School Manager

The service is the single Express process in `server/index.js`. It can run without a local database. The X-Center ID registration supplies the service database, file service and delegated user containers. During migration an independently backed-up legacy MongoDB remains available to the importer and account proof routes. [Host configuration](HOSTING.md) and [identity setup](XCENTER_ID.md) describe the environment, domain, account roles and secrets.

## Monitoring

| Signal | Proposed threshold | First response |
| --- | --- | --- |
| HTTPS `GET /health/live` | Two failures one minute apart or wrong commit | Compare load balancer, selected artifact and process state |
| `GET /health/ready` | Three failures one minute apart | Remove only the affected instance from traffic. Check X-Center service access and the configured legacy connection |
| API response time | p95 above 1.5 s for 10 minutes with 100 or more completions | Compare request durations with upstream timing and release revision |
| Responses with status 500–599 | 2% over 5 minutes with 100 or more responses | Check failures by operation and correlate request IDs |
| Worker errors | Three successive expiry or push failures | Verify delegated access, quotas and worker connectivity. Keep delivery idempotent |
| Host limits | Over 85% memory for 10 minutes, under 10% free disk, TLS expiry within 21 days | Check historical usage and certificate renewal before changing capacity |
| Backups | Last usable recovery point older than 24 hours | Stop migrations and verify backup availability with the storage administrator |

The operator on duty owns service alerts. Escalate possible disclosure or data loss immediately to the school data controller and assigned security contact. These are configuration targets. A live pager, backup schedule and recovery times have not been verified.

Liveness exposes the service name, API package version and optional deployment commit. Readiness also reads the private service health collection and checks the legacy connection state when configured. It never returns upstream errors or tests the user login grant. An operator with both the approved subject and administrator role can open Account role → Manage this server → Server details. The process samples the last 4,096 completed or interrupted requests within five minutes and resets on restart. The 95th percentile uses nearest rank in milliseconds, including interruptions. The active count includes the status request itself. Resident memory is measured in MiB. No user, address, payload or route is recorded in that buffer.

Every request has an `X-Request-ID`. Logs include service revision, operation pattern, status and elapsed time on server failures. Enable `REQUEST_LOGS=true` only with controlled access. Configure a maximum 14-day operational retention unless a shorter school policy applies. Keep query strings, cookies, file bodies, OTPs, push endpoints and raw account data out of proxy logs, including on the callback. Inspect errors using correlation IDs. Do not retain diagnostic copies with school records in CI.

## Staging and rollback

1. Record the current web and API revisions, deployment references, environment names, release channel and last tested recovery point. Preserve the running artifacts. Check the trusted issuer, app registration, web origins, proxy headers and optional signer.
2. Run source checks and isolated browser tests. Stage an immutable candidate under a separate approved host, using its own credentials, synthetic accounts, mail sink and disabled push. Never use a production container for rehearsal.
3. Check both health endpoints and the exact build revision. Test sign-in, callback and profile, one class read, a conditional edit, sign-out, and denied access from the wrong account. Use the actual browser and device families to check cookie delivery, offline reload and application links.
4. Only with explicit production authorization, route a small share of traffic to that revision and watch errors, latency, alerts and a functional login. Ramp up after successful comparison. Keep a working instance available. Do not restart other services.
5. On a regression stop rollout, pause the affected writers and restore the previous compatible artifacts. Retain the current records. Recheck health, revision, login, authorized read and rejected read. Never point new managed writes back at the original MongoDB or assume that a native client can be downgraded. Recover partial releases using [the release procedure](RELEASES.md).

### School Manager sign-in change on 26 December 2026

The approved change covered the existing API and the registered return route only. Render reported `6f5ec4e87b775aee832e00ade7b5d10959d60473` live at 07:58 UTC. The prior deployment of `2023036e25766927cdeb18c28df39b7346998a82` is retained. The API still points to the original repository and branch. Selecting an exact revision paused Render's automatic deploys. Leave those paused until the branch can serve X-Center ID and the existing classroom data. All 17 prior setting names remain present. The additional protected settings enable the existing registration, the shared classroom bridge and short-lived local preview pairing. No key was replaced.

At 09:55 UTC [Render deployed the roster repair](https://dashboard.render.com/web/srv-d6eoicq4d50c73ft20t0/deploys/dep-dcnotudckfvc73ejnak0) at `ff4d6526f1e3c4121ee71e368e2900e36ea71818`. The previous bridge revision `6f5ec4e` is retained. It can block new transfers involving incomplete rosters. Before considering a rollback, verify compatibility with any transfers or changes since the deployment. Preserve original classes and their recovery markers. A missing teacher or a dependent student record needs an administrator to reconcile the old roster, never a new account inferred from an email.

At 10:56 UTC Expo's stable alias moved to `smxreturn03` with the [website return fix](XCENTER_ID.md#website-return-route) from `40b6331d8bbb3e6d15df8455e198390c6cabdc28`. Keep that deployment as the recovery point for future website changes. The single-page app, worker and assets match the earlier `smxreturn02` deployment. No change was made to the API, client registration, permissions or mobile channels during this repair.

For an incident involving this callback only, first verify the live alias still runs the affected deployment and compare the preserved client inventory. The immediate predecessor `smxreturn02` has the same site files, but restoring its 302 can strand users on the consent form. Use it only to recover a more serious regression. The original `l357tu6ohf` predates the callback and service worker exception. Test the actual permission form return after recovery. A direct GET cannot detect a blocked form redirect. Validate each inventory separately. The verifier uses bounded retries and honors Hosting's HTTP 429 delay.

At 11:12 UTC [Render activated the exchange fix](https://dashboard.render.com/web/srv-d6eoicq4d50c73ft20t0/deploys/dep-dcnq1v8ae00c73ffqlrg) at `f948ad0d806ed8c4a7ac2fff3b4dcdf472e2bc33`. The app registration is unchanged. The running service now uses the corrected value for its existing confidential client. The previous API revision `ff4d652` is available for recovery. Keep the corrected setting when reverting code. Let pending sign-ins expire or restart them after a rollback because the prior revision cannot describe failed exchanges. This change required no classroom or account migration.

At 11:36 UTC [Render activated the transfer fix](https://dashboard.render.com/web/srv-d6eoicq4d50c73ft20t0/deploys/dep-dcnqcurtqb8s73ds8ag0) at `c153b2db4a187dd7df280b8e26c8fd5f949db719`. The live revision, liveness, readiness, authorization request, registered callback and cancelled return passed. The previous revision `f948ad0` remains available for rollback. It lacks request pacing and the new transfer recovery messages. Preserve the current settings and all partial classroom records. After a failed handoff, check the operation expiry without changing the lock. Once it expires, the owner can [resume with the same X-Center ID](XCENTER_ID.md#resuming-a-transfer). Never release another writer's lease or use a new account to take ownership.

For an API incident, suspend affected writes and check for transfers, new uploads, changed memberships and managed edits before reverting to the old revision. The old server cannot reconcile these records. If anything has moved, preserve both stores and restore a bridge-capable revision or repair forward. Never revert to an old writable copy of a transferred classroom. Use the retained Render deployment only if the legacy store remains authoritative and compatible. Keep the previous settings and original data until recovery checks pass. Confirm the exact revision with `/health/live`, check `/health/ready`, then use `node scripts/check-signin.js --live <revision>` from `server` for a bridge-capable revision. The old API cannot handle that sign-in test.

### Development website on 26 December 2026

The served development alias changed to `smtest681cf15` at 23:56 UTC after the stage and alias checks. A clean mobile-sized Chrome profile loaded 179 offline files in four groups, with 33 origin requests including 19 worker requests. No request returned 429 and the offline reload passed. Preserve `smtestb31af4dr2` for rollback. The approved stable callback remained at `smxreturn03`.

### Development website on 27 December 2026

At 01:02 UTC the development alias served `smtestd9777f5` from `d9777f55e7571004ad7f3a8b1a225b415428e911`. Its login page and worker matched the staged files. The [updated inbox and gallery checks](TESTING.md#hosted-inbox-and-school-feed) cover both a clean browser and a returning account. The next stage, `smtest487f5e3`, passed the same worker and offline gallery checks at 01:20 UTC.

At 01:31 UTC, the development URL served `smtestf6c551c` from `f6c551ca31ff436a86181b5ca984dc24774e6e77`. The control panel showed the new alias several minutes before the website did. Wait for the served revision and compare the login document and worker byte for byte with the staged files, then check the [offline reload and gallery](TESTING.md#development-browser-and-source-checks-27-december-2026). For rollback confirm the current deployment first, then move only `development` back to `smtest487f5e3` and repeat those checks. Keep the public callback, API and account data unchanged.

At 03:46 UTC the testing alias served `smtest52051017264r1` from `4ef6c5427f4808f7fc8ed0507a0199060b77415a`. The GitHub archive for run 52051017264 matched SHA-256 `7b22a5e73735a8e3038f90f4b1db5feb25da999b0175792e196f38695b99fb8e`. [Both the stage and testing alias passed](TESTING.md#development-website-at-4ef6c54-27-december-2026). For rollback verify `smtestf6c551c`, reassign the `development` alias only, then repeat the same checks against the public URL. The stable website, account callback and API stayed in place.

At 04:24 UTC the development alias served `smtest52054476531r1` from `a28e451e65f1fff16554299a8f73cc953479e57a`. The [verified web job](https://github.com/Xarber/school-manager/actions/runs/52054476531) supplied artifact 17954675290 with SHA-256 `de5d910d8179c684ab2afc33eff44ee7bac28f616d107b43c9d34735a3015c6a`. Verification included the [hosted offline and classroom checks](TESTING.md#source-checks-and-testing-scope-27-december-2026). The control panel response preceded the public switch by several minutes. Confirm the served files first. The verified rollback for this change is `smtest52051017264r1`. Reassign only the development alias and repeat the same checks if necessary.

At 04:53 UTC the development host served `smtest52056993156r1` from `f0b6d4cb7aa4722654e58e5a5fe00a3eb085834a`. The [tested site](https://github.com/Xarber/school-manager/actions/runs/52056993156) matched archive 17954988700, SHA-256 `936b3126eff44ef5e2fbf29c56c585ecd9994e72cd400811d3d06700878e2c9b`. The previous alias and immutable rollback target `smtest52054476531r1` agreed before the switch. The alias still served that prior version for several minutes. Only after the new root, entry script, worker, account return and manifest matched did the fresh browser check run. Both the staged and live development URLs passed with 33 site requests, 19 worker requests, 187 cached entries and no HTTP 429 or server error. The c153b2d API and callback passed another isolated consent cancellation. No rollout to the stable app, API or OTA channel.

### Testing site • 28 December 2026

At the first checkpoint the [development site](https://schoolmanager--development.expo.app/) served `70d2acdb842f3f8a7e9e696bc1c9d05b8b755044` from [web check 52096609768](https://github.com/Xarber/school-manager/actions/runs/52096609768). Verified artifact 17971003694, SHA-256 `9179602a6f872d9fea3b7ff01552692f3e756308cbf12dd1b79c7916566d9208`, the 239-file tree and project identity. Staged `smtest52096609768r1` with no alias. Confirmed the old development page and worker matched `smtest52056993156r1` before assigning only development. The old immutable deployment remains the rollback target.

The alias still returned the previous HTML for roughly five minutes. At 00:20 UTC the entry document, migration link, bundle, manifest, worker and both protected return cases matched the stage. Chrome displayed the sign-in and migration controls on both hosts. After taking each browser context offline, login reopened and all seven English light previews matched the recorded dimensions and SHA-256 at 390 × 844 and 1280 × 790. No throttling or server errors were observed in these checks. The live API at `9bfa8ae` passed readiness, issuer acceptance and isolated cancellation. The probe removed its handoff. No new consent or migration was attempted. The stable website, API and OTA channels were unchanged.

#### Second testing rollout at 01:38 UTC

[Run 52202215837](https://github.com/Xarber/school-manager/actions/runs/52202215837) passed 69 web cases. Matched artifact 18013416544 against SHA-256 `4898182d71dae2196caea19d217a3b3cad1e63035cdcc4162bee903f1673bd76`, 239 files and source `f2774874f91228d0617b0721a391b49e9109bcf3`. The [immutable stage](https://schoolmanager--smtest52202215837r1.expo.app/) passed the page, migration link, JavaScript, manifest, worker and callback comparisons. The earlier alias and the rollback deployment both matched `smtest52096609768r1` before activation.

Assigned only [development](https://schoolmanager--development.expo.app/) to `smtest52202215837r1`. The first request still reached the earlier delivery. A new check confirmed the exact stage and offline gallery in both layouts. The API probe completed issuer cancellation and deleted its temporary request. Keep `smtest52096609768r1` for rollback. Reassign only development if necessary and repeat the same checks. This delivery excludes the later server read optimization, production web and OTA.

## Incident response

SEV1 covers outage, data loss or confirmed compromise. Contain immediately, preserve restricted evidence, block impacted writes and coordinate recovery. SEV2 covers a major unavailable feature, repeated authentication failures or serious partial outage. Isolate that component and revert to its last verified compatible version. SEV3 covers smaller recoverable degradation. Record, reproduce with synthetic input and assign a fix. SEV4 covers minor problems without service impact.

Record UTC start, detection and recovery times, affected versions, anonymized impact, request IDs, response owner, mitigations and residual risks in a restricted incident record. Follow the controller's breach response procedure. Before closure add a regression check, verify the correction, document the cause and assign follow-up work. Never publish private records in a public issue.

## Backups and recovery

Target a recovery point within 24 hours and restoration within four hours for persistent records. Session tokens, codes and incomplete challenges must be invalidated after restoring a prior snapshot. Do not restore an expired consent or allow replay of a consumed code.

- Require a tested encrypted daily snapshot of service records, linked files and the legacy migration source on failure-isolated storage with 30-day rolling retention or a shorter approved school policy. Confirm the provider's recovery coverage for delegated containers separately. The service key must never be treated as authority to export individual private containers.
- Preserve the exact service revision, environment references and recovery access to essential secrets separately under restricted control. Keep an inventory of snapshot times, sizes and checksums outside the application. Do not put keys or backup archives in the repository.
- Before a cutover and at least quarterly, verify integrity, restore an isolated copy with delivery disabled, record elapsed time and reconcile owner, roster, file digest and revision counts. Verify an approved test user's private data with their consent, current authorizations and explicit sign-out. Destroy the temporary copy only through the approved retention process.
- Confirm the loss interval and get the data owner's approval for any destructive restoration. Retain the newer state for reconciliation. Verify revocations, duplicate bookings, enrollment ownership and verified attachments before enabling writes. If the provider cannot supply a safe point-in-time recovery, stop the cutover. The isolated test containers exercise application recovery only.

## Sign-in rollout checks

Reference the exact tested Git commit. The live endpoint reports `RENDER_GIT_COMMIT` on Render, or `BUILD_COMMIT` elsewhere, after validating a full SHA. Keep the existing Mongo URI, branch, JWT signing key, email and passkey settings in place. In parallel mode the process checks its provider configuration, reads the service health collection and discovers the issuer before listening. It connects without automatically creating Mongo collections or building indexes. Verify uploads separately before restarting a host with an ephemeral disk.

From `server`, run `node scripts/check-signin.js` to test a loopback API with the real provider and synthetic cancellation. Add `--api <commit>` to test the live API before moving the website alias. Use `--live <commit>` after the move to verify the entire route. These checks verify the revision, readiness, SDK authorization, private handoff and declined consent. They clean up only their own temporary transaction. Test an authenticated session with a consenting account separately.

### Disk-backed attachments

Before a parallel rollout the service now requires a populated source and checks all original upload metadata and class references before opening its port. An attachment stored only on the previous host or a reference without metadata stops startup. Preserve the running instance, recover and verify originals, then retry. Do not waive this check on an ephemeral host. The preflight is read-only. Recheck the counts before switching traffic and do not deploy during active file transfers.

For an old-client upload during parallel operation, the API validates file bytes, writes to the provider, checks the receipt and verifies teacher access again before publishing the legacy class reference. It stores a digest and provider-backed marker in the original file metadata. New clients use the same private resource record on migration. Never discard provider files during a rollback. A pre-transition binary cannot read new attachments by itself. Retain the compatible API revision and reconcile all writes made since deployment before allowing edits on an older binary.

## School media and badge deployment • 27 December 2026

Render service `schoolmanager-api` serves [9bfa8ae](https://github.com/Xarber/school-manager/commit/9bfa8ae6ee57223211eb8d20059f4179022b2654). The connected default branch still points to an earlier application. Leave automatic deploys off and select the tested commit explicitly. The current web callback, legacy bridge, account registration and general file policy are unchanged.

1. After [source verification](https://github.com/Xarber/school-manager/actions/runs/52094534761), an isolated API instance without the legacy database exercised the issuer and cancelled its own request. The previous live commit was `c153b2d`.
2. [First deployment](https://dashboard.render.com/web/srv-d6eoicq4d50c73ft20t0/deploys/dep-dcoeh2f40ujc739bonk0) kept both switches off. The commit, liveness, storage readiness, legacy handshake and cancellation through the registered website passed.
3. Saved only `CHAT_UPLOADS=true` without triggering a default-branch deployment. [Second deployment](https://dashboard.render.com/web/srv-d6eoicq4d50c73ft20t0/deploys/dep-dcoei4d6e07s73ailmsg) used the same revision. At 10:32 UTC the public connection check reported `chatUploadsEnabled=true` and `uploadsEnabled=false`. Both health checks and the registered return passed again. No error-level entries appeared in the immediate Render check. No real messages, school enrollments or invitations were generated.
4. To suspend new attachments, save `CHAT_UPLOADS=false` without deploying the default branch and redeploy this same verified commit. Confirm both flags are false, run the account check from the server directory and preserve all stored files and recovery records. Reads of existing attachments still require membership. For a service regression retain the [earlier working deployment](https://dashboard.render.com/web/srv-d6eoicq4d50c73ft20t0/deploys/dep-dcnqcurtqb8s73ds8ag0). Reconcile in-flight badge receipts, event edits and media references before reverting code. An earlier client cannot manage the new content. Prefer restoring the upload-disabled revision or a compatible fix.

### Testing rollout at 02:21 UTC

[The 71-case export](https://github.com/Xarber/school-manager/actions/runs/52207352436) at `667e502c41020eabef3ef63adfab7f09e7cf9021` supplied archive 18015102029. SHA-256 `ac1f6946188de7a0d59e66258b12dd90828340dd6dfb42609a682b6f26ccef93` and 239 files checked on the external volume. Before the switch, verified [rollback](https://schoolmanager--smtest52202215837r1.expo.app/) and its match with the development alias. Validated the separate [candidate](https://schoolmanager--smtest52207352436r1.expo.app/) before assigning development.

The [testing alias](https://schoolmanager--development.expo.app/) served the candidate's HTML, migration route, worker, manifest, entry bundle and callback. Fresh Chromium on the candidate and alias showed sign-in and linking controls and read the seven English light previews in each web layout offline. The alias check finished at 02:21 UTC. The previous delivery `smtest52202215837r1` remains available for rollback. No production website, API, OTA or credential change in this switch.

At 02:27 UTC the service on testing revision `0ee3581` (same server as `1129011`) ran in isolation with a temporary session key, legacy database disconnected and workers disabled. The isolated service and the existing live API `9bfa8ae` each passed connection, liveness and readiness, X-Center ID registration and callback acceptance, and the controlled cancellation return. Both checks removed their test requests and issued no account or session. These checks do not repeat consent, account migration or real student storage writes. Live activation of the feed read improvements is pending approval.

### Approved timeline read scheduling • 29 December 2026

The owner approved only the tested timeline read optimization. The diff from `9bfa8ae` to `4ddae6a` schedules provider reads, coalesces compatible waiting work and limits concurrent timeline access. No server dependency or storage schema changes. The tested server tree was `4aa162db238c5605d23a743f7daa5e0fd0776a6f` in both the [source checks](https://github.com/Xarber/school-manager/actions/runs/52415196205) and the selected API revision.

The live predecessor and isolated candidate both passed readiness and the provider handshake through cancellation. The isolated candidate used a fresh signing key with the legacy database disconnected and workers disabled. A specific commit deployment on the existing service went [live at 00:20 UTC](https://dashboard.render.com/web/srv-d6eoicq4d50c73ft20t0/deploys/dep-dcpfp4vb9u1s73b2vlig). The public API reported `4ddae6ab93783095d4ec0575e79570cbf353ba38` and storage ready. The registered callback returned to the site, only the probe's temporary transaction was removed, and an unauthenticated timeline request returned 401 with the testing origin allowed. Chat and school feed uploads stayed enabled and general uploads stayed disabled. Two initial queries returned no error-level application logs. No production stress traffic or real enrollment.

If access, sessions or readiness regress, restore the [previous deployment](https://dashboard.render.com/web/srv-d6eoicq4d50c73ft20t0/deploys/dep-dcoei4d6e07s73ailmsg) using Rollback in the existing service. Alternatively redeploy the specific commit `9bfa8ae6ee57223211eb8d20059f4179022b2654`. Check the live revision, both health checks, denial of anonymous reads, both flags and the registered return. Leave the default branch and automatic deployment settings alone.

### Development website at 3038c06

On 29 December 2026 [run 52423337892](https://github.com/Xarber/school-manager/actions/runs/52423337892) passed 72 browser checks. Archive 18103258497 came from `3038c06cab17353c8c2ce82c8552dd30cbf63e23`, SHA-256 `26d1c3856dcb0e6b4d12336547bb2b2c09434a443ad2665a4784c898c8f44988`. Verified the archive, [staged delivery](https://schoolmanager--smtest52423337892r1.expo.app/) and prerequisite rollback. Assigned only the development alias at 01:24 UTC. A request still saw the old version while the alias propagated.

At 01:30 UTC [development](https://schoolmanager--development.expo.app/) served the expected HTML at root, migration and Registry → Subjects, the manifest, service worker, entry and common scripts. Both X-Center ID return probes passed. Chrome 159 checked linking and sign-in controls, the keyboard tour, Home, navigation and creating, deleting and restoring an offline guest subject. 19 unique worker downloads, 188 cached files and 7 English light previews in each web layout. No browser errors or live account changes. The public website remained separate. Recovery for this change is to assign `development` back to `smtest52207352436r1` and repeat the [earlier checks](#testing-rollout-at-0221-utc).

### Development website at 6ec30db

On 29 December 2026 [run 52431345632](https://github.com/Xarber/school-manager/actions/runs/52431345632) exported `6ec30db25ca235954fccf4ed71dfaf50ae3f4342`. The archive (18107651443) matched SHA-256 `b15ba0e0a4b29658bad43cfb877c0aa5c57eeb9dd6e2f4dedb38c6303646b39d`. Published the checked files without source maps to [smtest52431345632r1](https://schoolmanager--smtest52431345632r1.expo.app/) and ran the guest checks there before assigning only the development alias at 02:26 UTC.

After propagation, [development](https://schoolmanager--development.expo.app/) matched the staged root, migration, Subjects, manifest, worker and startup scripts. Both X-Center ID return probes passed. At 02:35 UTC Chrome repeated offline setup, both planner shortcuts and recovery after subject deletion. [The update test](TESTING.md#hosted-planner-and-session-29-december-2026) kept an older tab's draft intact. The separate public homepage retained its earlier digest prefix `bdbaf4d6382d`. No release, OTA or API change accompanied this deployment.

To recover, assign `development` to `smtest52423337892r1`, verify the [previous deployment](#development-website-at-3038c06) and exercise an update from an existing tab without discarding local work.

At 02:50 UTC Chrome 159 exercised the rollback using the two downloaded, checked site exports behind the same loopback origin. After opening a lesson editor on `6ec30db`, the server switched to `3038c06` and the second tab applied the waiting worker in Settings. The first tab retained its draft. Saving offline, opening the planner, returning Home and reloading on `3038c06` kept the lesson. Zero outside writes and zero page errors. Both local previews closed. This rehearsal did not change any hosted alias.

At 02:42 UTC the live API still reported `4ddae6a`, responded to both health checks and exposed chat uploads with general uploads disabled. Render retained `9bfa8ae` and reported no error or fatal application messages over the observed deployment interval. This check covers the app logs available at inspection time.

### Development website at 344c2e2

On 29 December 2026 [run 52436543443](https://github.com/Xarber/school-manager/actions/runs/52436543443) exported `344c2e253e31e8f8281f7cabf41847127784603a`. Verified archive 18109766890 against `sha256:bdd42b9d5ad70918d1e72d50bb08e54b731a69c742df828d29d64ce648f6bd05`. Only `development` was moved. The CLI acknowledged `smtest52436543443r1` before the alias changed. The previous index was still present at 03:11:11 UTC. The live entry, worker, scripts, return probes and both direct routes passed at 03:11:34 UTC. See [the two-tab rehearsal](TESTING.md#testing-website-and-simulator-handoff-29-december-2026). The public website and mobile delivery channels stayed unchanged.

At 03:15 UTC a fresh integrated browser tab restored the migrated session. The account picture, full name, handle and verified email appeared. Manage account exposed sync controls. No profile or classroom information was changed or recorded.

For recovery, first check that the development alias still identifies `smtest52436543443r1`. Reassign only that alias to [the previous site](#development-website-at-6ec30db) at `smtest52431345632r1`, then verify its index, scripts, worker, sign-in return and offline work. Stop if a different site has replaced either one.
