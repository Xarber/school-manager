# School Manager overhaul

Branch: `test/school-manager-overhaul`. Base: existing development branch.
Scope: user-requested README roadmap, X-Center ID replacement and UADS.

| ID | Work | State | Dependencies / next |
| --- | --- | --- | --- |
| SM-01 | Existing project inventory, SDK and registration | In Progress | Registration confirmed by user. Pinned SDK installed. Issuer discovery and service database read/write/revision checks passed. |
| SM-02 | Primary X-Center ID login, session, migration, AccountOverview, full profile | In Progress | Callback, pickup, AccountOverview and fresh legacy verification/link flow are implemented. Verify isolated migration and profile on web and native. |
| SM-03 | X-Center service storage, private user container, data migration | In Progress | Database key verified. Service data and private preferences implemented in part. Inventory and reconcile remaining legacy records before cutover. |
| SM-04 | Friends list and chat/class/school feeds | In Progress | Optional friend import, direct and group conversations in source. Verify consent and live recipient access. |
| SM-05 | School verification and institutional email | In Progress | Institutional email, single-use QR, events and school management in source. Verify camera and live mail. |
| SM-06 | Resources/link/file upload | In Progress | Linked and uploaded resources use verified service storage. Device upload/download and legacy file migration remain. |
| SM-07 | Scheduled exams, restricted recipients (SEN/DSA) | In Progress | Recipient selection and read enforcement implemented, with unit coverage. Verify booking UI and API across roles. |
| SM-08 | Offline sync and local guest class | In Progress | Offline subjects, lessons and homework creation implemented. Versioned replay tested with substitutes. Verify guest and managed runtime flows. |
| SM-09 | Personal homework and exams, grades and goal calculations | In Progress | Private account data, local/offline operation |
| SM-10 | Teacher requests and parent accounts | In Progress | Explicit approval and safe role boundaries |
| SM-11 | Search, filters, local LLM and study sessions, exercise PDF and resource summaries | In Progress | Existing AI implementation and on-device runtime review |
| SM-12 | Calendar integration, push, home-screen quick actions | Queued | Existing native integrations; actual device validation |
| SM-13 | Schools, events, school documents/modules, administration, attendance | In Progress | School verification, staff authorization, privacy |
| SM-14 | Custom server hosting and trust | Queued | Tauri, deployment and trust boundary |
| SM-15 | Feedback/ideas, optimization, themes/icons and animations | In Progress | Existing design, lint and features |
| SM-16 | UADS infrastructure and release readiness | In Progress | Registry, schema and validator in source. Structural validation passed for 52 sections. CI and functional gates remain. |
| SM-17 | Final validation and integration | Queued | All implementation/independent preparation before build; preserve established channels |
| SM-18 | Voter feedback and layout usability | In Progress | Offline entry, creation and README quick start implemented. Verify actual guest flow and review desktop styling and theme discovery. |
| SM-19 | Android picker crashes | In Progress | Date picker wrapper and Android subject rows implemented. Schedule subject controls replaced. Test on Android. |
| SM-20 | PWA landing, onboarding and changelogs | In Progress | Root landing, tour and release archive in source. Validate install/offline and add platform screenshot evidence, release tooling and Developer Mode notes. |

No project folder or worktree created. Existing user-owned DS_Store changes are excluded. No production changes or credential rotation authorized.

## 2026-12-06 usage checkpoint

Paused under UADS §0 with weekly usage at 9% remaining and reset scheduled for 11 December at 13:13 CET. No reset credit was available. With more than four days before reset, the weekly minimum is 20%. The five-hour window had 43% remaining and resets at 19:52 CET on 6 December.

The user explicitly requires an existing School Manager login for migration. Prioritize SM-02 on resume. The migration entry currently opens the existing email-code and passkey UI. The next edit is to send successful legacy authentication directly to the X-Center ID linking step, carrying the active verified legacy session. Audit which legacy credentials can authorize a permanent link, ensure parent sessions cannot link a student's account, and test that the same School Manager ID, classes and data survive linking. Verify sign-in, cancellation, recovery and replay in a controlled environment before integrating the authentication implementation.

