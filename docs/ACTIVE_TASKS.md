# School Manager overhaul

Branch: `test/school-manager-overhaul`. Base: existing development branch.
Scope: user-requested README roadmap, X-Center ID replacement and UADS.

| ID | Work | State | Dependencies / next |
| --- | --- | --- | --- |
| SM-01 | Existing project inventory, SDK and registration | Verified | Inventory in ARCHITECTURE.md, pinned SDK, issuer discovery and registered service probes checked. Refresh with release changes. |
| SM-02 | Primary X-Center ID login, session, migration, AccountOverview, full profile | Implemented | 4faabc2 and 0f249f9 unify the phone handoff and require fresh proof for legacy key changes. The 58607d3 export passed legacy email, virtual USB key registration, rename, exchange and both links with the original class and lesson URL. Check live consent, actual native handoff and hardware keys. |
| SM-03 | X-Center service storage, private user container, data migration | Implemented | 2ea1154, 5cfa555 and fc5c17a. Simulated user-container conflicts, lost receipts, legacy continuity and account isolation passed. A production source and recovery rehearsal need separate authorization. |
| SM-04 | Friends list and chat/class/school feeds | Implemented | ed741eb and 2dfe442. Two isolated browser accounts imported friends and exchanged messages. Check real provider grants and device delivery. |
| SM-05 | School verification and institutional email | Implemented | 8a7d566, ed741eb and e035edd. Verified domain, email, one-minute office code and denial after suspension in Chrome. Live delivery and camera scanning remain. |
| SM-06 | Resources/link/file upload | Implemented | 2ea1154 and 548bf1c. Chrome round-tripped PDF bytes and worked with summaries. Test the native file flows and the real user container. |
| SM-07 | Scheduled exams, restricted recipients (SEN/DSA) | Implemented | See SM-21. 301786c refreshes priority access and hides revoked work when returning to an open agenda. The three-account regression passed. |
| SM-08 | Offline sync and local guest class | Implemented | c3537dc, e6acc12, 1a007b0, fc5c17a and 035f509. Android Emulator passed cold recovery including removal and restoration. Chrome passed two-tab lesson creation and draft preservation, deletion, conflicts, reconnect and device sign-out. Verify on iOS and physical hardware. |
| SM-09 | Personal homework and exams, grades and goal calculations | Implemented | f0ea92f and fedf9c5. Grade calculation checks passed. Shared grades and class visibility checked in Chrome. Check personal planner and grade targets on devices. |
| SM-10 | Teacher requests and parent accounts | Implemented | fedf9c5, bef37b7, d5603b3 and feccfff. Browser approval, immediate class creation, return, family grant and revocation passed in Chrome. Check role refresh on devices. |
| SM-11 | Search, filters, local LLM and study sessions, exercise PDF and resource summaries | Implemented | 43c84e6 and 548bf1c. Search and worksheet tests and Chrome summary and PDF checks passed. Local model runs need compatible devices and weights. |
| SM-12 | Calendar integration, push, home-screen quick actions | Implemented | 44f44be, 9f57933 and 16947c5. Six calendar and shortcut checks passed, including disabled modules and source-specific routes. Device notifications, calendar permission and launcher activation remain. |
| SM-13 | Schools, events, school documents/modules, administration, attendance | Implemented | 8a7d566, fedf9c5 and e035edd. Browser workflows passed for events, forms, messages, admission, demotion, suspension, restoration and school management. Live institutional flows remain. |
| SM-14 | Custom server hosting and trust | Implemented | d71c6ad, 7095065 and b249092. Browser lab verified signed identity, rejection of unavailable servers, switching, restoring the default and tab separation. Linux build and isolated login handoff passed. Check an independently authorized instance and native restoration. |
| SM-15 | Feedback/ideas, optimization, themes/icons and animations | Implemented | 4883cdc, 1a9c7d4 and a33decc. Check guest and managed layouts, physical icon changes and motion. |
| SM-16 | UADS infrastructure and release readiness | In Progress | f346058 added documentation, AGPL metadata and task structure tests. Validate the latest revision and record scoped results. |
| SM-17 | Final validation and integration | In Progress | 9badc5b passed source CI with 207 client tests, 67 server tests and one isolated browser session. All 31 exported browser journeys passed. Linux captured 24 views. Check Apple, Android, the assembled export, installed PWA and outstanding access limits. |
| SM-18 | Voter feedback and layout usability | Implemented | 345e7ef, ea667c7 and 4a78394. Chrome passed guest creation, keyboard sidebar, small screens and tour. Check install behavior, mobile platforms and the packaged desktop. |
| SM-19 | Android picker crashes | Implemented | 0134915, 78be8c7 and f49e4f8. Both API 35 emulators passed the repeated date, time and file picker checks. Verify on affected physical devices. |
| SM-20 | PWA landing, onboarding and changelogs | In Progress | The 48 browser and 24 Linux desktop records are current at 840cba1. Chrome 124 reached the installer but did not expose a Home Screen icon. Confirm the new two-stage install and offline restart. Pending Apple and Android checks and final desktop PWA. |
| SM-21 | Timetable-based scheduled exams and DSA priority | Implemented | fa57473, 7d6f2b4, 301786c, ba88577 and 4799daf. All 30 Chrome journeys passed, including three roles, draws, swaps, moving a group, an outdated preview, clearing future seats and My bookings. Check native delivery and simultaneous physical clients. |
| SM-22 | Keep views clean and focused throughout the overhaul | Implemented | ea667c7, 4868318 and ca26671. Checked menus, responsive routes and 200% zoom in Chrome. Desktop WebKit and Android phone renders reviewed. Finish device checks. |
| SM-23 | Add clear, confirmed delete actions for classes, subjects, lessons and related records | Implemented | c0c8149, c52a2e8, 1a007b0 and aa10bbc. Chrome passed confirmed removal, filtered trash, restoration, offline recovery and leaving a class with different roles. Android guest 51899195337 passed a real restart, removal and restore without losing homework. Check iOS and physical clients. |
| SM-24 | Restore and verify special theme behavior | Implemented | 55fa13c, 5df13a1, 4305556 and 91a2517. Chrome verified private assignments, exclusivity, exit, the scoped corner, favicon and offline asset isolation. Android phone and tablet changed and restored launcher aliases. Both simulators stalled at the Apple callback. Recheck with the dedicated confirmation step. Physical icons remain untested. |
| SM-25 | Fix broken web sidebar | Verified | 345e7ef and ea667c7. Chrome 159 passed the geometry, keyboard, route and resizing checks for click, keyboard and layout changes. |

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

### SM-21 — Scheduled exams and DSA priority

Added 2026-12-21 during the requested pause. No implementation or verification yet.

