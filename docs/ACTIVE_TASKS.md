# School Manager overhaul

Branch: `test/school-manager-overhaul`. Base: existing development branch.
Scope: user-requested README roadmap, X-Center ID replacement and UADS.

| ID | Work | State | Dependencies / next |
| --- | --- | --- | --- |
| SM-01 | Existing project inventory, SDK and registration | In Progress | Registration confirmed by user. Pinned SDK installed. Issuer discovery and service database read/write/revision checks passed. |
| SM-02 | Primary X-Center ID login, session, migration, AccountOverview, full profile | In Progress | Callback, pickup, AccountOverview and fresh legacy verification/link flow are implemented. Verify isolated migration and profile on web and native. |
| SM-03 | X-Center service storage, private user container, data migration | In Progress | Database key verified. Service data and private preferences implemented in part. Inventory and reconcile remaining legacy records before cutover. |
| SM-04 | Friends list and chat/class/school feeds | In Progress | Friend import and direct/class chat in source. Verify consent and recipient access. School feed remains queued. |
| SM-05 | School verification and institutional email | In Progress | Exact verified institutional email domain and one-use code are in source. QR flow and administrator UI remain. |
| SM-06 | Resources/link/file upload | In Progress | Linked and uploaded resources use verified service storage. Device upload/download and legacy file migration remain. |
| SM-07 | Scheduled exams, restricted recipients (SEN/DSA) | In Progress | Recipient selection and read enforcement implemented, with unit coverage. Verify booking UI and API across roles. |
| SM-08 | Offline sync and local guest class | In Progress | Offline subjects, lessons and homework creation implemented. Shared record replay and conflict handling remain. |
| SM-09 | Personal homework and exams, grades and goal calculations | Queued | Private account data, local/offline operation |
| SM-10 | Teacher requests and parent accounts | Queued | Explicit approval and safe role boundaries |
| SM-11 | Search, filters, local LLM and study sessions, exercise PDF and resource summaries | Queued | Existing AI implementation and on-device runtime review |
| SM-12 | Calendar integration, push, home-screen quick actions | Queued | Existing native integrations; actual device validation |
| SM-13 | Schools, events, school documents/modules, administration, attendance | Queued | School verification, staff authorization, privacy |
| SM-14 | Custom server hosting and trust | Queued | Tauri, deployment and trust boundary |
| SM-15 | Feedback/ideas, optimization, themes/icons and animations | Queued | Existing design, lint and features |
| SM-16 | UADS infrastructure and release readiness | In Progress | Registry, schema and validator in source. Structural validation passed for 52 sections. CI and functional gates remain. |
| SM-17 | Final validation and integration | Queued | All implementation/independent preparation before build; preserve established channels |
| SM-18 | Voter feedback and layout usability | In Progress | Offline entry, creation and README quick start implemented. Verify actual guest flow and review desktop styling and theme discovery. |
| SM-19 | Android picker crashes | In Progress | Date picker wrapper and Android subject rows implemented. Check schedule subject picker and test on Android. |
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