Prior local checks passed for TypeScript, five API tests, UADS structure, issuer discovery, and an isolated service database write/read/revision conflict and cleanup. Live account migration, browser and native flows, remaining roadmap work and release checks are open. Build gate stays closed under §8.

Checkpoint commit d84bfdc (UADS configuration and validator) was pushed to and verified on origin/testing. Hardware signing returned "device not found" so the commit is unsigned under §36. The working implementation and queue remain in the original checkout on test/school-manager-overhaul. The unfinished authentication code is excluded from testing until the migration authorization review is complete. No application build was started.

## Resumed work

The user waived the weekly threshold and requested fixes based on voter reviews, Android picker crash investigation, and UADS landing, onboarding and changelogs with PWA support retained. The next steps are the remaining independent tasks followed by verification on web and native under §8. The review notes are historical reports, so changes focus on observed gaps in this checkout.

## 2026-12-06 five-hour checkpoint

Paused under UADS §0 at 4% remaining in the five-hour window, resetting at 19:52 CET on 6 December. Weekly remaining was 3%, resetting at 13:13 CET on 11 December. The explicit weekly override remains in effect. Neither window was reset.

API implementation is in 745ec3b. App implementation is in 6fa703a. Source verification passed TypeScript, seven server tests, two offline-class tests, JavaScript syntax, and ESLint with 147 warnings and zero errors. The service SDK passed an isolated read/write, revision conflict and cleanup check. ADB found no devices and the Apple command-line installation has no simctl. Browser flows, installed device flows, fresh screenshots and full runtime integration remain unverified. No application builds or releases have been started.

Resume by reconciling the remaining storage migration and shared sync work, then exercising the demo's normal guest subject/lesson/homework path and the signed-in migration path. Continue independent roadmap items before the §8 build gate. Test the updated Android date and subject pickers on a connected build. The queue retains the full roadmap and the current feedback requests.

## 2026-12-21 continuation

Resumed from 05af1b6 on the existing branch. Developer Ideas is empty. The host reports ordinary usage allowed and no five-hour measurement. The user waived the weekly threshold. No reset performed.

The implementation order groups dependent items from the table above. First protect offline work, account boundaries and credentials (SM-02, 03, 08, 14). Use private app records for owner data and service records for shared content. Verify migration with two isolated accounts, failure and retry, access denial, and a simulated reconnect. Retain the old source for recovery. Then complete shared classes, exams, resources, schools, roles, family and messaging (SM-04–07, 10, 13). Next finish private planning, search/study, platform actions and the voter feedback (SM-09, 11, 12, 15, 18–20). Check language, focus, appearance, large screens and Android lifecycle at the changed entry points. Update the documentation, requirements and test evidence for each batch. Run source checks independently. Production data, release branches and publishing remain untouched. Reconcile available targets and the build gate before runtime and release checks (SM-01, 16, 17).

### Identity and storage implementation

SM-02, SM-03, SM-04, SM-07 and SM-08 remain in progress. Isolated API checks exercised the callback, cancellation, replay, refresh, revocation and migration from a temporary MongoDB instance, including account, class and lesson IDs. Role and roster checks, concurrent booking, private plans and friendship revocation passed in loopback tests using a substitute SDK container. Real issuer consent, native and browser sessions, migration of production records, storage reconciliation, school verification and client integration still require evidence. The build gate is closed while independent implementation continues. Dependency work is recorded in ab8d9be.

### School and family access

2f606dd implements the managed server and offline revision contract. For SM-04–07, SM-10 and SM-13 the server now supports institutional challenges, QR admission, events, document and form access, family approval, teacher requests, feedback and reversible administration. Loopback API regression tests covered expiry, duplication, cross-account isolation, stale revisions, file round trips and revoked access. Mobile, browser, real SMTP and issuer checks remain outstanding. SM-14, SM-16 and the remaining client work continue before the application build gate.

### Account and offline client

SM-02, SM-03, SM-07 and SM-08 now include the account overview, fresh profile and photo, secure browser and native sessions, the explicit legacy proof route, scoped caches and revision-checked replay. 7f238a8 supports the Android return and browser origin checks. a5d5e18 aligns Expo SDK 58 modules. Nineteen API tests and thirteen app tests passed with TypeScript and Expo dependency verification. See TESTING.md for environment limits. Real login, device handoff, provider recovery and user-facing sync conflicts still require runtime evidence. Continue SM-04–07, SM-10 and SM-13 in the app. No release or deployment started.