- Review [interrogazioni-programmate](https://github.com/Xarber/interrogazioni-programmate) and match its scheduling and booking behavior. Identify gaps against SM-07 before changing existing flows.
- Automatically propose dates and times from the selected subject’s **Orario scolastico** so teachers do not have to enter each slot manually. Check multiple weekly periods, missing timetables and schedule changes without disturbing existing reservations.
- Let authorized teachers designate priority students (DSA), apply priority to shared exams, and create priority-only exams. Allow homework and lessons to be assigned exclusively to priority students as well.
- Verify eligibility on the server and in the app, including booking, rescheduling, class lists, calendars, search, offline caches and notifications. Keep DSA status private from classmates. Test both eligible and noneligible students and preserve ordinary class assignments and existing restricted exams.

### SM-22 — Keep views clean and focused

Keep the main task and frequently used actions easy to find. Group secondary actions in a labeled menu when they are quick choices. Give complex workflows and advanced settings their own screen when they need more space. Avoid rows of competing buttons and unnecessary nesting.

On resumption, review existing views as well as new work. Check that first-time users can still find essential actions such as adding a subject or lesson, including offline. Verify keyboard and screen-reader access, large text and narrow screens. No implementation or verification yet.

## 2026-12-23 resumption

Resumed from ede33ab on the original branch. The user ended the pause, kept the weekly override and prioritized SM-21 and SM-22. No five-hour metric is available. The project Ideas file remains empty. No connected Android device or simctl was found. The Mac reported 586 MiB free. Only generated Expo image cache entries in this project were cleaned. Preserve the user's assets, Finder changes and local credentials.

1. SM-07, SM-21 and SM-22 come first because visibility affects all downstream search, calendar and notification surfaces. Model the reference campaign tests, enforce class-scoped priority on the server, support hidden and paused bookings and derive candidate slots from the subject timetable. Test early opening, timeouts, permission removal, direct reads and unchanged existing seats. Keep secondary controls behind disclosures.
2. Finish SM-11 from the checkpoint, then SM-12 and the remaining privacy, migration and school workflows. Review web and native identity handoff against the installed SDK and official app links. Test client and API isolation and role changes.
3. Finish SM-14–16 and SM-18–20 with SM-22 throughout. Test routes, screen accessibility, offline behavior, update metadata, quality gates and release tooling. Reconcile all 22 items before SM-17 application builds. Keep the existing distribution and deployment boundaries.

Applicable controls include UADS-SEC-021 and 043, DATA-012 and 020, UI-017, 018 and 037, PLAT-032 and 036, QA-022, 023 and 041–052 as classified in the registry. Source checks remain independent of application builds under UADS-CI-008.

### SM-21 server controls

Reused the schedule and assignment records after reviewing the reference README, CampaignService and campaign tests. Priority access, general opening, manual lock, hiding, exclusions, teacher-only rosters, assignment restrictions and grade checks are in source. All 28 API tests passed, including an early release after a booking, cancellation, timeout, hidden items, roster edits and redaction. An initial response-shape regression was corrected by putting the cache policy on the response envelope. Client timetable setup, reminders and device checks follow. No deployment.

### Timetable and classroom editor

fa57473 contains the server controls. SM-07, SM-21 and SM-22 now include a shared assignment editor, teacher priority roster, subject timetable suggestions, campaign controls, private booking, exclusions and expandable management. See TESTING.md for the time-zone and request checks. The user authorized cleaning regenerable development caches. Removed about 103 MiB of older Node and Metro cache files. Disk availability is still fluctuating under 500 MiB. No dependencies or source files were removed. The external Xcode installation became accessible after the drive mounted. Continue with SM-11, SM-12, and the remaining UI and verification queue. Build gate stays closed.

### Search and study

SM-11 now includes local search, generated and extractive study tools, private sessions and progress, grade-based revision topics, resource text and PDF export. See STUDY.md. TypeScript, targeted lint and 41 client tests passed including 5 new checks. Real inference, on-device sharing and browser interaction are pending. SM-22 puts controls inside record details and resource rows. The write that failed when disk space ran out was retried and checked. Cleared approximately 960 MiB of regenerable compiler module caches and older Node, Metro, tsx and npm package caches with user permission. The user freed additional space and 10.2 GiB is now available. Next implement SM-12 including the SM-21 delivery rules.

### SM-12 and SM-21 delivery

Study changes in 43c84e6 are verified on origin/testing. Server source now supports opt-in, session-bound Expo and browser push addresses, generic class notices, booking phases, reminders, coordinator milestones, retries and receipts. All 34 API tests passed including five isolated notification tests. No real pushes were sent. The server production dependency audit returned zero findings. Next wire permissions, notification settings, calendar and shortcuts in the app.

### Device features

44f44be contains the server worker. SM-12 and SM-21 client integration covers launcher shortcuts, explicit calendar copies, opt-in Web Push and Expo settings, tap routing, and rejecting stale renewal after opt-out. Tests and outstanding device evidence are in TESTING.md. Opening shortcuts raised a separate lock concern. The prior guard ran only on the entry route and treated unavailable biometrics as success. Correct this before returning to migration and authentication verification. No application builds or real notifications.

Device integration reached origin/testing at 9f57933. SM-02 and SM-12 lock follow-up covers root and deep-linked routes, checks the OS result before unlocking and requires device authorization to change the setting. Three policy tests passed. Continue the official login handoff review, protected grants and migration inventory.

### Login handoff and release identity

437becc covers the native lock. SM-02 now handles an exact HTTPS Android return, same-origin browser reads and explicit in-app confirmation after an approved browser handoff. Five app and five API tests passed, including original account migration. TypeScript and targeted lint passed. The published v1.0.5 APK matched the GitHub SHA-256 digest and identified a debug certificate. Verified production App Links and updating that package in place are blocked on an authorized release signing and data continuity plan. No signing material, runtime service or release changed. The Mac now has over 9 GiB available after the user's cleanup. No additional cache cleanup is necessary.

Next check account recovery and scope changes against the SDK, abandoned login cleanup and safe interrupted imports. Release validation and physical-device tests remain separate.

### SM-02, SM-03, SM-06 and SM-14

19074c7 reached origin/testing. 7c769c7 restored both invitation formats. 5cfa555 and 2ea1154 cover expiring credentials, safe retries, transfer verification and the source inventory script. See TESTING.md for scoped evidence. No live imports, credential changes or mail were attempted. The most recent server suite passed 44 checks.

For SM-14 use each installation's independent X-Center registration and service container. A code shared by the operator pins its HTTPS origin and public server key. Test a fresh challenge before activation and on reconnect. Keep the default server usable, forbid switching active accounts, avoid forwarding cookies or tokens during tests and separate session storage by deployment. Use the existing Tauri shell for server management with independent operator authorization. Desktop runtime checks need an installed Rust toolchain or an authorized remote build. Do not start a build until SM-17.

### SM-14, independent hosting

d71c6ad implements the optional server proof and operator API. The client now verifies proof and callback ownership before sending credentials, binds a server switch to a signed-out state and guards desktop sign-in separately. The API and client adapter tests passed. No operator credentials were generated. No development server or deployment was changed. Finish wiring the developer entry and verify desktop UI when a Rust build is available. See HOSTING.md and TESTING.md.

### SM-15, SM-20, developer access

7095065 covers the client and desktop server controls. Developer Options now provide access to the server list, redacted diagnostic summaries and a searchable technical history. The four focused developer tests passed for triple taps, tab and inactivity expiry, redaction and ancestor selection. The generated developer archive matched Git with all five published app entries. Browser and native route validation remains. Continue with offline Ideas, screenshot tooling, the remaining visual review and release flows.

### SM-15, Ideas

9616529 and its parent commits reached origin/testing. The project collection had no pending, approved or deferred items. The new Ideas screen provides offline capture and reviewed transfer with optional private user-container copies. Client and server tests passed. Keep the public project collection separate. Next add the isolated sample renderer for SM-20, then complete visual and release work before the build gate.

### SM-20, onboarding and screenshot capture

4883cdc added Ideas. The new isolated capture screen, first-visit policy and responsive tour have seven passing source tests. The release check rejected the missing platform evidence as expected. Run browser capture after the application build gate, obtain device-specific archives from actual targets, and review the images. Keep the labelled preview for unavailable platforms. Dependency compatibility now calls for eleven SDK 58 patches before runtime validation.

### SM-16 and SM-19, dependency compatibility

After 50353cd the SDK 58.1.5 dependency graph passes the official compatibility check and the npm audit reported zero findings. The Node 24 property-list and file-pattern regression checks passed. Validate the Expo aliases with the actual export after implementation. No native picker test has been claimed.

### SM-15, theme and icon settings

6ad4952 is verified on origin/testing. Removed the old render-time preference write, account-specific theme check and hidden theme spinner. The picker now supports every previous scheme and a user-defined color and tint. The optional native launcher selector is separate. Client and server regression tests and source checks passed. Next review the visible desktop layouts and remaining warning sources.

### SM-18, SM-19 and SM-22, class navigation and noticeboard

1a9c7d4, 1f7fb5a and 0b5a72d established appearance preferences, removed unused update helpers and preserved old welcome links. 11165a8 validates timetable updates and limits reply collection. A compact shared Add menu, class directory, responsive side navigation, Settings lists, offline timetable editing and the noticeboard now use the same controls. The 13 API checks in managed.test.js and nine focused client checks passed. Type checking passed. One unused install-prompt result remains to address in SM-20. Check actual responsive layouts, guest navigation and accessibility in the web export under §8, then exercise the native dialog and system controls on available targets.

### SM-20, version history and release identities

f70356a reached testing. Prepared 1.1.0 as an unpublished development baseline after checking build numbers in both published packages. Five release-policy tests, TypeScript, focused lint, historical archive verification and release data checks against development and stable ancestors passed. Live GitHub metadata returned v1.0.5 plus older development releases. The AltSource release is 0.0, with its version list pointing to the v1.0.5 IPA and a stale top-level 0.0.0 label. The production Android signer and certificate associations still block a trusted automatic APK update. Prepare the versioned download and PWA paths, then check the app at runtime.

## SM-20 · Web delivery and installation

Branding ff360da, source generation 0944798 and landing 3d9b379 reuse the original symbol, public repository and package channels. Validated production release data in read-only mode. The local AltSource includes corrected metadata. Its public copy has not been replaced. The earlier APK is debug-signed. A trusted Android upgrade path requires the existing release key and verified signing identity. No credentials were changed. Added offline caching by public export digest, release notes before reload, update preferences and a shared check coordinator. 23 related client tests and TypeScript passed. In-browser and device checks, native delivery adapters and release pipeline verification remain. No application builds or promotions started.

## 2026-12-23 • SM-08 and SM-16

Resumed with adequate disk space after the user's cleanup. No additional cache cleanup needed. The weekly override remains in effect. The usage tool currently exposes only the weekly window. The development branch remains separate from the release channels.

49d5021 separates update delivery by Android variant. 87cf115 limits legacy responses to the required fields. cc54274 adds API lint and changed-code coverage. New React tests reproduced an old editor writing into a replacement account's queue and a restricted exam remaining visible after disconnect. Both regressions were repaired and covered. The controlled guest test opened a fresh class, created a subject, lesson and homework, completed a task, saved a private goal and refreshed the agenda and search. Controlled profile, roster and disconnect tests passed. The first client coverage run fell below both targets. The expanded scope including data providers and React contexts now passes with 128 app tests and 50 API tests. Record clean-revision evidence after integration. Real browser and native checks remain open under §8.

## SM-16 · Clean checkout checks

On 23 December the first testing workflow at ef6cbb0 passed source integrity and API checks. [Run 51363823098](https://github.com/Xarber/school-manager/actions/runs/51363823098) caught TS2353 in the unused ActionMenu. A compiler run without local Expo-generated declarations reproduced the failure. Removed the unreferenced component and its private styles. The normal type check and a fresh-declarations check now pass. CI collects coverage even if an earlier source check fails after dependency installation. GitHub rerun, release validation, review of remaining roadmap gaps, and browser and platform evidence are next. No application builds or promotions yet.

## SM-16 · Release candidate integrity

The clean-checkout fix at 9666a64 passed all three jobs in [run 51365462474](https://github.com/Xarber/school-manager/actions/runs/51365462474). Changed release preparation preserves existing trigger branches, draft publication boundary and optional EAS mode. Checked the four channel plans against real published ancestors. Seven Python package checks, five Node packaging tests, five native update adapter checks, lint and workflow validation passed locally. Tests use controlled metadata and the installed Expo template. Actual signing, builds, screenshots, runtime and publication remain separate. The repository has no configured Android release fingerprint or GitHub signing secrets and currently lists no xcode-27 runner. No release branch changed. SM-16 remains In Progress.

## SM-21 and SM-22 · Booking revisions and discovery

The three source jobs at 1cd54ad passed in [run 51367368903](https://github.com/Xarber/school-manager/actions/runs/51367368903). Reproduced the hidden-exam edit failure and invalid opening on the API. c4eff30 keeps reservations and enforces the same opening rules on edit. All 52 API tests and server lint passed. Added group filters, an explicit manual-time option, capacity changes, priority draft handling and separate teacher and student calendars. Ten targeted browser-independent app tests, TypeScript and lint passed. The role-specific browser pass remains.

### SM-21 · Agenda regression and repeatable dates

[Run 51368655066](https://github.com/Xarber/school-manager/actions/runs/51368655066) passed server and source checks but failed the app suite. Reproduced the old expectation that an unbooked student would see the original lesson date despite an available period. The agenda test now uses two distinct local slots and a fixed clock, verifies the open seat and retains the original date assertion when no timetable exists. Nine focused checks passed in each of UTC, Europe/Rome and America/Los_Angeles. The full run is pending.

## SM-14, SM-16, SM-19 and SM-22 · Operations and navigation

The picker hardening at 0134915, the agenda correction at b4d43c1 and the shared navigation changes at a33decc reached testing. [Run 51371265998](https://github.com/Xarber/school-manager/actions/runs/51371265998) passed all three source jobs. Local app coverage covered 139 tests, 87.28% of changed lines and 81.48% of changed branches. TypeScript and lint passed. Separate browser and physical picker evidence is still required.

Added bounded operator-only metrics and the operational recovery guide. Five focused service tests and lint passed. Over 20 isolated local samples, p95 was 5.6 ms for liveness and 5.5 ms for the authenticated role response. This includes no production network measurements. A simulated provider outage returned 503 for readiness while liveness stayed available.

## SM-02 and SM-16 · Credential isolation and evidence

The 00756bd cookie change and ce6124b browser lab reached testing. [Run 51372824795](https://github.com/Xarber/school-manager/actions/runs/51372824795) passed 139 app tests, 54 server tests and a separate cross-site session check on Linux Chrome with a synthetic issuer. Changed-line and changed-branch coverage came to 87.28% and 81.51% in the app, 84.2% and 74.01% on the server. No findings from the npm audits or the scoped Gitleaks scan. Server loopback p95 was 69.3 ms for liveness and 14.6 ms for the protected role request. Full UI, physical devices, provider consent and live deployment remain separate.

The version 2 schema, all 53 section mappings and 49 scoped controls passed structural validation and six validator tests. There are 22 scoped passes tied to the above revision. No exception was granted. Finish browser and deployment preparation before the first application build. The prior storage warning is resolved. No further cache cleanup is necessary.

## 2026-12-23 · User-requested pause

**Partially Completed.** The user explicitly stopped work until a later request. No background work or automatic resumption. This is a manual checkpoint, independent of usage windows. Resume in the same checkout on `test/school-manager-overhaul` only. Keep the existing registration and protected local configuration. Leave unrelated Finder files alone.

- Last integrated `testing` and `origin/testing` revision at pause is `ce6124b`. Subsequent local changes are `d3a253b` (UADS), `0452a21` (timetable and assignment shortcuts), `b2c9fe2` (editing lessons and homework, preserving reservations), and this queue entry. Commits are unsigned because the configured signing device was unavailable. No push at this stop because pushing to testing starts CI. No release, live data cutover or production deployment.
- SM-08, SM-18, SM-21 and SM-22 now include reusable weekday periods, next-period suggestions, ordinary classwork editing and stale-edit handling. Reproduced reservation loss when replacing an occupied date. The correction passed 21 focused API tests and server lint. Three local class tests, focused client lint and TypeScript passed. Prior full CI results above apply to ce6124b only.
- **Next action on explicit resume** for SM-16 and SM-20 is to inspect `.github/workflows/updates.yaml` alongside `releases.yaml`. Tie web and OTA delivery to the same validated revision, release and runtime, preserve branch policies, and check deployment and rollback behavior. Finish the automated web screenshot refresh and full browser journey using `app/scripts/ci/browser-lab.js`. Reconcile README installation, data storage and roadmap descriptions, release draft entries, architecture, privacy and outstanding UADS evidence with the actual code. Recheck the remaining queue against the source before opening the build gate. Review the local changes and integrate to testing when work resumes.
- SM-17 follows independent preparation under §8. Preserve the existing ignored app/dist. Export the smallest web preview in ignored Expo output, finalize the service worker, review desktop and mobile layouts, capture the real screens in both locales and themes, and exercise the guest, online, booking, migration, update and offline workflows. Resolve observed failures before relying on them. Do not mark the whole assignment verified based on the source checks.
- Device and live dependencies remain open. No usable connected Android device or iOS simulator at the last inspection, no installed Rust toolchain, no verified Android release signing identity, and no verified Android callback association. Native pickers, installation, calendars, notifications, local models, FIDO, live school verification, provider consent and real migration need their corresponding targets. No permission to change signing, publish, buy licenses, alter production or move real records. The Bridgefy and personal assistant proposals remain optional README ideas.


## Added to queue · Delete actions

Appended **SM-23** at the end of the current queue. The request covers classes, subjects and lessons and preserves related data and permission boundaries. Implementation is deferred until the user resumes work. No source changes were made for this item.


## Added to queue · Special themes and web sidebar

**SM-24** records the three special appearances. A locked assignment is exclusive to one account. A second administrator-assigned accent can be declined. Preserve the earlier corner action exclusively on the theme-selection screen. Theme selection must also update the app icon.

**SM-25** records the broken web sidebar. Reproduce and correct its layout or interaction after the earlier deletion work. Both items await an explicit resume request.

## 25 December 2026 · Resumed

The user resumed the full queue. The earlier pause is over. Keep the scope of SM-01–25, including private storage, legacy migration, institutional verification, timetable bookings, guest usability, Android pickers and the PWA. No recorded Developer Ideas. The usage tool currently exposes only the weekly window. Integrate on **testing**. Keep development, alpha, beta and master unchanged.

The requested build-free checkpoint went to development in error. The three pushes to development ran [native validation](https://github.com/Xarber/school-manager/actions/runs/51386017663) and [two](https://github.com/Xarber/school-manager/actions/runs/51393459314) [retries on later commits](https://github.com/Xarber/school-manager/actions/runs/51404504713). The first failed in the Android manifest reader. The later runs were cancelled. Independent [web and OTA](https://github.com/Xarber/school-manager/actions/runs/51386017659) [deliveries](https://github.com/Xarber/school-manager/actions/runs/51393458935) [succeeded](https://github.com/Xarber/school-manager/actions/runs/51404504642) on development. No validated native release resulted.

1. Address the observed validation failure under SM-16 using existing artifacts. Group the reproduced web regression SM-25 with SM-18 and SM-22 before adding navigation controls. In desktop Chrome at 1366 × 830 the preview's first 314 px link ended at x=349 inside a 232 px sidebar.
2. Finish the new deletion and special-theme requests in order. Verify authorization, restoration, offline use and account isolation with focused tests. Reconcile documentation and release data with actual behavior.
3. Prevent delivery after failed candidate checks. Prepare browser regressions, screenshot capture, mobile checks and remaining roadmap work before an application build. Reconcile §8 again when independent implementation is complete. Exercise the exported PWA with isolated school records and review the actual screens. Preserve any native, live service or hardware evidence gaps.

**SM-16.** Downloaded and checked GitHub digests for the build context, APK, device and simulator artifacts of af5255f. The installed Android binary XML parser recreated the exact malformed output at line 266 in run 51386017663. After the reader change, the APK matched version, revision, development channel, permissions, minimum SDK 24 and all four ABIs. The IPA and simulator archives matched arm64 and their correct platform, with minimum iOS 16.4 and no device signature. Nine Python fixture tests passed. No new builds, installs, local zipalign or signer execution. Android build tools are unavailable here. A full workflow rerun on a future authorized candidate remains pending.

**SM-23.** Five new loopback API scenarios and 26 existing managed, booking and notification tests passed. Checked teacher and student separation, stale deletion, administrative holds, subject dependencies, reservations, grades and recovered replies. Server lint passed. UI and local storage work follow. Testing at 345e7ef ran [only source quality](https://github.com/Xarber/school-manager/actions/runs/51861549187), which passed.

**SM-23 implementation batch.** The app passed type checks, lint and 143 tests with 87.67% changed lines and 81.71% branches. The server passed 60 tests with 85.42% changed lines and 75.08% branches. Local recovery checks reopened the device store, restored after a second class had been populated, kept completion flags and rejected stale changes. This evidence uses local fixtures and components, ahead of the browser and device checks.

**SM-24.** Restored administrator-only assignment in the account directory. Three focused API scenarios passed, including concurrent exclusive assignments, Red opt-out across reassignment and old settings. No existing stable recipient was found. Keep selection with an administrator. The private legacy display-name comparison is superseded. No real accounts were assigned. Link rendering, icons and the Exams corner next. [Source quality at c52a2e8](https://github.com/Xarber/school-manager/actions/runs/51862523927) passed.

**SM-24 client.** Removed independent icon controls and hidden palettes from ordinary lists. Only the authenticated administrator directory has assignment controls. The original upper-left Exams action is scoped to the focused selector. Filtering also covers public strings, diagnostic history and legacy preference replay. The user's follow-up requires the locked appearance and related controls to stay hidden from other accounts. Installation resources and open source are inspectable. Do not select or identify a target in code. The PWA installation keeps a neutral shared icon.

On 25 December UTC the client passed lint, TypeScript, history checks and 151 tests with 87.59% changed lines and 81.79% branches. The API passed 62 tests with 85.65% and 75.46%. A failed retry test exposed an account-change race. A refresh now checks the read generation, and the original opt-out passes across offline changes, reconnect and reassignment. Expo introspection shows the real Android activity accepts both VIEW intents with four separate launcher aliases, only the default initially enabled. Native module mocks and a DOM fixture cover icon transitions. No new binary was built or installed. Physical launchers, Tauri and browser behavior remain unverified.

**SM-23 follow-up.** Blocked selection of a removed class from paused or queued preferences, stale local forms and changes to archived offline assignments. Departure checks include reservations attached directly to an imported class. TypeScript, both linters and 29 targeted tests passed. [Source quality at 5df13a1](https://github.com/Xarber/school-manager/actions/runs/51864499241) passed on testing with no build or deployment run.

**SM-16 and SM-20 delivery preparation.** Read-only checks matched all four existing web aliases to the previous immutable counterparts by HTML SHA-256, using the most recent successful Expo delivery jobs. The reusable update job now waits for source checks, browser validation and any required candidate draft. Capture the web tour from the candidate and include it before testing the final export. Source validation, actionlint, Gitleaks and 17 focused Node tests passed with simulated Expo operations. Native captures are still required for release. No application was built or delivered by this check. Changes to testing cannot alter existing release branches until authorized integration.

**SM-01, SM-18 and SM-20.** Updated both README files and the developer map to distinguish guest use, teacher access, the separate migration route and deployment prerequisites. The published site may predate the development branch. Five release-policy tests passed. The release checker tied all 19 draft details to the history between b92291c and aa5c6e8. [Source quality on testing](https://github.com/Xarber/school-manager/actions/runs/51865607916) passed for aa5c6e8. There was no build, update delivery or promotion. Verify actual English and Italian labels and refresh web screenshots after the browser checks.

### Browser verification gate · 25 December UTC

SM-16, SM-17, SM-18, SM-20, SM-22–25. The user resumed all work and reaffirmed that the weekly pause is disabled. The usage tool exposes only the weekly window. Free space was 15 GiB. Keep Desktop, Documents, iCloud, CrossOver, source and user data intact. No cleanup needed.

The implementation and preparation review covers SM-01–25, the README and developer ideas (zero entries). Code, isolated issuer, authentication fixtures, guest storage, school, priority timetable, administration, deletion, appearance, web sidebar, release and capture preparations are in place. The next verification requires an exported client to test real route names, layout, service worker, callback, keyboard, timing, deletion and role transitions, and to produce the web tour assets. Expo compatibility, focused lint, structural validation and six validator tests passed. No web captures exist yet. Use a single local web export under the ignored Expo cache with the exact source SHA. Preserve the existing dist directory. Correct failures and reapply §8 before each replacement export.

The existing API host returned HTTP 401 to both anonymous health requests. Issuer discovery returned 200. Neither proves deployed callback compatibility. Real consent, mailbox delivery, school migration reconciliation, operator access, device and security-key validation, native screenshots, store licenses and authorized release/production work remain external dependencies. The Mac lacks usable Apple runtimes, connected Android devices and a Rust toolchain. Do not start a release workflow, deploy, publish, request paid services or treat this gate as authority to change the live server.

### 26 December UTC · ec1f1e4 browser findings

[Source quality](https://github.com/Xarber/school-manager/actions/runs/51866721053) passed. Local export 41ef35ea5d0026214a629149 exposed the dynamic chunk and introduction failures recorded in TESTING.md. Chrome 159 passed the sidebar geometry, keyboard activation, account-scoped theme and mobile timing checks. Observed the missing cross-tab back path and underlying offscreen controls in the accessibility tree. Additional local form scans caught absent checked states, inactive tab contrast and message labels. Fixes are in 5ffffac, ea667c7 and the accessibility batch.

The lab exercised an actual first lesson creation, confirmed removal, restore and reappearance at Home. Three synthetic accounts covered eight Tue/Thu suggestions at 08:00, one eligible reservation, administrative review and denied direct access by the classmate. Observed a decoded 192 px synthetic portrait, name, username and three sync controls inside the SDK overview. Friends imported in both sessions and could send, receive and remove a test message. A wrong school domain could not proceed. Email and 60-second office proofs opened events. Chrome used a loopback API, synthetic provider and mailbox. No live data or physical devices involved.

**§8 recheck.** The fixes, 27 focused tests, source checks and browser regressions for this batch are prepared. TypeScript and focused lint passed. The next step is a replacement local web export to verify the app changes and offline route inclusion. Web images depend on the corrected UI. Native, issuer, release and production dependencies above remain unchanged.

### 26 December UTC · 4868318 browser checks

[Source quality](https://github.com/Xarber/school-manager/actions/runs/51867962539) passed. SM-25 passed the corrected browser test. The other eight browser flows passed, including offline routes, school admission, member restrictions, bookings and chat. See TESTING.md for the stale build identity found during capture. The cache guard, tests, quick start and lab are ready. Seven delivery tests and focused lint passed.

**§8 recheck.** The next step for SM-16/20 is one replacement web export to confirm the revision, render the web assets and exercise the updated client. No independent preparation for it remains. The other checks depend on this export, credentials, devices or deployment authorization.

### 26 December UTC · ad0a3e2 classroom checks

[Source quality](https://github.com/Xarber/school-manager/actions/runs/51868635763) passed. Nine browser journeys and 48 desktop and mobile web captures passed at this revision. Teacher deletion exposed repeated requests for archived records. aa10bbc invalidates their readers. A private planner edit survived a reload offline, a peer created a conflict and the chosen copy survived a second reload. fc5c17a also handles missing write receipts. c06fd02 names loading indicators and follows the appearance of the account dialog.

The class tests verified grade calculations and attendance privacy, approval before family access, loss of report access after revocation and administrator confirmation. A teacher received a notice reply and deletion removed the notice for the student. The class PDF downloaded intact, but the exercise export failed. The legacy call reached pickup and loaded the new profile, but a stale expiry cleared the browser session during save. The old lesson URL still worked after signing in again. f19505a addresses the race. The file and account browser regressions await a replacement export.

**§8 recheck.** The fixes, six new browser tests and isolated database setup are ready. Focused TypeScript, lint, 34 client and five migration tests passed. No independent code or preparation remains for this batch. The next verification is a web export for the corrected migration, worksheet, archive and sync flows. Recheck the screenshots against the final UI afterwards. Native testing, real sign-in, email, service migration and release or deployment remain subject to the dependencies above.

### 26 December UTC · device verification and build gate

[2dfe442 source checks](https://github.com/Xarber/school-manager/actions/runs/51872571731) passed. On that web export, 15 browser tests passed across the general and classroom suites. The latter exercised teacher deletion, class access, private sync conflicts, session revocation, family consent, worksheets and existing-account migration in isolation. Follow-up checks reproduced an inaccessible install label and a duplicate Settings page after leaving a nested developer screen. 819df4a corrects both. Repeat the 18 browser tests on the corrected export.

SM-16/19/20/24 now include a manual device preview path on testing. Its purpose is to verify the actual Android pickers and launcher controls and capture the five missing onboarding device classes without a deployment. Nine JavaScript tests, three Python tests, focused lint, TypeScript and workflow syntax passed locally. No device result is inferred from those checks. Developer Ideas still has no entries.

**§8 recheck.** The independently actionable changes and test preparation for the queue are in place. The pending browser checks and screenshot refresh require the corrected export. The Android emulator, Apple Simulator and Linux desktop checks require a manual isolated preview, after source validation on testing. The Mac lacks the corresponding runtimes. Separate physical-device, production authentication, real school email, release and deployment checks depend on equipment, service availability, credentials or authorization. No distribution or deployment is part of this verification.

### 26 December UTC · 9438c06 verification

[Source quality](https://github.com/Xarber/school-manager/actions/runs/51875846458) and all 18 browser journeys passed. The subsequent package card check passed against the same export. The 48 refreshed browser images passed validation. See [Testing](TESTING.md) for per-platform details. The current public AltSource is stale while the repository copy agrees with the checked device IPA. Updating a published asset is outside this testing branch assignment. The normal publication workflow validates it separately.

### Manual preview follow-up

[51876016739](https://github.com/Xarber/school-manager/actions/runs/51876016739) on testing skipped all delivery and packaging jobs. The Linux app compiled and the two Rust tests passed. The driver closed the status connection before its WebKit backend was ready (`Connection refused`, curl error 52). No desktop images were accepted. The controller now retries the read-only status check until WebKit positively reports readiness and creates at most one session. All ten sample and driver tests, focused lint and workflow validation passed.

**§8 recheck.** The next desktop step is a manual retry of that platform after the testing source checks. The independent capture and release listing preparation above is complete. Reuse any verified mobile captures from the ongoing run. No separate distribution build is requested.

### Small-screen follow-up

SM-20 and SM-22. Chrome at 320 × 480 reported an unfocusable scrolling area in the tour. The PNG retained its full 774-pixel height at only 204 pixels wide, with the same problem on the landing page. A new browser test failed on the old export at the first ratio check. The shared viewer now uses a proportional frame, a named scroll area on web and short landscape navigation. Previous images are retained when only their surrounding presentation changed. The validator also covers the rest of the data directory, fonts and Expo configuration now. Eleven focused tests, lint and TypeScript passed.

**§8 recheck.** The next verification for this correction requires a fresh web export. The previous [source run](https://github.com/Xarber/school-manager/actions/runs/51876715792) succeeded. Verify the current web and desktop revisions after the source checks. The parallel mobile runs still use the same sample renderer. All remaining checks depend on those outcomes or the existing external requirements.

### Android build follow-up

The Android job in [51876016739](https://github.com/Xarber/school-manager/actions/runs/51876016739/job/160384040666) failed in lint and R8. Lint objected to hardcoded manifest debuggability in the preview. The temporary Gradle configuration now owns it and is restricted to the template's debug key. R8 found five missing annotations in the 0.10.22 MediaPipe generated code. The revised 0.10.35 Android archive contains none of those five references, contains the methods called by the adapter, and provides all four architectures with 16 KiB alignment for the two 64-bit libraries. No warning rule was disabled. The original build never ran the emulator.

[4a78394 source checks](https://github.com/Xarber/school-manager/actions/runs/51877097825) passed. The landing and tour image regression passed in Chrome at 320 × 480, 390 × 844, 700 × 300 and 1366 × 830. The keyboard could focus and scroll the reading area. In the mobile portrait review the complete first preview fit above Continue. The 700 × 300 view kept navigation visible and scrolled the body.

**§8 recheck.** The 15 focused model, device and sample tests and the deployment checks passed. Workflow syntax passed. No independent preparation remains for the two failed jobs. Retry Android and desktop after passing source checks, keeping the already running Apple job. Manual targets now queue independently with one running job per platform, preserving release branch concurrency. No delivery.

### SM-07, SM-21 · permission changes on an open device

A Chrome test with a teacher and two pupils on the 4a78394 export created priority-only work. The authorized pupil read a lesson and completed the homework. The second could open neither link. Removing the first pupil's grant correctly denied both direct reads on reload. Returning to a previously mounted tab still showed the old lesson. The client now refreshes only online-only records on agenda focus and on the foreground timer. A failed check hides the old contents. Eighteen hook tests passed including removal, reattachment under the same ID, denied access, temporary outage and overlapping foreground reads. Repeat the browser scenario after the next export.

### SM-16, SM-17, SM-19, SM-20 and SM-21 · 26 December UTC

[301786c source checks](https://github.com/Xarber/school-manager/actions/runs/51879231286) passed. The new browser case fails at the expected loss-of-grant assertion on the previous export. See docs/SYNC.md for refresh behavior. 453c440 adds a hosted-only Chrome install check. It refused a local run before starting a browser. Its six workflow and preview tests passed. The first [iOS preview](https://github.com/Xarber/school-manager/actions/runs/51876016739/job/160384040427) compiled but timed out during both installs. The revised simulator controller passed five tests including timeouts and mismatched installed code. Workflow validation passed.

**§8 recheck.** Revisited SM-01–25, the original roadmap at b92291c, the empty ideas collection, credentials, usage, available devices and builds. Remaining available operations depend on a new export for 301786c, or the repaired Android, Linux and Apple checks. The Chrome installation test is limited to the separate hosted desktop. Run all four checks at the same passing testing revision with delivery off. No local platform tools or cleanup required. No invitation to deploy or publish.

### SM-14, SM-16–20 and SM-22–24 · preview results, 26 December UTC

[cd696a8 source checks](https://github.com/Xarber/school-manager/actions/runs/51879886292) passed with 175 app and 63 API tests. All 21 exported Chrome journeys passed, including three-account restricted work and the offline idea import. The [manual run](https://github.com/Xarber/school-manager/actions/runs/51880036281) skipped release and delivery. It produced 24 verified iPad views, retained at 5c7bfcd. The Linux WebKit images were rejected after visual inspection. The iPhone exceeded six minutes in bootstatus, the Android emulator did not discover the created profiles and the Chrome launch test compared a tab with a page. See [testing](TESTING.md). The fixes are in 5c0578b, 78be8c7, 3675f9a and b249092. The Apple controller now reports boot duration separately and permits twelve minutes for the cold boot. Six Python and seven JS controller tests passed.

**§8 recheck.** The current roadmap, SM-01–25, accessible hardware, runner state and the empty ideas file were reviewed again. No additional issue identified by this pass needs an independent implementation before exercising the changed runtimes. Refresh the browser export and captures, retest the new styles and image names, and retry each affected preview on a passing testing revision with delivery off. Use one iOS build for both device classes. Further UI checks, candidate review and evidence depend on these results. Production, protected migration, signed installs, physical authenticators and hardware access remain separate. The Mac has 14 GiB available. No cleanup was needed.

**§8 recheck after browser export.** [7f7f614 source checks](https://github.com/Xarber/school-manager/actions/runs/51883571717) passed. Chrome checked the two image labeling cases and the desktop policy against that export. The 48 newly recorded browser images have identical digests to the preceding views. The 24 iPad captures are current. 490fb1b adds a Linux-only browser handoff check. Its controlled Chrome response, eight controller tests, typecheck, lint and workflow validation passed locally. The remaining platform checks require the four disposable runner jobs and no delivery. Start only after the combined testing revision passes source checks. Keep release, store and infrastructure work outside this branch.

### SM-05, SM-10, SM-13 and SM-17 · permission refresh

[dfd72b5 source checks](https://github.com/Xarber/school-manager/actions/runs/51883895769) passed. Two additional checks of still-open sessions found reproducible UI issues before the next manual build. Teacher approval did not refresh the class directory (bef37b7). A suspended member returning from a school feed saw a blank panel with a misleading verification action. Added the current-school status and restored an authorized section on re-entry. Hardened the membership and issuer checks against overlapping suspension and office assignment. The new teacher regression failed as expected before the fix. The initial school test compared a missing consumption flag with false, so it now verifies the entire unchanged ticket. Four API and ten client tests, lint and type checking passed. The two-device planner regression passed after explicitly waiting for the planner rather than the previous screen’s identical label.

**§8 recheck.** The added role and membership flows are implemented with tests and updated documentation. No other independent issue from this pass remains before browser verification. Check the patched application with the new teacher and school scenarios and the existing journeys. Refresh browser and iPad evidence because shared source and translations changed. Run one manual check per affected runtime once testing passes and the focused browser cases are sound. No external delivery.

**SM-10 navigation and §8 recheck.** [e035edd source checks](https://github.com/Xarber/school-manager/actions/runs/51884958366) passed. Browser checks passed school admission, publication, demotion, suspension, restoration and the private offline conflict. The approved account reached class creation without a new login. After creation, Back opened Home. Inspection showed a second tab stack above the directory. Moved the sheet into Profile, kept its old address and added regression checks for the list and cancellation. Lint and typecheck passed. Recheck the affected paths against the updated export before the four independent preview jobs. No other new implementation is required before that check.

**SM-10 and SM-16 · §8 recheck.** The [d5603b3 checks](https://github.com/Xarber/school-manager/actions/runs/51885313979) passed with 179 client and 64 server tests. All 23 Chrome journeys passed, including returning to the class list. At 640 × 390 and 320 × 480 the form remained reachable with the keyboard. Removed a repeated title in feccfff and linked the latest verified changes to the draft history. Ten release and packaging tests and targeted lint passed. No other independent source fixes pending from this review. Recheck the form on the fresh web export, update the browser captures and run only the four isolated verification targets on testing once source checks pass. No delivery.

**SM-14, SM-17, SM-20 · desktop follow-up and §8 recheck.** d7ee819 passed [source quality](https://github.com/Xarber/school-manager/actions/runs/51886109039), all 23 browser journeys, 48 browser captures and the [Linux handoff and 24 views](https://github.com/Xarber/school-manager/actions/runs/51886317487/job/160417232273). The standalone-only wait failed on the PWA target. A simulated desktop overlay exposed repeated install instructions on the old export. The browser-specific fix and installed-window diagnostics are ready. Sixteen checks, lint and type checking passed. The mobile jobs are independent of this web-only change and in progress. No further source preparation needed for a local browser export, then just the PWA check after source success. No delivery.

**SM-20 and SM-22 · §8 recheck.** The [dc619c9 checks](https://github.com/Xarber/school-manager/actions/runs/51887026706) and all four browser regressions passed, including the simulated overlay that failed before. Another manual check at 200% page scale followed by Tab showed only part of Continue. The new browser case reproduced the failure. Added a web-only keyboard correction to reveal a clipped label without changing ordinary scrolling or native input. Lint and typecheck passed. Recheck that flow on the next local export and then run only the PWA target on testing after source checks. Mobile verification remains independent.

**SM-19 and SM-20 · §8 recheck.** The [ca26671 source workflow](https://github.com/Xarber/school-manager/actions/runs/51887254544), four focused Chrome tests including double zoom and [Linux PWA installation](https://github.com/Xarber/school-manager/actions/runs/51887752697) passed. The first launch was a browser tab. The disposable profile opened standalone twice, including offline, after selecting Open as window. The [Android phone](https://github.com/Xarber/school-manager/actions/runs/51886317487/job/160417232489) passed all native probes. The tablet failed to access KVM before it could launch. The runner now checks access separately before each emulator. Six Python and eight Node tests and workflow syntax passed. No other Android preparation is pending. Run only Android on the tested revision, retaining the phone-to-tablet sequence to verify the transition. The existing Apple run remains independent. No delivery.

### SM-21 · scheduling parity review

Compared the classroom UI against [the reference dashboard at 9a1d09a](https://github.com/Xarber/interrogazioni-programmate/blob/9a1d09af685805854ed80af31735f3b55c1e3526/assets/dash.js) after the earlier campaign review. Teacher operations for swaps between full dates, filling available seats, clearing upcoming bookings, rescheduling a group and copying a list are still missing. Implement them behind one management disclosure, with explicit confirmation and conflict detection. Keep dates derived from the subject timetable. Add a personal bookings filter over the existing appointment history and calendar actions. Keep the existing X-Center ID identity, invitations and private data model. The reference app's code-based login, profile ZIP with account details and invitation URLs containing credentials are outside the requested booking behavior.

Test capacity, priority, exclusions, stale previews, member changes and student redaction, then exercise the teacher and student screens together. The Android verification at f49e4f8 already started. Inspect its result and the Apple result while implementing these additions. Reconsider screenshot freshness and perform the §8 recheck after all independent changes.

**SM-19, SM-20, SM-21 and SM-24.** Both emulator profiles passed the [Android checks](https://github.com/Xarber/school-manager/actions/runs/51888205186/job/160423213417). Both [Apple simulators](https://github.com/Xarber/school-manager/actions/runs/51886317487/job/160417232515) passed the preview exercise. See TESTING.md for limits. The regular entry point still needs a disconnected Android run. Prepare a separate disposable check with no production session, publishing or package upload. After ba88577 and 4799daf, the web scenarios and current sample set need a fresh candidate.

**SM-08, SM-16 and SM-19.** [16d8897 source checks](https://github.com/Xarber/school-manager/actions/runs/51890244184) passed. Local coverage measured 88.12% changed lines and 82.72% branches across 184 client tests, 85.91% and 76.19% across 65 server tests. Prepared a separate regular-entry Android emulator journey with the network disconnected and no release credentials. Nine Python checks, eight JS checks, ESLint and actionlint passed. The first regular-entry run still needs the build gate.

**SM-08 and SM-16.** Added the regular guest journey on iPhone and iPad Simulator after 3ff71a2. The simulator smoke test uses a disposable scheme. Host target checks and local runner tests passed. No native test results are inferred from the Swift parse.

**§8 recheck for SM-08, SM-16, SM-17, SM-19, SM-20, SM-21 and SM-24.** The queued implementation and independent test preparation are in place. The next verification needs a web export for the teacher menu and simultaneous bookings. The current mobile and desktop assets require recapture after the shared code changes. Run only the testing previews and regular guest checks after source quality passes. Use the same revision if the web checks pass without application changes. Production sign-in, actual data migration, backup approval, school authorization, hardware, signing, release publication and delivery remain separate dependencies.

**SM-17, SM-20, SM-21.** [The source checks on 61ca099](https://github.com/Xarber/school-manager/actions/runs/51890871543) passed. The browser list includes newlines. After correcting that test expectation all 27 journeys passed without an app change. [The manual testing workflow](https://github.com/Xarber/school-manager/actions/runs/51891103488) has only the six requested preview jobs active or complete. The desktop and PWA jobs passed. Review each mobile result before accepting its archive.

**SM-02, SM-03, SM-14.** The [4f13aea quality checks](https://github.com/Xarber/school-manager/actions/runs/51891762703) passed. Local server coverage now includes the real SDK's HTTP transport against synthetic issuer responses, 66 tests, 86.38% changed lines and 76.63% branches. A separate two-server Chrome test passed on 61ca099. No deployment, school record or registered secret was modified.

**SM-08 and SM-16.** Both [guest simulator attempts](https://github.com/Xarber/school-manager/actions/runs/51891103488/job/160432502878) stopped before launch with `Multiple commands produce …/-Runner.app/PlugIns/.xctest`. Xcodeproj 1.28.1 reproduced the missing product build setting in memory. An explicit test product name, an in-memory check for both configurations and a saved-project guard now cover the failure. The ten Python runner tests passed. A simulator rerun is still needed. The capture jobs use the app target independently.

**SM-08, SM-19, SM-23.** Android guest creation and cold recovery passed on a fresh [offline phone emulator](https://github.com/Xarber/school-manager/actions/runs/51891103488/job/160432502928) at 61ca099. Initial display took 2.78 s and 1.83 s. Sampled memory and slow software-rendered frame timings are in TESTING.md. Check UI frame times on physical hardware. The test now continues through delete, homework, another restart and recovery. No phone or user files are used by the runner.

**SM-08 and SM-20.** An interrupted update and a successful retry preserved a lesson draft in another browser tab. Changing the planner chunk exposed two further failures in the older tab. It showed the installed release again and could no longer open the planner offline. The activation fix preserves public versioned assets for one transition and clears the matching prompt. My planner opened offline with the revised worker. The 15 focused update and cache tests, targeted ESLint and TypeScript passed. Repeat the two-tab journey with the updated client and validate the tour capture inventory against the resulting source.

**SM-03, SM-08 and SM-23.** Prioritized simultaneous updates under §52 because the isolated stores dropped one of two independent writes. The old browser export did not refresh the second tab. The new implementation coordinates compatible browser tabs, preserves unsent changes and checks stale copies. A separate receipt test caught and fixed an outdated class title after a failed cache write. All 42 focused tests passed. Execute the new offline browser case after the next export.

**SM-17 and SM-20.** The [61ca099 iPhone capture passed, then iPad launch timed out](https://github.com/Xarber/school-manager/actions/runs/51891103488/job/160432502916) after the iPad booted in 317.5 seconds and the bundle was verified. The runner now rejects pre-existing preview files, allows six minutes at launch, and requires fresh validated output even if the simulator client times out. Both Apple job budgets allow for two cold starts. Eleven controller tests and eight preview tests passed locally. Rerun both iOS checks on the latest app.

**§8 gate for SM-03, SM-08 and SM-16–25.** Offline concurrency (035f509), stale update recovery (b9fc931), guest recovery checks and simulator launch handling are prepared. The README and 20-entry development changelog reflect this batch. No other implementation or preparation independent of these results remains identified. Next run a web export to test two open tabs and update recovery, repeat the full browser suite, and capture the browser surfaces. Once source quality passes on testing, refresh the device captures and isolated guest checks on the same revision. The captured assets must be validated and imported before final export. No delivery or promotion. Actual account consent, physical devices, published release metadata and production remain separate dependencies.

**SM-08, SM-17 and SM-20.** Web export at 8402b61 produced 201 public files. Two offline tabs kept both lessons and preserved a stale draft without overwriting a newer edit. Reloading immediately after a tab press could race route selection in the browser test. Waiting for the Home route and its saved lesson before reloading verified that the updated app opens offline with the lesson intact. Both focused journeys passed. Chrome captured and validated 48 web images. The 24 older tablet images still need replacement and four categories need import.

**SM-24, §8 recheck.** The previous simulator archive listed the four icon variants under both device families. Added a UIKit selection and readback check to the isolated iOS preview. Preview controller tests, TypeScript and focused lint passed. The new probe leaves the shipping entry untouched. Recheck all device categories once the testing branch passes quality. No independent implementation or preparation remains identified before those checks. The browser capture bundle at 8402b61 needs the remaining validated device sets before integration.

**SM-17, SM-20, §8.** [The source check on 0d92acc](https://github.com/Xarber/school-manager/actions/runs/51896621358) passed. All 30 Chrome journeys passed on 8402b61. [Desktop and standalone Chrome passed](https://github.com/Xarber/school-manager/actions/runs/51896769968) with other jobs still running. Prepared separate mobile browser installation checks because desktop evidence leaves UADS-PLAT-102 open. Thirteen controller tests, the isolated loopback preview test, Swift parsing, an in-memory Xcodeproj check and workflow validation passed. Only new platform results, the imported capture assets and the final assembly depend on builds. After quality passes, run the two browser jobs on testing with delivery off. Review the existing native results independently.

**SM-16, SM-20.** [The quality gate stopped 39895d3](https://github.com/Xarber/school-manager/actions/runs/51897405044/job/160452683223) because the source test still required the old six-target list and exclusion rules. Updated the gate to compare the dispatcher, both allowlists and matrix, require isolated server settings, enforce hardware acceleration checks on all four emulator paths and restrict uploads to the three capture jobs. All eight preview tests and 194 client checks passed locally. No application rebuild started on the failed revision. The §8 dependencies above still apply.

**SM-24, §8.** The previous PWA shell included an assigned icon URL in the installation list, despite correct account checks in the UI. Tests now require the ordinary profile's installation to omit both account-only images and require on-demand artwork to remain available offline with integrity checks. Reprocess the public worker on the existing 8402b61 export for the targeted test. Current work on mobile installation needs that worker before the hosted run. No other independent implementation is identified.

**SM-20 and SM-24.** [9708bd9 source quality](https://github.com/Xarber/school-manager/actions/runs/51897717848) passed. The two alternate assets removed from installation reduced the public shell by 340,482 bytes. Eight worker tests passed. Chrome checked the ordinary installer's keys, a separate authorized account's icon and image decode after an offline reload, plus an interrupted PWA upgrade and lazy planner route. No credentials or real assignments were used. This web-only change leaves the captured sample components untouched. §8 allows the two pending mobile browser jobs on this worker once the new source checks pass.

**SM-08, SM-19, SM-23.** [The regular Android emulator](https://github.com/Xarber/school-manager/actions/runs/51896769968/job/160450668415) confirmed guest creation, time selection, a cold reopen, deletion, a second homework entry and a second restart. Restore returned an empty accessibility rectangle before the hit test. The controller now discards hidden and zero-area views so it can continue scrolling. The new regression includes both invisible duplicates and the visible action. All 14 runner tests passed locally. Retry the full journey. [The separate Pixel phone and tablet job](https://github.com/Xarber/school-manager/actions/runs/51896769968/job/160450667975) passed repeat date, time and file picker actions, resume, rotation and launcher selection.

**SM-11, SM-18, SM-20.** The mobile web capture on 8402b61 showed a disabled editor clipping exercise two and hiding the third question. The shared reading view now sizes to the saved exercise and offers an expandable label for long summaries. Ten study and sample tests, focus lint and type checking passed. The browser check now reads both short and long results after saving. Regenerate all captures from this view, including the platforms that already passed collection on 0d92acc. Prior captures remain available in the verified archives.

**§8 gate for SM-11, SM-16–20, SM-23 and SM-24.** Checks of the new saved worksheet and icon behavior depend on an updated client export. The next verification is the real browser PDF and study journey and the updated captures. Refresh the hosted native and desktop captures after the source gate, and retry failed device cases after reviewing their logs. Existing platform checks are still running, so avoid duplicate dispatches. Physical devices, production consent and authorized distribution remain separate dependencies.

**SM-20.** [The first Chrome mobile installation check](https://github.com/Xarber/school-manager/actions/runs/51898346393/job/160455691081) reached Chrome 124 on an API 35 Play image but the only reported controls were Close app and Wait. No specific process was identified. The runner now waits for the launcher after boot, allocates 4 GiB to this AVD, logs which process Android identifies and allows one system Wait. A second stall fails. Fifteen controller regressions passed locally. No settings changed on a physical device. The [first Safari run](https://github.com/Xarber/school-manager/actions/runs/51898346405) needs diagnosis after its second device finishes. §8 allows independent verification of the new Android and desktop builds after the source gate, without repeating the still-running Apple work.

### 26 December UTC · device checks and screenshot assembly

SM-16–20, SM-23–24. The 12094b4 desktop checks succeeded and 9e4eaa0 includes those 24 images. Android imports wait on both fresh device sets. The previous iPhone and iPad test each entered only four letters in the subject field. Both icon attempts stopped without a response after writing their images. Safari had a server startup timeout and a diagnostic snapshot error. Chrome reached the page but a different menu name blocked installation. [Testing](TESTING.md#mobile-browser-installation-follow-up) records evidence and corrections in 6f07f34 and 4d68de3. No failed run counts as installation, recovery or alternate-icon proof.

**§8 gate.** The current corrections passed 38 controller and validation tests, nine appearance tests, type checking and focused lint. After source CI, repeat the four affected isolated jobs only. Android guest and screenshot checks are already in flight. Assembling the remaining views requires these runs. The final exported app and desktop installation depend on that assembly. Live provider sign-in, external keys, institutional mail, opted-in device services and signed delivery still require external access. No promotion, OTA change or release.

**SM-08, SM-16–20, SM-23–24, §8.** Source run 51901197848 passed on 9d9e87e. The [Android app](https://github.com/Xarber/school-manager/actions/runs/51899195337) passed deletion and recovery through a second restart. [Both device captures](https://github.com/Xarber/school-manager/actions/runs/51899201897) passed and are in b076532. Emulator startup measured 3,271 ms on the first attempt and 1,785 ms on reopen, with high frame times in software rendering. No claim of representative device speed. 8545d85 limits eager image loading and offline installation. 0613556 handles an unresponsive emulator display before Chrome opens. All 39 controller and validator checks passed. After source CI, run only the regular Android guest and mobile Chrome jobs to verify the new bundle and setup. The current Apple runs can complete separately. The complete web package and its desktop installation require the two remaining Apple sets. Institutional procedure approval, physical-device verification, real provider credentials and signed distribution remain external gates.

### 26 December UTC · passkeys and installation checks

**SM-02, SM-12, SM-16–20.** The [8058e1e source workflow](https://github.com/Xarber/school-manager/actions/runs/51902249101) passed. Android guest creation, safe deletion and restart succeeded again. First display was within budget on this run. Frame times still exceeded budget. The browser checks on mobile could not establish installation. See [the measurements and controller changes](TESTING.md). The iPhone icon and guest steps have failed, with the paired iPad jobs still running. Inspect the completed jobs before replacing them.

**Scope and evidence.** The prior browser failed the keyboard-accessible Add a passkey step. 4faabc2 and 0f249f9 require recent verification for legacy key management, reserve the app callback, reuse normal controls and fill the Italian messages. Both catalogues and direct key checks passed. 16947c5 consolidates the permission and route checks for built-in features. The [project collection](IDEAS.json) contains no pending, approved or deferred items. Re-run the exported browser regression with a virtual key and the full isolated device and screenshot checks after the affected source work. No changes to credentials, signing, protected records or deployment channels.

**SM-02, SM-08, SM-16–20, SM-22–24 and §8.** Both iPads ended at the same points as the phones. See [the recorded failures](TESTING.md). 91a2517 bounds Apple icon requests and adds an explicit system acknowledgement test. dd58052 separates the Android frame intervals for diagnosis. Rechecked SM-01 through SM-25. The outstanding local account flow needs the new export. All seven capture variants must be refreshed after the shared code and translation changes. Current independent implementation and harness preparations are complete. Run the isolated web export, exercise the legacy flow, then use affected manual testing jobs after source checks. Assembling the captures precedes desktop PWA installation and a fresh web export. Physical devices, production migration, provider consent, institutional mail and publication remain outside these runs. No new billing or release destination.

**SM-02, SM-16–17, SM-20, §8.** On 58607d3 the web export passed both legacy login and class continuity scenarios. Updated all 48 English and Italian phone and desktop browser records using the running app. The PNG files were byte-identical. Reviewed the dark mobile and light desktop galleries and checked all records with `screenshots --web`. The first CI attempt flagged an outdated check for the shared XCTest setup. After correcting that assertion, all 207 local client tests passed without changing application code. Retain the same export. Source CI on the revised tests and the remaining browser checks precede the isolated platform checks.

**SM-16–20 and §8.** All source jobs passed on 9badc5b. See [the test report](TESTING.md) for completed and failed checks. The Chrome 124 retry now separates an ordinary installation and a cold offline launch, verifies the named action and reports whether a WebAPK was created. Controller and preview tests passed. Rechecked SM-01–25. Only this affected installation run needs replacing after source CI. The other five active checks control the remaining capture assembly and mobile evidence. Physical hardware and provider, migration and production steps have not changed. No upload of a real school record, deployment or release.