### Timetable and picker batch

e6acc12 was integrated into local and remote testing. SM-18 and SM-19 moved ahead of school UI because the same date and subject controls serve events, exams, study and planner forms. The offline subject Save button still required a server despite local persistence being implemented. That gate is fixed. The native dropdown in schedule editing, invalid browser date transitions and a mutation of the weekly schedule were removed. The shared controls and timeline passed 16 client tests and TypeScript. Android is blocked on an available target and web evidence waits for the build gate. Next resume the school and family UI.

### School, chat and resources client

c3537dc covers the picker and timetable changes. SM-04–06 and SM-13 include school directory, verification, school office, events, consent-based import, conversations, moderation and shared files. The school feed had an unbound moderator identifier during development. Fixed and exercised by the school integration test. Twenty server and nineteen client tests, TypeScript and targeted lint passed. Live account, native permission, device transfer and online chat checks remain. Next implement register, family, role requests, app administration and feedback.

### Family, management and register

ed741eb was pushed and verified on testing. SM-09, SM-10, SM-13, SM-15 and SM-18 now include subject teams, teacher requests, family sharing, feedback, directory actions, grades, goals and daily attendance. Archival is reversible. Twenty-two API and twenty-two client tests passed, including retries, corrections and multiple teachers. TypeScript passed. UI and live multi-account verification remain open. Next finish examination booking and the private planner. No release build or deployment has been launched.

### Scheduled exams

Register and family work is in fedf9c5. SM-07 now supports roster management, cancellation and atomic moves. Twenty-four server tests and twenty-three app tests passed, with TypeScript and focused lint. The server suite includes simultaneous booking, hidden exams, teacher and student permissions, stale cancellation and full destination slots. Native and browser UI verification remain open. Next implement SM-09 and SM-11 with one private record layer for planning and study.

### Private planner and agenda

7a0fc01 was integrated into local and remote testing. SM-08, SM-09, SM-11 and SM-18 include private planning, offline edits, day and subject filters, scheduled booking time, a first-subject entry and an interactive dashboard. Thirty-three client tests and TypeScript passed. A settings draft previously hid a newly loaded profile and roster. It now applies only its editable fields. Remaining work includes the search and study interface, local model and document tools, platform integrations, presentation and runtime validation. No application build has been started.

### Document text

SM-06 and SM-11 now expose verified PDF text only to current class or school members. A single-page PDF fixture caught a cleanup incompatibility with unpdf 3.1.0. Correcting it restored extraction. Integrity, denial, stale revisions, deleted records and invalid PDFs are covered. Next connect local study, practice PDF creation and search. No issuer or device sessions were used.

### User-requested checkpoint and 24-hour pause

Pause requested 2026-12-21 21:09:48 UTC. Resume no earlier than 2026-12-22 21:09:48 UTC (22:09:48 Europe/Rome) unless the user changes that instruction. All remaining implementation is paused at the user's request. No automatic release, deployment or build.

- f0ea92f covers the agenda and planner. ffe60e9 covers authenticated PDF text extraction. SM-11 is partially implemented. The checkpoint includes the study helpers and PDF writer, without UI wiring or model execution. Next add repeatable tests for the study logic and PDF generation, then implement the owner-scoped local index and connect the existing Search tab routes, on-device model adapters, study history and resource summaries. Continue the remaining queue, including SM-12, SM-14–20, before the build gate.
- 33 app tests and 24 server tests passed. TypeScript and focused lint for the three study modules passed. An in-memory test generated and reopened a three-page PDF with Italian accents in Node. An earlier VM test crossed JavaScript realms, which pdf-lib rejects for page dimensions. The same-runtime test passed. Native and browser PDF export, real accounts, live mail, device pickers and full platform verification remain open. The app dependency audit still needs review. No release claims.
- The hardware signing key was unavailable, so checkpoint commits are unsigned. The two existing Finder metadata changes remain outside the checkpoint. Local server credentials remain ignored. Preserve the overhaul branch and fast-forward testing only.
