# Testing

## Test on a phone or computer

[Open the development site](https://schoolmanager--development.expo.app/) or [browse all seven previews](https://schoolmanager--development.expo.app/?landing=1). Both work with the Mac switched off. The gallery shows sample data. **Signing in connects to the live service.** Posts, messages, requests and class edits there can affect other people. Use the gallery or an isolated school for experiments.

| What to check | Expected result |
| --- | --- |
| [Sample class 4B](https://schoolmanager--development.expo.app/sample-class) | Without signing in, tick an assignment, add a subject and book a place. Send a practice message, then leave and reopen 4B. The class resets and the message stays on this device during the exercise. |
| Local work | In a fresh browser profile, skip the tour. Choose **Home → Add subject**, make a lesson and open it from Calendar. Wait for offline setup to finish, disconnect and reopen. The lesson should remain. Reconnect after the check. |
| Deletion and recovery | In a disposable Offline Class, cancel deletion once. Confirm on the second try. Restore from **Profile → Offline Class → Deleted items**, then check the restored item after reopening. |
| An already linked account | Use **Continue with X-Center ID**. Open Profile and Account Overview. Check your picture, name, surname and username. Open an existing class and one familiar lesson. Migration is a one-time step for an unlinked account. |
| [Messages](https://schoolmanager--development.expo.app/profile/chat) | Search by class name. Open a conversation and check that the latest messages and Send stay in view when the keyboard opens. In an isolated class, switch between drafts and check that each stays with its own conversation. |
| [School feed](https://schoolmanager--development.expo.app/profile/schools) | Choose a verified school. In an isolated school, try Reply and check the editable mention. Publishing is visible to the school. Without membership, use the [feed preview](FEATURES.md#visual-guide). |
| Android pickers | In the disposable class, open, cancel and reopen each date, time and file picker. Rotate and return from the background. A cancelled choice should leave the old value intact. Confirming should change it once. |

See the [build 334 test results and checksums](#development-build-334). [Testing packages](RELEASES.md#standalone-test-builds) share the app identifier with ordinary installations. Use a separate test device or simulator. Keep the existing app and its data intact. Record the platform, OS, revision and steps for any failure. Leave names, messages, sign-in links, codes and school records out of reports.

## Source checks

Run `npm test` from `server` and from `app`. In `app`, also run `npm run typecheck` and `npm run lint`. The tests use isolated records. Record browser, simulator, emulator and physical device evidence separately. A database check alone cannot verify provider consent, account storage or the return to a signed-in client. Review the [active queue](ACTIVE_TASKS.md) before starting a build.

The following entries preserve earlier results. Check the revision and date before relying on an observation about the current app.

## Source checkpoint

API 745ec3b and client 6fa703a passed seven Node API tests, two Node tests using isolated storage for offline creation, TypeScript, and ESLint with 147 warnings and zero errors. Checked JavaScript syntax including the service worker. Verified the SDK against an isolated service database record. Native picker behavior, browser guest setup, live account migration, school and chat flows, and release screenshots require runtime verification. No Android device was attached and simctl was unavailable on this host.

## 21 December dependency review

Restored both locked Node installations with npm 11.9 on Node 24.14. Removed unused server authentication packages and unused calendar/scripting dependencies, refreshed compatible dependencies and moved the server mail transport to Nodemailer 10 (Node 20 or newer). A mail message rendered in memory without delivery. The initial production audit reported 20 server and 36 app findings. After remediation, npm audit --omit=dev reported zero server findings and nine moderate app findings in the SVG, glob and Expo fingerprint trees. No forced framework downgrade was applied. Remote mail delivery and native bundling are separate checks.

## 21 December account and synchronization checks

At 7f238a8 the API suite passed 19 tests. The loopback server tests use a substitute issuer and app record containers. The legacy migration fixture uses a temporary MongoDB instance, an intercepted mail delivery and a fresh code. Android redirect restrictions, browser cookies, consent, session rotation and sign-out were exercised at the API boundary.

On the client run `npm test`, `npm run typecheck` and `npx expo install --check` inside app. SDK 58 compatibility, TypeScript and 13 client tests passed in this batch. The Android, iOS storage and web adapters in Node tests are test doubles. These tests cover interrupted sign-in, cancellation, blocked cookies, owner isolation, retry, conflict handling and guest record persistence. They do not establish live OAuth or native operation.

## Date, subject and timetable regression checks

The shared date field uses the installed community picker's imperative Android API, iOS controls and local browser inputs. Subject selection uses labeled, searchable buttons. The timetable no longer requires a server for the offline class. Moving a period replaces the original interval. Displaying a break never inserts one into stored class data.

The client suite now passes 16 tests, including month-end changes, Europe/Rome daylight saving, midnight grouping, overlap, a moved period and stale edit rejection. A stub of the Android adapter simulated cancellation, a delayed callback, competing taps, an invalid value and an unavailable activity. TypeScript and targeted lint checks ran. Confirm actual activity dismissal, background and foreground, rotation, keyboard and large-text behavior on Android hardware. No native crash trace was available. These are preventive fixes and focused regressions.

### School and conversation checks

The school API tests exercise institutional address matching, reused and expired proofs, conditional file deletion, school membership independent of app administration and a synthetic file round trip. The managed tests cover current friendship and moderation. Client tests cover QR input, school address validation and message reconciliation after removal. A physical camera, file handoff, real school email, provider consent and live multidevice chat have not been verified.

### Register regression tests

The app suite tests mixed scales, excluded marks, zero, Italian decimal input, one and two grade projections, a planned first mark, rounding and unreachable goals. The API suite tests teacher assignments across classes, role checks, retry after a lost response, scale preservation, withdrawal and attendance patches. The family report tests cover named approval, current membership and revocation. These are isolated data tests, not device or production observations.

### Planner and agenda

Private store tests cover account and host separation, guest restart, paused categories, malformed entries, deletion markers and stale responses. The queue tests check provider profile freshness while preferences have local edits. Agenda tests cover mixed subject references, a booked time, New Year across local days, diacritics and guest completion. The four agenda tests ran with the host zone and with America/Los_Angeles and Pacific/Auckland.

### 2026-12-23 scheduled exams

The local Node suite for the managed API passed 28 tests on the first batch. All five booking policy tests passed after adding creation with initial dates. The client passed TypeScript and targeted ESLint. The three timetable tests passed under Europe/Rome, America/Los_Angeles and Pacific/Auckland after correcting the Monday fixture. They check repeated local times across changes in UTC offset, multiple periods, missing subjects, deduplication, preserving existing seats, expired periods and invalid opening windows. No connected Android device was available. UI, accessibility and push delivery remain unverified.

### 2026-12-23 study and search

The app type check, ESLint on changed app routes, study modules, resources and search tests, and all 41 client tests passed on the Mac. A missing Node test global and unnecessary hook dependency were corrected before rerunning. The PDF test saves and parses a real document in memory with the bundled Noto Sans font. Model calls use controlled doubles. No application build, native inference or release is implied.

### 2026-12-23 notifications

All 34 API tests passed including the isolated Mongo migration. The five push tests exercise the real Express router with in-memory X-Center containers and controlled delivery. Covered registration, revocation, different owners, endpoint restrictions, timing and privacy, duplicate workers, delayed retries, missing membership and invalid receipts. The production server dependency audit returned zero findings. No live delivery is implied.

### 2026-12-23 device integration

All 45 client tests and the five updated notification API tests passed. The four calendar, shortcut and service worker tests passed under Europe/Rome, America/Los_Angeles and Pacific/Auckland. Tested booked vs unconfirmed exams, school periods, a DST boundary, Unicode line folding, injected newlines, both manifest shortcut lists and the register-only notification destination. TypeScript, focused lint and Expo public configuration evaluation passed. Real OS editors, launcher menus, background behavior, push services and native permissions require runtime evidence.

### 2026-12-23 device lock

Three new device-lock policy tests passed with controlled authentication and secure storage. Checked migration of enabled state, settings refresh, missing credentials, cancellation, reauthentication to disable, malformed secure state and web exclusion. Type checking and targeted lint passed. Physical biometric or PIN prompts, modal coverage and resume still need native testing.

### Account recovery on 23 December

The 37 server tests included a synthetic issuer, isolated HTTP and MongoDB migration, same-subject recovery, refresh denial, cross-subject rejection, photo access, protected operation suspension, logout and cookie renewal. Eight focused client tests included stale and missing photos, storage details, switching users, revoked access, aborted reads, Android completion with or without a verified link, and browser cookies. TypeScript and targeted lint passed. Real user consent, biometrics, browser compatibility, App Links and hardware keys need separate verification.

### Imports and storage on 23 December

44 server tests passed. Tests exercised the official SDK file transport with an isolated HTTP adapter, interruption at byte 8, resume, independent metadata, mismatched digest, permission loss, lost and changed source files, duplicate imports, four-group legacy invitations and expiring records. The migration test interrupted a write before publishing the root, counted the unfinished import, retried it with the original subject and confirmed retained seats, invitation usage, grade scale, private edits and class membership. The actual old database has not been read or modified. The new invitation formatting test, TypeScript and targeted ESLint passed. See the queue for physical, production and restore gates.

### Server profiles and maintenance, 23 December 2026

The isolated client suite passed 60 tests and the local API suite passed 46 on Node 24.14. Both ran with the real Ed25519 signer and verifier. Tests cover invalid and expired proofs, registration and origin mismatches, blocked credential dispatch, lost installation state, switch versus late login, signed-in refusal, operator permissions, stale edits and restoring service after pauses. The client storage and operating systems were adapters. No deployed key was generated or changed. TypeScript and targeted ESLint passed. Runtime browser, native and desktop handoffs remain separate checks.

Ten sign-in and session tests and three server-hosting checks passed after adding Tauri handoff and memory-only sessions. The packaged browser, Rust navigation hooks, IPC behavior and external-key hardware have not run. The Tauri v2 configuration validated against the official JSON Schema. The Mac has a Cargo launcher with no installed Rust toolchain.

### Offline ideas

Four client tests passed for history, reopening, verification references, invalid files, merge choices, filtering, restart, account isolation and stale editors. A test comparing objects created by two isolated JavaScript contexts initially compared different array prototypes. It now compares the actual persisted JSON after reloading. The independent API test passed for account isolation, stale revisions, removal and invalid implementation status. TypeScript and targeted lint passed. Live device file dialogs and account grants remain unverified.

### Welcome and screenshot tooling

Seven client tests passed for new and existing installations, replay, sample reset, deterministic content, device and theme matching, PNG parsing, capture paths and host isolation. TypeScript and targeted lint passed after using the React Native 0.88 component reference type and declaring the Node environment for repository scripts. The structural screenshot check passed. The release gate correctly rejected all seven missing device groups. A fresh Expo compatibility check reported eleven recommended patch updates in SDK 58. These will be aligned before browser verification. No browser, camera or native screenshots have yet been generated for this revision.

### Expo dependency alignment after 50353cd

The SDK 58 compatibility check flagged 11 new patch releases. The Expo installer exited during its second invocation. A separate npm install reconciled the lock, and the next Expo compatibility and public config checks passed for Android, iOS and web. The initial refreshed audit counted 15 high and seven moderate findings including parent packages. A non-breaking audit fix alone left them unchanged.

The old grade display was the only caller of the removed chart package. Its text and progress no longer pull in an SVG/CSS parser. There were no remaining imports for the extra segmented control, subject picker or modal date picker. The TypeScript alias is already in tsconfig and supported by Expo Metro. Two narrowly scoped dependency overrides use plist 5.0.1 in simple-plist and minimatch 11.0.21 in the Expo fingerprint tool. Remove these overrides when the upstream ranges allow the fixes directly. Node 24.14 passed the property-list round trip, ignore-pattern regressions, TypeScript, Expo version check and configuration evaluation. The full npm audit returned zero findings. Validate native build tooling and Metro aliases separately when the queue allows builds.

### Theme, icon and language settings

Three client tests and one API test passed for valid schemes, unsupported values, custom swatches including white and black, calculated text and button color contrast, native resource references, stale user preferences, older devices and account boundaries. TypeScript and targeted lint passed. Numerical contrast checks compare the selected colors against reference surfaces. They do not establish end-to-end contrast over blur or actual launcher switching. Device settings and browser review remain.

Sixteen session, local-class and developer regression tests passed after adjusting previous navigation entry points and passkey startup. TypeScript passed. Lint showed no errors and 14 warnings in the class, notice and web installation views, down from four errors and 53 warnings. Generated Expo declarations remain checked by TypeScript. Dialog presentation and navigation require runtime review.

### Registry navigation regression pass

Run the app tests in `dates.test.cjs`, `examSlots.test.cjs` and `notices.test.cjs` with Node's test runner. The nine checks cover older and adjacent periods, rescheduling, missing dates, rapid Android dialog events, daylight saving, existing seats, booking windows, notice dates, searching and mixed response references. The 13 cases in `server/db/managed.test.js` include class authorization, concurrent bookings, response visibility, immutable replies, timetable overlaps and stale updates.

For runtime verification, start a fresh guest session, add two subjects to one period, change it and reopen the same day. Check portrait swiping and desktop weekday selection. Confirm the search field appears on long rosters and that profile settings retain a migration entry. With separate synthetic school accounts, send a written reply and a decision. Refresh as a teacher and a different student. Ensure the second student sees no reply from the first and that an old class link cannot edit a newly selected class.

### Web distribution and offline policy

Run `node --test tests/{distribution,install,offlineShell,updates,releases}.test.cjs` in app. All 23 tests passed on Node 24, including checksum and channel filtering, browser installation methods, partial installation, authenticated requests, cache recovery, activation by identifier, duplicate requests, stale results, cancellation and release acknowledgments. These are isolated tests with a simulated worker and installer. Verify the actual static export, browsers and target devices independently. The public listing check retrieved the two 1.0.5 device packages and detected no eligible direct upgrade.

## Changed logic coverage

Run `npm run test:coverage` independently in app and server on Node 24.14 or newer within the 24 series. Each command runs that project's suite, records original source locations with Istanbul, then compares lines and branches to the initial overhaul commit in `config/performance-budgets.json`. Set `COVERAGE_BASE` to an ancestor SHA for a narrower change review. Use a full checkout. A missing baseline or instrumenter error must fail the check. Reports are written to the project's `node_modules/app-coverage.json` or `node_modules/server-coverage.json`. A dirty report includes uncommitted changes. Never attribute those results to the clean revision alone.

Measured logic covers .ts and .tsx modules in app/data, app/utils and app/constants and the server entry point and database tree, including API routes. The generated screenshot import map, declaration files and test fixtures are excluded. The comparison counts changed executable lines and changed branch arms, including modules the tests never load. A run fails below 80% changed lines or 70% changed branches. No relevant changes produce null coverage for that metric. UI routes, presentation components, native sources, plugins and release scripts require their own interaction, artifact and platform checks.

Use `npm run lint` in both projects and `npm run typecheck` in app. The API uses the Node watcher during development. The client test harness in `tests/render.cjs` mounts React 19 in a disposable DOM with isolated native adapters and an in-memory account. The tests exercise actual context providers. They do not operate the Expo UI, authenticate a person or submit school data.

## Native study adapters

The model adapter suite passed four isolated tests for cancellation, cleanup, duplicate calls, supported platforms, file integrity, temporary copies and package source verification. Expo autolinking listed the Apple module in iOS React Native configuration and MediaPipe only on Android. The changed Swift file passed the Xcode beta parser. The 0.10.22 tasks-genai archive from Google Maven contained all four Android ABI directories and its arm64-v8a and x86_64 engine load segments had 16 KiB alignment. This does not verify the complete application binary. Physical model inference, low-memory conditions and the system document picker remain device checks.

## Source checks in GitHub Actions

The UADS source quality workflow runs for testing pushes, pull requests into active integration and release branches, manual checks and reusable workflow callers. It never packages the application. The two Node jobs install their own locked dependencies, run lint and changed-logic tests, retain separate coverage reports and audit development as well as runtime dependencies. The client also checks TypeScript, Expo package compatibility, configuration, translated history, screenshot references, public vector artwork and required icon dimensions. Missing platform screenshots stay visible in the report and block the later release check.

Run `python3 scripts/check-source.py --tools` from the repository root. The script checks tracked first-party files, lockfile consistency, dependency hosts and the SHA-512 of each local SDK package. It downloads the reviewed Gitleaks and actionlint tools into memory from their upstream releases, verifies SHA-256 before execution and removes each temporary executable on completion. The history check starts at the same overhaul baseline as the coverage comparison. The supported tool hosts are Apple Silicon macOS and x86-64 Linux. A missing tool or unavailable network is a failed check. The manifest job also runs the structural validator and independent AltSource test suite.

## Android pickers

The supported SDK 58 combination is @react-native-community/datetimepicker 9.2.1 and expo-document-picker 58.0.5. The date and time controls use the [Android imperative interface](https://github.com/react-native-datetimepicker/datetimepicker). One dialog may be open. Leaving the screen or backgrounding the activity cancels that owner. A stale callback cannot change another field. The Android installation step rechecks the activity and [FragmentManager lifecycle](https://developer.android.com/reference/androidx/fragment/app/FragmentManager#isStateSaved()) on the UI thread, handles a stale dialog or transaction refusal through the manual input path, and clears a failed document launch before retry. The small edits apply only to reviewed package digests. Check updated upstream sources before changing either dependency. These changes require a native binary.

Run `node scripts/patch-pickers.js --check` and `node --test tests/dates.test.cjs` inside app. On Android check opening each picker twice quickly, switching date/time, rotating during selection, background and resume, system Back then reopen, dismissal by navigation and recovery after no document handler. Include subjects, a timetable period, exam times and resource uploads. Record the OS, model, build and an anonymized native failure trace if a crash recurs. The lifecycle risk was found by source inspection. No physical crash trace was available.

## Browser session checks

Run `npm run test:browser-session` from app after installing both packages. This source check requires Chrome, Node 24 and OpenSSL. Set `CHROME_PATH` when needed. The test uses an ephemeral Chromium profile, an in-memory leaf certificate trusted only in that process and loopback name resolution. The identity exchange, avatar, mail sink, students and record containers are test fixtures. The Express callback, pickup, session and profile handlers, browser redirects and cookie jar are real. No system certificate, DNS or proxy settings change. It does not open a user's browser profile or contact the live identity service.

The test passed in local Chrome on macOS with a partitioned HttpOnly cookie. It checked the marker, name, surname, username, photo, friend, logout, rejection of a subsequent read and one exchange. A simulated provider cannot attest to the real consent screen, passkey, security key, Safari or another device.

After a web export, `npm run preview -- <output-directory>` serves only the specified export at 127.0.0.1. Choose a directory containing a prepared index and Expo static assets. It does not proxy the API. A user-opened preview uses its compiled server address. The automated lab is separate and always intercepts all hosts inside its isolated browser.

## Browser candidate

After the implementation gate, use both lockfiles, a Chrome installation and a prepared Expo export with the matching build revision. In `app`, `npm run test:web` starts the loopback browser lab for the selected `SCHOOL_EXPORT` (defaults to `dist`). The lab uses a real browser, local Express routes, a temporary test TLS certificate, synthetic records, an in-memory mailbox and a substitute issuer. Never point it at a live account. Origin and callback handling stay active. This is separate from the source-only session test.

`scripts/ci/browser-quality.js` injects the installed test-only [Web Vitals library](https://github.com/GoogleChrome/web-vitals) before first paint. The short guest journey reports a Chromium lab sample, not field percentiles. Gzip sizes sum the initial script resources once each using the local files, excluding the offline worker's background transfers. Compare observations with `config/performance-budgets.json`. The client ships no measurement collector. Axe scans cover WCAG A and AA rules through 2.2. Review incomplete rules, keyboard operation, narrow and wide layouts, contrast, screen readers and physical controls separately.

Run `npm run capture:web -- --from-export` on a clean revision, verify with `npm run screenshots -- --web`, then repeat web export and testing with the new images bundled. Preserve any missing native evidence in the ledger.

At ec1f1e4 the first export revealed three browser failures. Expo Router split editors, details and settings into dynamic JavaScript files whose names retained brackets. The offline registration missed these files, leaving editor and history pages unavailable after network loss. Include bracketed names and the +not-found route, and fail preparation on any unrecognized Expo script or style. Six isolated worker tests passed following the fix. macOS LibreSSL also interpreted the test certificate output name as a literal file. The browser fixture now keeps its ephemeral key in memory and the cross-site sign-in check passed on macOS. The accessibility check found an image label without a role during onboarding. Rerun the complete flow with these changes before accepting the export.

### Web revision and navigation checks, 26 December UTC

Chrome 159 exercised the export from 4868318. Eight flows passed on the first run, including the offline editor, offline version notes and role-restricted school and booking pages. The remaining sidebar assertion confused the two intentional Add subject actions in Home and Registry. Reproduced each route with a live accessibility tree. The corrected test checks Home's heading and passed at 1366 × 830, 1060 × 500 and 390 × 844.

Developer Options reported ec1f1e4 while the HTML reported 4868318. Expo 58 inlined the previous public manifest from Metro's transform cache. The capture check rejected the mismatched revision before writing files. `metro.config.js` includes the public manifest in the [transform cache key](https://metrobundler.dev/docs/configuration/#cacheversion), excluding the clock-only fallback date. Repeated configuration of one revision kept the key stable. Changing either the commit or the channel produced a different key. The capture job compares the running app with Git before it collects any images.

At ad0a3e2 all nine browser journeys passed. Both Developer Options and the capture tool agreed with Git. Chrome 159 on macOS rendered 48 web screenshots from developer samples at device scale factor 2. The six features cover light and dark appearances in English and Italian, with a desktop viewport of 1365 × 878 and a mobile viewport of 390 × 844. `screenshots -- --web` passed with zero stale entries. iPhone, iPad, Android phone, Android tablet and Tauri still lack captures. The initial local mobile web journey measured LCP 484 ms, INP 40 ms, CLS 0 and 1,094,728 compressed bytes of JavaScript. These are isolated samples before embedding the new images, with no production user data.

### Classroom and account checks

`npm run test:web` in app runs the page checks followed by the classroom tests. They use independent Chrome contexts and the same Express router as the mobile client. The local fixture in `server/db/testLegacy.js` refuses an existing database connection. It uses MongoDB Memory Server 8.2.1 to reconstruct a class and verify a mail code, account link, profile and lesson URL. The first run needs the matching MongoDB binary in the development cache or permission to download it. Do not configure production records, a real mail transport or a live issuer for these tests.

The classroom suite exercises grade targets, family invitation and revocation, theme permissions, trash, pending edits after reconnection, document delivery and worksheet export. It checks the recipient's view in addition to the editor's. A real device and provider are still required to assess the native and live services.

The exported-client checks also launch Chrome with a fresh temporary profile. Private contexts cannot offer installation. The regular profile checks the browser's own installability results, manifest errors, trusted installation event and button name. It never accepts a system install. The update test checks acknowledgment after reading the notes on a short viewport. The offline Ideas test verifies JSON export, identical imports and exclusion of expired tools from Back.

### Device preview checks

Run `python3 -B scripts/test_device_previews.py` and, under `app`, `node --test tests/{device-previews,samples}.test.cjs`. These cover runner restrictions, device family selection, control visibility, sample isolation, preview configuration, bad images and capture provenance. Test-only changes are made solely on fresh hosted checkouts.

The [manual workflow](RELEASES.md#pre-release-screenshot-and-picker-checks) exercises the installed iOS Simulator devices, Pixel phone and tablet Android emulators, and the Linux Tauri shell with WebKit. Each Android check uses Android's accessibility hierarchy to operate the actual date, time and file choosers. It checks rapid repeated opening, cancellation, confirmation, returning from Home, rotation, file dialog retries and launcher alias changes, then checks that the app process survived. The desktop job runs the Rust policy tests and the local WebDriver against the compiled app. Check a physical phone separately for vendor-specific calendar and file providers, login return, notifications and launcher behavior.

### 26 December UTC · 9438c06

[Source workflow 51875846458](https://github.com/Xarber/school-manager/actions/runs/51875846458) passed all three jobs. Both locked installs, lint, dependency audits at the configured high threshold, type checks, Expo configuration, history, icon and screenshot validators, isolated browser session, workflow and secret checks passed. The separate local Gitleaks run examined 91 commits and found no matches. Neither check constitutes a full security audit.

| Changed logic from b92291c | Tests | Lines | Branches |
| --- | ---: | ---: | ---: |
| App | 170 | 87.79% | 82.17% |
| API | 63 | 85.78% | 75.48% |

A production-mode Expo web export of 9438c06 ran in headless Chrome 159.0.8154.113 on macOS, with HTTPS loopback origins, a synthetic provider, fake mail and isolated records. All 18 browser tests passed. The 390 × 844 sample measured 480 ms LCP, 16 ms INP, zero CLS and 1,102,301 gzip bytes of startup JavaScript. These are local observations. The same run exercised 1366 × 830 desktop, 1060 × 500 and the short update dialog. Chrome reported no installation errors and offered a trusted installation event. No installation onto this Mac was requested.

- The sidebar kept all five tabs inside the column and preserved the active route on resize. The welcome tour, replay, keyboard entry, web-only return, public version pages, release acknowledgement and expired developer stack passed. An Ideas export re-imported without duplicates.
- The guest created a subject, lesson and homework with networking disabled. Search, reload, confirmed removal, restoration and navigation worked offline. A teacher recovered a subject and class with their original links and a timetable dependency prevented removal. No stale refetches followed deletion.
- The teacher chose priority access, reviewed timetable-derived slots and removed a suggestion. The eligible pupil reserved a seat. The teacher saw it. An ineligible pupil could neither open the URL nor see the restricted records at Home. Grade goals, attendance, family approval, revocation and private notes were checked separately.
- The test exercised X-Center profile fields, friend import, messages, the two school admission steps, legacy mail migration, class PDF transfer, saved summaries, worksheet output, disconnect and conflict review, peer sign-out, privileged appearance assignment, rejection of a second exclusive assignment, hidden choices and optional exit. Identities, school and mail were synthetic. No real account, mail delivery, hardware key, live user container, camera or physical device was involved.
- The 48 browser captures were refreshed at the exact revision and validated with `npm run screenshots -- --web`. Their image digests match the earlier batch. Manual review included an Italian mobile slot picker and English desktop agenda. Axe found no violations in the scanned states. Some layered text contrast and one account sheet ARIA attribute require manual inspection. This does not certify accessibility across all pages.
- A follow-up test passed on the same export with the historical package contract, package labels, both installation badges, cache fallback and a missing catalog. In a separate read-only check, the actual release reader selected stable 1.0.5. Both downloads matched the recorded size and SHA-256 (36,565,197 bytes iOS and 200,815,689 bytes Android). The public AltSource version list points to that IPA. The top-level version still says 0.0.0 and lacks current permission information. `update_json.py --verify` correctly failed. Local `.github/apps.json` exactly matched regeneration and preserved the public version history. Publication and external store enrollment were not performed.

### PWA installation on a disposable desktop

The manual `pwa` target of the device check runs only on GitHub's hosted Linux runner for `testing`. It builds the ordinary web entry, starts the HTTPS loopback harness in a temporary Chrome profile and uses [Chrome’s PWA protocol](https://chromedevtools.github.io/devtools-protocol/tot/PWA/) to install the manifest identity from the test site. It checks the standalone window, one-time tour and absence of an install action, closes the window, launches it again offline and opens Registry from Home. It requests removal even on failure. This does not install a test app on a developer's computer or verify Safari, Chrome on Android, or physical home screens. The ordinary browser suite checks the real offer independently without accepting it.

### Simulator installation

On [job 160384040427](https://github.com/Xarber/school-manager/actions/runs/51876016739/job/160384040427) Xcode 27.1 produced the preview for arm64. Both installs reached the original 120-second limit. A second timeout during iPhone shutdown obscured the install failure. Neither attempt got to the launch command. The specific reason for the slow installation is unknown.

The isolated preview uses [macos-26](https://github.com/actions/runner-images/blob/main/images/macos/macos-26-arm64-Readme.md) for a second supported runtime. Its Xcode 26.6 meets the [Expo SDK 58 minimum](https://docs.expo.dev/versions/latest/). Only the ephemeral simulator uses Xcode’s ad hoc simulator signature. It receives no developer credentials. Verify the signature before install, check the installed bundle identifier and simulator platform, and compare the embedded JavaScript byte for byte before launch. Give startup and installation up to six minutes each. A timed-out install needs the same positive verification. A shutdown failure never supersedes a launch or install error. This change leaves native release builds on their established runner.

### Android preview discovery

[Job 160396997616](https://github.com/Xarber/school-manager/actions/runs/51880036281/job/160396997616) compiled the release-mode x86_64 preview with R8 and lint. Both profiles were accepted by avdmanager, but emulator 37.3.10 reported “Unknown AVD name” before boot. No picker behavior can be inferred from that attempt. The controller now gives [both SDK tools](https://developer.android.com/tools/variables) one explicit, disposable directory per profile, requests the matching [AVD path](https://developer.android.com/tools/avdmanager), verifies discovery before boot, and limits diagnostic waits on a disconnected emulator. A controller test checks both discovery and rejection of an unrelated device.

### Desktop rendering

A visual review of [job 160396997883](https://github.com/Xarber/school-manager/actions/runs/51880036281/job/160396997883) rejected the first Linux captures despite successful PNG validation. The 1180-pixel window had a narrow plain agenda with missing glyphs. Replaying the packaged style policy in Chrome and adding the named sheets restored the two columns. Run `npm run export:desktop` before compiling with Cargo directly. The Tauri CLI calls it through `beforeBuildCommand`. The desktop driver now checks loaded font faces, active CSS rules and capture width. Inspect representative images before importing the set. Web-only image and style dependency changes invalidate the web and Tauri captures. Native mobile captures depend on the shared renderer and actual native dependencies.

### iPad preview

[Job 160396997422](https://github.com/Xarber/school-manager/actions/runs/51880036281/job/160396997422) verified the installed simulator bundle on an iPad (A16) with iPadOS 26.5. The 24 captures at `cd696a853060caef56ac9ce54cac47da4f16f3c9` passed metadata, archive digest and image validation. The English agenda and all six dark Italian views were visually reviewed. The iPhone boot timed out before installation, so this is tablet-only evidence. The following desktop and browser style changes do not affect the native renderer.

### Linux browser handoff

The desktop check uses [Tauri WebDriver](https://v2.tauri.app/develop/tests/webdriver/) and a temporary XDG HTTPS handler scoped to the hosted Linux job. The browser handles only a reserved preflight address and the exact synthetic authorization link. Requests are intercepted in a temporary Chrome profile with external name resolution disabled. The driver requires a preflight receipt before clicking a control in the isolated renderer, then verifies rejection of another host and receipt by a separate browser. No user data, account or real identity exchange is involved. The handler test rejects all other inputs before launch.

Chrome on macOS opened both intercepted fixtures. The initial local policy test tried to resolve the private test origin outside the Chrome DNS mapping. It now uses the exported HTML directly for the document response. The corrected test passed with empty style violation history during capture and blocked an unapproved style. Separate tour and profile checks passed with one accessible name for each image on 7f7f614.

### Teacher access and offline navigation

On the 7f7f614 export the new browser scenario reached an approved role but timed out on **Create a class** until a full reload. The regression covers a separate administrator, the pending state, same-session creation and preservation of the existing class. The hook test checks disabled, unchanged, changed and failed reads. A separate two-device planner test matched **Homework** in the Registry before reaching the similarly named planner action. Waiting for the private entry heading fixed this ambiguity and the offline edit, conflict and remote sign-out scenario passed again.

### Browser, keyboard and desktop checks on d7ee819

The [source workflow](https://github.com/Xarber/school-manager/actions/runs/51886109039) passed with 179 client tests (87.90% changed lines and 82.39% changed branches) and 64 server tests (85.81% and 75.66%). Both package audits returned zero known vulnerabilities. The web export passed all 23 journeys in Chrome 159 on macOS, with a loopback startup sample of 456 ms LCP, 16 ms INP, 0 CLS and 1,107,820 compressed JavaScript bytes. These measurements describe the lab only.

- The class form had one heading and preserved Back and Cancel. Keyboard checks on d5603b3 included a 320 × 480 view, short landscape at 640 × 390 with device scale factor 2 and tabbing down to Create. The export tests cover keyboard access, reflow, Back, deep links, mobile controls, reduced motion and semantic checks via axe. A device scale factor alone does not measure text scaling.
- On d7ee819, manually reviewed the landing page, navigation, appearance disclosure and compact dialog. The icon-only controls flagged for review by axe named the previous and next previews correctly. Solid-color icon checks included the landing arrows (7.58:1), the tour action (6.56:1), the selected light desktop tab (5.45:1) and the selected dark mobile tab (10.14:1). Checked the mobile tab bar at 360 × 640, the desktop at 1366 × 830, and Escape in a 640 × 320 dialog. Glass surfaces and custom colors still warrant visual checks on real devices. No system screen reader results are inferred here.
- The [Linux job](https://github.com/Xarber/school-manager/actions/runs/51886317487/job/160417232273) passed both Rust tests, the system browser handoff to the isolated HTTPS handler and the WebKit rendering checks. The measured width was 1180 pixels with 378 active style rules and the icon font loaded. Confirmed the two-column agenda, calendar, booking, messages, grade target and worksheet in English/light and Italian/dark after validating the archive digest. This exercises the built Tauri shell with the preview entry point. Production sign-in and signed installers are separate checks.

### Desktop PWA display mode

[The first d7ee819 installation check](https://github.com/Xarber/school-manager/actions/runs/51886317487/job/160417232219) succeeded at installing and opening a window, then timed out waiting specifically for standalone display. The original log did not record its actual mode. Simulating the other declared installed mode exposed a separate reproducible issue on that export. The browser displayed manual installation instructions in the window. Verify both the real installed window and the simulated media-query case when changing this code.

### PWA launch and focus on ca26671

[The Linux desktop install test](https://github.com/Xarber/school-manager/actions/runs/51887752697/job/160421765194) passed. The clean Chrome profile initially opened the DevTools installation in a browser tab. Choosing standalone in this disposable profile opened it in its own window, then reopened it offline in standalone mode. The check reached Registry and its lessons control without a connection, then uninstalled the disposable app. The separate simulated overlay regression failed on d7ee819 and passed on dc619c9 and ca26671. The real window used standalone mode, so live overlay geometry remains unverified.

The simulated 200% page-scale check failed on dc619c9 when Continue received focus but part of its label stayed outside the 683 × 415 visual viewport. The same test, the small-screen tour, the Chrome install prompt and the overlay check passed on ca26671. This checks visual viewport zoom. Screen readers and OS-level accessibility settings still need device review.

### Android emulator on d7ee819

[The Pixel 7 phase](https://github.com/Xarber/school-manager/actions/runs/51886317487/job/160417232489) passed on Android 35, x86_64 at 1080 × 2400. It verified the installed preview, 24 captures, date and time confirmation, back, rapid duplicate opens, rotation, Home and foreground return, DocumentsUI opening and cancellation twice, switching launcher components and returning to the original one with the same process ID. The next emulator failed before launch with a KVM permission error. The log does not establish why permission changed. Grant access only to the current hosted runner user immediately before each launch and [check acceleration](https://developer.android.com/studio/run/emulator-acceleration) for each device. Six controller and eight preview tests and actionlint passed after the change.

### 2026-12-26 · Android retry and Apple simulators

[The retry at f49e4f8](https://github.com/Xarber/school-manager/actions/runs/51888205186/job/160423213417) confirmed KVM before both launches. Pixel 7 (1080 × 2400) and Pixel Tablet (2560 × 1600), Android 35 x86_64, each passed the repeated date and time dialog, confirm and cancel, Home and resume, rotation, two file picker cancellations and launcher alias round trip. The process ID remained the same. The test excluded actual personal files. GitHub archive 17889317727 passed the digest check and contained 24 captures per device.

[The Apple simulator job at d7ee819](https://github.com/Xarber/school-manager/actions/runs/51886317487/job/160417232515) passed the iPhone and iPad preview launches. Archive 17888358990 passed the digest check with 24 captures for each category. Inspected light English on iPhone and dark Italian on iPad. These jobs run the real sample components in a disposable entry point. They do not establish normal app startup, physical hardware support or a signed installation. The captures precede the new exam controls and must be refreshed before inclusion.

### Exam reservation review

On ba88577 the 22 booking policy and managed classroom API tests passed. They cover simultaneous changes, ineligible students, full-seat swaps and the distinction between student and staff responses. On 4799daf all eight seat and timetable tests in `examRoster.test.cjs` and `examSlots.test.cjs` passed. Full browser scenarios use separate instructor and learner contexts, compare saved reservations against the preview and submit an outdated draw after a student books.

### Regular Android guest smoke test

Run `python3 -B scripts/test_device_previews.py` for the controller, coordinate, safety and measurement tests. Run `node --test tests/device-previews.test.cjs` from `app` for the checkout guards. After the build gate use the manual `guest` workflow described in RELEASES.md. It executes `scripts/android_guest.py` on a fresh instance of the regular app. Test-only credentials and real accounts are unnecessary.

The guest job uses [Activity Manager startup timing](https://developer.android.com/topic/performance/issues/launch-time) for the initial display. This excludes the wait until controls become usable. [Android dumpsys](https://developer.android.com/tools/dumpsys) provides sampled proportional memory in MiB and the recent frame buffer. Drop frames with nonzero flags and missing, reversed or incomplete timestamps. Report the median and the nearest-rank 95th percentile in milliseconds. One missing category is a measurement gap. Emulator graphics timing, individual memory samples and UI Automator polling cannot certify production frame, peak-memory or navigation budgets.

### Regular iPhone and iPad guest smoke test

`scripts/guest_target.rb` uses the Xcodeproj version supplied with CocoaPods to add the independent UI test target after prebuild. It sets [PRODUCT_NAME](https://developer.apple.com/library/archive/documentation/DeveloperTools/Reference/XcodeBuildSettingRef/1-Build_Setting_Reference/build_setting_ref.html) in both test configurations and checks the saved target against its bundle reference before invoking Xcode. `scripts/GuestUITests.swift` uses [XCUIApplication](https://developer.apple.com/documentation/xcuiautomation/xcuiapplication) to continue and skip the tour, enter a subject and a local lesson using accessible control names, terminate the app and reopen the saved editor. `scripts/ios_guest.py` requires the named test result and a successful Xcode test exit on the selected simulator. This exercises the signed-out workflow without a reachable API. The simulator still has networking.

Local validation used Xcodeproj 1.28.1 with an in-memory project. It checked the source reference, unmodified host, dependency, scheme, duplicate and runner guards. Swift 6.4.4 parsed the file with a macOS sysroot warning. Simulator compilation and execution require Xcode on the runner. Ten Python controller tests, eight JS device checks, ESLint and actionlint passed.

### 2026-12-26 · complete browser pass on 61ca099

All 27 Chrome 159 journeys passed against the isolated HTTPS lab and the exported web shell `4b67fc16a90b74b6921c7f3a`. The simultaneous change case preserved the student's seat. The first booking report locator expected a space where the preview has real newlines. After adjusting only the test, the instructor drew students twice, approved one preview, swapped full slots, checked counts and optional names, moved a group to Tuesday or Thursday at 08:00 in Europe/Rome and cleared upcoming bookings. The student saw only their reservations under My bookings. Inspected dark mode in the 390 × 844 viewport including the clipboard notice. The browser test previews the text without writing to the host clipboard.

The loopback lab recorded 476 ms largest contentful paint, 40 ms interaction to next paint and zero cumulative layout shift. Initial compressed scripts were 1,113,883 bytes. This sample is separate from network performance in schools. The two web device categories produced 48 current captures. [The installation job](https://github.com/Xarber/school-manager/actions/runs/51891103488/job/160432502895) passed. [The Linux desktop job](https://github.com/Xarber/school-manager/actions/runs/51891103488/job/160432502906) passed and supplied 24 reviewed captures in artifact 17889771687.

### X-Center ID SDK round trip

Run `node --test db/sdk.test.js` in `server`. With a synthetic issuer the unmodified SDK completed discovery, PKCE, a signed ID token, UserInfo, proof-based pickup, one refresh and a temporary subsequent session. Assertions cover the original user ID, default student role, full names, username, email eligibility, profile photo bytes, friends, account overview, personal and service record separation, sealed credentials, sign-out after unavailable provider revocation and rejection of the old session and a mismatched nonce. The first fixture used a raw Basic credential comparison and the wrong format for the independent device proof. The provider double now reads the SDK's form-encoded fields and passes a 64-digit hexadecimal device verifier. The test and ESLint passed without a production code change. See XCENTER_ID.md for live discovery limits.

### Two-server browser verification

On the 61ca099 web export a separate HTTPS origin hosted the real signed identity and service check routes. With a signed-in synthetic learner the app could test a destination with no option to switch. A signed-out context rejected an unreachable destination, tested and saved the correct code, switched to the verified campus and chose the default again. A new tab in that same browser context kept the default throughout. All requests to the secondary server were free of product authorization, markers and cookies. The test only retains paths and a boolean indicating whether credentials arrived.

The first run reloaded before the confirmed server switch had finished. It now waits for the destination to answer. A second run showed that the browser's single-page helper does not support a second tab. The final passing test uses an explicit two-tab context. This proves browser isolation in the lab. Independent production registries and native restoration remain separate tests.

### Offline guest on Android

The [regular guest app at 61ca099](https://github.com/Xarber/school-manager/actions/runs/51891103488/job/160432502928) passed first launch in airplane mode, Continue and Skip, subject and lesson creation, opening and dismissing the lesson time picker and reopening the saved lesson in Edit after process termination. The [separate probe](https://github.com/Xarber/school-manager/actions/runs/51891103488/job/160432502524) passed on both phone and tablet. The next guest check also confirms removal from the lesson editor, saving separate homework, a second cold restart, recovery in Profile → Offline Class → Deleted items and reopening the original title.

| API 35 x86_64 Pixel 7 emulator | Initial display | Sampled PSS | Frames | Median | p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fresh launch through Home | 2,780 ms | 164.42 MiB | 45 | 107.04 ms | 361.10 ms |
| Save lesson | — | 139.36 MiB | 114 | 99.63 ms | 219.01 ms |
| Reopen lesson | 1,828 ms | 139.71 MiB | 46 | 89.58 ms | 351.16 ms |

The process started cold both times. TotalTime met the 3,000 ms initial display target. These memory snapshots do not establish peak usage. Frame times under SwiftShader exceeded 16.7 ms. Navigation timing and the frame budget on a representative physical device remain open. The sample includes multiple interactions and launch, so it cannot identify a slow component on its own.

### Multi-tab PWA updates

The browser laboratory can rename a lazy-loaded planner file and rebuild its loader, entry document and worker entirely in memory. The test deliberately withholds the matching document at first. The browser must refuse the incomplete cache and leave the working version active. On retry it must show the release highlights, wait for confirmation and reload only the approving tab. In a separate editor the lesson must still be editable and save offline, the redundant prompt must disappear and My planner must still load from the older tab. A final offline reload verifies the lesson and new entry document.

On 61ca099, replacing only HTML passed. Replacing a route file exposed a stale update offer and an offline module load failure. The worker fix recovered My planner in the old tab. The coordinator and worker tests cover activation while reading notes, manual and automatic checks, two-tab invalidation and filtering the previous cache. Run the full journey against a fresh export after changing client code.

### Two-window data integrity

Independent copies of the old class and account stores reported two successful saves each, but only one subject link and one queued change survived in shared storage. On web export 61ca099, a second Home tab failed to pick up a newly created subject in 12 seconds. A separate interrupted-write test reproduced an old class name with a new revision after receiving an acknowledgment without a response body.

The local class, personal records, sync, mounted record and storage tab suites passed 42 checks after repair. They include concurrent subject and lesson links, two upload attempts, an edit during a send, stale pending drafts, scope filtering, a quota failure between writes, an acknowledgment with no fields and a delayed response racing a newer revision. The browser test opens two Home tabs with airplane mode simulated, creates lessons simultaneously and checks the unsaved title in the second editor after the first saves.

### Alternate icons in the Simulator

The manual `ios` preview compares the installed script bundle with the build and verifies alternate icon entries in both iPhone and iPad dictionaries. It won't reuse a simulator with an earlier screenshot or launcher report. After all 24 captures per device, the hostless `IconUITests.swift` test taps a control in `picker-probe.ios.tsx` and acknowledges only a system alert about the icon. The preview uses the same `selectAppleIcon` as the app and saves a result only after reading back the icon name. A missing callback, an absent alert or a successful XCTest alone cannot prove the change. The simulator needs no Apple credentials. Physical Home Screen behavior, account assignment and physical alert handling need separate checks. For those checks, change an authorized theme, observe the system alert, cycle foreground twice, relaunch and sign out. Verify the default icon returns without duplicate alerts.

### Home Screen installation in the hosted test environment

Two additional choices in the manual `testing` workflow serve the actual export on loopback. They set an invalid API hostname and have no school account, publication or signing credentials. The process refuses an occupied port and checks that its own listener has stopped before an offline launch. Neither touches a developer's personal browser.

- `pwa-ios` creates a Simulator-only UI test bundle in the temporary directory using Xcodeproj. It opens Safari via [XCUIApplication](https://developer.apple.com/documentation/xcuiautomation/xcuiapplication/open(_:)), follows [Add to Home Screen](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/27/ios/27), enters from the installed icon, skips the tour, and terminates the web app. A second named test must open the agenda from the icon with the server stopped. Each test must report an executed, successful case. This process does not install School Manager's native app.
- `pwa-android` uses the bundled Chrome in a new Google Play image on the Linux runner. It reaches the loopback export using [reverse port forwarding](https://developer.android.com/develop/ui/views/layout/webapps/access-local-server). The empty device starts in the stock network state so Chrome can reach its usual [WebAPK service](https://web.dev/learn/pwa/installation). No account or real school endpoint is used. It checks for actual installer buttons, known system states, a launcher icon, guest entry and a new Android package. Before the second launch it enables airplane mode, disables Wi-Fi, closes Chrome and any unique newly created WebAPK, and stops both the server and tunnel. A browser shortcut that opens a tab fails the standalone check. This cannot verify a physical launcher.

A local port check on 8402b61 returned the manifest, entry and service worker, rejected missing chunks and an API request, and verified the server closed. The Xcode project and scheme checks use an in-memory object, and the Swift parser on the Mac has no Simulator SDK. Only runtime checks can establish installation.

### Updated worksheet and resource checks

At 1ef0e73 the browser exercised an uploaded synthetic PDF, checked the exact downloaded bytes, saved and expanded a long summary, printed a guided worksheet and compared the saved three-part worksheet with the editor. The saved text fit the mobile page without an inner scrollbar. Chrome captured all 48 web images in both languages and themes. Review of the mobile and wide states confirmed the last exercise is visible. The 24 older iPad captures are tracked separately until refreshed.

### Web and repository evidence at 12094b4

The client export at 1ef0e73 used shell `dc20e8d14768b82b0ddd8463`, with 199 installed files and 19,396,163 bytes. All 30 Chrome journeys passed in 196.72 seconds against that export. The mobile first-entry lab measured 476 ms largest contentful paint, 40 ms interaction to next paint, no cumulative layout shift and 1,116,213 bytes of gzipped initial JavaScript. These are isolated samples. The automated accessibility checks include manual-review reminders for contrast on composited surfaces.

[Source workflow 51898978310](https://github.com/Xarber/school-manager/actions/runs/51898978310) passed on 12094b4. The record included the 48 reviewed browser images, the updated worksheet test and the Chrome boot guard. The branch and remote testing heads matched. All 139 commit subjects since the published baseline used Conventional Commits. At this point 82 relative links resolved across 19 guide pages and the 25 task records were present in order. The repository and GNU license texts matched after whitespace normalization. Checked the Expo, Express and Tauri manifests and the links to the repository and license on the landing page. This review covers the guides, task history, package metadata and the features exercised by the browser suite. It cannot establish native or live-account behavior.

### Mobile browser installation follow-up

[Chrome on API 35](https://github.com/Xarber/school-manager/actions/runs/51899198708/job/160458429187) loaded the isolated landing page and exposed “Customize and control Google Chrome.” Both that name and “More options” are accepted. Installer actions exclude the page's WebView, which has its own Install link. On [Safari](https://github.com/Xarber/school-manager/actions/runs/51898346405/job/160455691588) the first loopback server missed a 15-second deadline. The iPad diagnostic read an index that had disappeared. The server now checks for early exits while allowing cold-start contention. Safari captures button labels from one snapshot. Seventeen controller tests, Swift syntax, loopback manifest, worker and page checks passed locally. This does not establish installation on either mobile browser.

[Guest on iPhone and iPad](https://github.com/Xarber/school-manager/actions/runs/51896769968/job/160450668518) opened the tour and subject editor, where a single XCTest typing request entered Gtry instead of Geometry on both targets. The next exercise reads each letter, checks an uninterrupted burst after the keyboard has opened, and requires cold removal and recovery with a second assignment preserved. [The simulator capture job](https://github.com/Xarber/school-manager/actions/runs/51896769968/job/160450668289) saved both image sets but received no alternate icon readback. The revised check waits for the app to become active, reports progress separately and requires both the returned icon name and a fresh read from UIKit. Nine appearance tests including a foreground transition passed locally, along with TypeScript, focused lint, Swift syntax and in-memory project checks. Neither failure has been dismissed as a simulator issue.

[Desktop on 12094b4](https://github.com/Xarber/school-manager/actions/runs/51899204978) passed its Linux WebKit run. Verified the GitHub digest and imported 24 full-size captures. Visual review of dark Italian and light English frames showed all three exercise prompts on the saved worksheet. These captures cover the desktop renderer only.

[Android phone and tablet on 12094b4](https://github.com/Xarber/school-manager/actions/runs/51899201897/job/160458439364) passed repeated picker launches, cancellation, retry, confirmation, rotation, foreground return and launcher changes. The device-specific ZIPs passed the workflow digest, revision, file list and PNG checks. Imported 24 screenshots per device. A dark Italian phone and a light English tablet review both showed the complete worksheet. Coverage is limited to disposable Android 15 emulators. No physical phone, third-party file provider or OEM launcher was attached.

[Android browser start on 9d9e87e](https://github.com/Xarber/school-manager/actions/runs/51901415081/job/160465521981) failed in the fresh emulator's window manager after the boot property was set and before Chrome opened. The command exited with no diagnostic text. The runner now waits for display commands to respond and for positive dimensions, for at most 75 seconds plus the final command timeouts. A controller test covers an error, a timeout and zero dimensions before a successful response.

### 26 December UTC · source and guest recovery

[The 9d9e87e source run](https://github.com/Xarber/school-manager/actions/runs/51901197848) completed at 05:12:35 UTC on the remote testing revision. All 144 subjects in the revision range from b92291c used Conventional Commits. The app passed 196 tests and the isolated browser session. The server passed 66. Both clean installs and audits, ESLint, TypeScript, Expo validation, patch fingerprints, worker and release metadata tests, workflow checks and the Gitleaks scan of the change range passed. Both npm audits reported zero vulnerabilities in that run. Changed logic coverage on the app was 88.52% of lines and 82.83% of branches. On the server it was 86.38% and 76.58%. These numbers exclude native UI and generated code.

[Regular Android guest on 12094b4](https://github.com/Xarber/school-manager/actions/runs/51899195337/job/160458419269) completed the offline tour, subject, lesson, picker, force stop, reopen, lesson deletion and homework creation. A second cold start confirmed the deleted lesson stayed absent. Profile → Offline Class → Deleted items restored the lesson and the original title was editable again. The separate homework survived.

| API 35 x86_64 Pixel 7 emulator | Initial display | Sampled PSS | Frames | Median | p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fresh launch through Home | 3,271 ms | 138.25 MiB | 46 | 136.75 ms | 533.64 ms |
| Save lesson | — | 141.57 MiB | 110 | 117.24 ms | 272.20 ms |
| Reopen lesson | 1,785 ms | 141.19 MiB | 39 | 100.57 ms | 520.53 ms |

The first sample exceeded 3,000 ms and frame times exceeded 16.7 ms. The [preceding run](https://github.com/Xarber/school-manager/actions/runs/51896769968/job/160450668415) measured 1,916 ms and 1,591 ms respectively on first display and reopening. These cold starts use different hosted VMs and software rendering. They do not establish device performance, cause, peak memory or input latency.

The older web export contained 24 iPad images in addition to the 48 responsive web images. Before the final Apple import, 9,672,206 bytes of device and packaged desktop images were available in the shared list. Commit 8545d85 selects the matching platform at bundle time and loads an asset only when requested. Fifteen screenshot and offline-shell checks, focused lint and TypeScript passed. A production transform test covers iOS, Android and web with the installed Expo preset. The shell check excludes packaged desktop views while retaining both web sizes. Use a fresh export to measure the actual installed bytes.

### Mobile browser installation follow-up

Chrome 124 on API 35 reached the install action in [51902503169](https://github.com/Xarber/school-manager/actions/runs/51902503169). The first launcher page had no School icon. This does not confirm installation. The controller now waits for asynchronous pin confirmation and checks the neighboring home page and app drawer. All 19 controller tests passed locally, including unrelated entries, drawer placement and wrong packages. The [Android installation options](https://web.dev/learn/pwa/installation) include a browser shortcut and an installed app. A shortcut alone still fails the standalone check. This emulator has no external network during testing.

### Legacy sign-in and translations

Before the change, Chromium could not find a named Add a passkey button in the legacy security view of the 1ef0e73 export. The new browser case in `app/scripts/ci/browser-classroom.test.js` starts with a synthetic email verification, a temporary database and a virtual CTAP2 authenticator. It checks enrollment, an optional name, a separate app exchange, sign-out, sign-in and a link that retains class and lesson IDs. This uses a simulated phone client and a virtual authenticator. It cannot certify hardware keys or native browser callbacks.

The local changed-code suites passed 205 client tests (88.79% lines, 83.25% branches) and 67 server tests (86.53% lines, 76.91% branches) against b92291c. The new client checks cover cancellation, malformed results, account isolation and the opt-in legacy security routes. The two language catalogues matched for 1,665 entries and interpolation fields. The TypeScript syntax check covered literal translation requests and conditional choices. Dynamically assembled keys still need flow tests.

### Mobile follow-up on 26 December

[Chrome on Android](https://github.com/Xarber/school-manager/actions/runs/51902503169) found the install dialog but the initial Home Screen had no icon. [iPhone and iPad Safari](https://github.com/Xarber/school-manager/actions/runs/51901409638) did not finish. The phone reached Add but could not find the installed icon, while the tablet lost the Share options. The updated probes check the active launcher page and the anchored iPad activity list. The generated index includes a consistent installation title with regression checks in the offline shell.

[Android guest on 8058e1e](https://github.com/Xarber/school-manager/actions/runs/51902498797/job/160468988008) passed subject creation, lesson creation, time picker, homework, removal, restart and recovery. Cold display was 2,166 ms, restart 1,680 ms and peak sampled proportional memory 166.23 MiB. Software-rendered frame medians were 116.82, 91.16 and 100.57 ms for Home, Saved lesson and Reopened lesson. Frame p95 was 485.53, 218.60 and 383.46 ms. The frame budget failed. A first-display pass on this rerun does not erase the earlier timing miss or establish a causal speedup. Hardware measurements remain separate.

Frame timing on new emulator runs separates the reported [Android frame timestamps](https://developer.android.com/tools/dumpsys#gfxinfo) from intended refresh to input, input to the sync queue, sync wait, sync to buffer swap and swap to completion. The controller discards unavailable intervals, records their sample counts independently and resets the test package’s frame counters between screens. These timings include scheduling and rendering costs. They do not isolate JavaScript time or predict performance on a physical phone.

Guest and standalone APK samples also report the cumulative `intendedToSwap` interval. For each frame with a valid [Android deadline](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/main/libs/hwui/FrameInfo.h), `deadlines.late` counts completions strictly after that timestamp and `deadlines.samples` gives the denominator. Blank, zero, sentinel and non-increasing deadlines contribute no comparison. Leave the block out when no comparable deadlines exist. A device deadline can span more than one refresh. Keep the 16.7 ms frame target and the per-frame deadline counts separate.

On 29 December 2026 the SSD Android 16 emulator used a 60 Hz display, host GPU and isolated offline guest on APK 155. Tapping Home, Calendar, Profile and Registry three times each from Registry (1.35 s observation per transition) produced 261 standard frames. The diagnostic comparison found 60 late completions. Median intended-to-swap times per transition ranged from 6.25 to 73.29 ms. This baseline predates the new Android layout. The controller regression covers missing fields, multiple window headers, exact-deadline equality and invalid timestamps.

The [iPhone and iPad preview](https://github.com/Xarber/school-manager/actions/runs/51901406220) reached 24 images per device, then timed out waiting for the icon result. The progress file showed `waiting for UIKit`. The [guest rerun](https://github.com/Xarber/school-manager/actions/runs/51901402847) on both devices reached the delete confirmation and failed while looking for a static label. The register entry uses a button role. The next run checks the button and preserves the assertions across relaunch. Locally, 10 appearance tests, 20 device controller tests, type checking, targeted lint, in-memory Xcodeproj setup and Swift parsing passed. This Mac has no usable Simulator SDK. Only execution on a simulator can validate the result.

### Legacy sign-in on the 58607d3 export

The isolated Chrome lab passed both migration paths in 18.6 seconds with synthetic accounts. One used an email code from a local mailbox and the other used a virtual CTAP2 USB authenticator. The latter exercised enrollment, initial naming, renaming, login, a separate app exchange and denial of a reused exchange. Both paths showed the X-Center ID name, username and quota in the account sheet, the existing class membership and the same lesson at its original URL. The exchange used an isolated HTTP client. This excludes real provider login, delivery through external mail, hardware keys and a native browser handoff.

[Source checks on 58607d3](https://github.com/Xarber/school-manager/actions/runs/51907205606) caught a stale assertion about the Safari job after extracting shared XCTest setup. The corrected test requires the isolated endpoint on the hostless target, web export and both Safari launches, and checks their dependencies. Locally the eight preview checks and the complete 207-test client suite passed with 88.88% changed lines and 83.43% changed branches. GitHub passed 67 server tests with 86.53% and 76.86% respectively.

### 26 December UTC · browser and source verification

- The 58607d3 export produced shell `9314b24f7abb0e9f7a81e644` with 176 precached entries and 15,707,656 bytes. All 31 Chrome 159 journeys passed in 205.95 seconds on macOS, with HTTPS loopback, synthetic accounts, a local mailbox and a separate temporary database. The mobile browser sample measured LCP 632 ms, INP 40 ms, CLS 0 and 1,121,780 compressed initial script bytes. These are lab observations. Automated screen checks still flagged colors for manual review.
- Browser checks included keyboard and 200% zoom, responsive navigation and the five sidebar routes, deferred release notes, public and gated deep links, edits across tabs, interrupted school app updates, admission, role and membership changes, old accounts, bookings, activity, import and download. Offline Ideas export and duplicate review passed. Source tests cover status history and safe merge. The custom school flow checked the signed identity and challenge, invalid deployment, session separation and restoring defaults.
- In a separate 1366 × 830 session a synthetic signed-in teacher opened Developer Options with three presses and switched between Profile and Messages. A test buffer captured 15 diagnostic events with only section, action, status, timestamp and duration. No profile, token or URL was visible. The previous technical screen disappeared on a simulated document visibility change lasting over 30 seconds. The source suite tests the exact boundary using its injected clock. The browser test is independent of physical-device backgrounding.
- Recreated 48 web captures and reviewed English light desktop and Italian dark mobile presentations. Image bytes matched, so only their provenance changed. On 9badc5b the [desktop runner](https://github.com/Xarber/school-manager/actions/runs/51907737512/job/160485666739) compiled Tauri 2.10.2, passed its isolated browser handoff and generated 24 images. Verified artifact `17896253565` against GitHub SHA-256 `9fad6a31bf9b20dfaa003a34d10c1ea1b2e452694309b31af89296f844e84e41`. Reviewed the Italian dark set and imported all 24. Linux WebKit evidence does not establish a macOS or Windows result.
- [9badc5b source CI](https://github.com/Xarber/school-manager/actions/runs/51907544750) passed all three jobs. Verified 207 client tests (88.88% changed lines and 83.43% changed branches), 67 server tests (86.53% and 76.86%), one isolated browser session, lint, configuration, dependency and manifest checks. Both npm audits reported zero vulnerabilities in that run.

[Chrome 124 on 9badc5b](https://github.com/Xarber/school-manager/actions/runs/51907752161) showed **Install app** but never surfaced the app in the launcher. The test did not distinguish a passive dialog heading, an interrupted package request in airplane mode or another cause. The new probe separates these cases with limited, allowlisted controls and package counts. Local verification passed 22 controller tests and eight preview tests. A simulator result is still required.

### Timetable and calendar file

The mobile Chrome booking test on the 58607d3 export now follows the seat moved by the teacher. On the chosen Tuesday or Thursday, the corresponding student downloaded a single private iCalendar event. Its start matched the reservation, the end matched the timetable one hour later and no name, student ID or priority label was in the file. After the teacher cleared the seats, reloading restored the ordinary Art period to the export menu and removed the exam action. The first run matched a hidden copy of the title in another tab. The check now completes the original register assertions before opening Calendar. The extended journey passed in 11.34 seconds. This test does not use a native calendar or write to a personal device.

### 26 December UTC · lost classroom receipts

Before the repair, two identical submissions produced two classes or two lessons. A browser regression on the 58607d3 export dropped only the first HTTP 200 response after creation. Retrying added a third class bookmark instead of retaining the two expected ones. Three service regressions and the new hook check initially failed. With the repair, the service tests covered missing bookmark, interrupted schedule and parent writes, concurrent submits, rejection after removal or permission loss, and preservation of existing bookings. Client and server changed-logic coverage passed locally with 208 and 70 tests respectively (88.91% lines and 83.45% branches on the client, 86.76% and 77.42% on the server). The exported client regression awaits the next web export.

### Registered return address · 26 December UTC

The original API-host callback failed at the issuer. The exact owner-confirmed Expo URL reached the authorization interaction through the official SDK. The first client and Android origin assertions rejected the correct URL before the change. The updated expectations now pass. Chromium exercised an isolated cross-site grant through Expo's 58.1.2 request handler, checked a protected profile and signed out. The issuer, session and profile in this browser test were synthetic.

The first immutable Hosting stage `smxreturn01` returned the app HTML (200) instead of a redirect, despite applying page headers. It was never promoted. With a server route manifest, `smxreturn02` returned 302 for both accepted and declined examples. The exact address, encoded query, original 169 asset digests (except the intended worker change), index and login deep link were checked against that staged deployment. The final packaging helper reproduced the dry-run export byte for byte. All 23 focused tests in `account-return`, `deploy` and `offlineShell` passed. A temporary Expo redirect does not apply the HTML-only headers. The worker must bypass the return URLs and the API must set its own headers. This evidence does not establish a production user login.

## 26 December 2026, 07:26 UTC · paired sign-in and migration

The working changes after 341e5b2 passed 218 client tests and 77 API tests on macOS, with lint and TypeScript checks clean. Changed-code coverage measured 88.92% lines and 83.62% branches for the app and 87.37% lines and 78.38% branches for the service. The coverage runner compares the repository’s configured baseline with the working changes. Chromium completed an isolated browser login through the Expo redirect handler. The API regression first reproduced a 403 on a pre-existing account save. It then verified a successful legacy edit, a classmate joining during authorization, rejection of a premature transfer, invitation protection and a later handoff preserving settings and original membership. Tests also cover concurrency, expiration and invalid local pairing attempts.

The local API smoke check used the registered issuer and real service storage. It reached the provider's interaction page, processed a cancellation and issued no user session. No real user granted consent. Neither the live API nor the production alias was changed for this check.

### Legacy attachments

The read-only inventory marked the release source for review because unclaimed accounts and unmigrated classes remain. The file guard passed against that source. No source account or file was changed. The new isolated regression stopped startup for a disk-only file and for a broken link. It then exercised teacher authorization, a disguised file, provider publication, a no-store download, revoked membership, digest and size mismatch, reuse on import and removal. The first combined run hit the expected email verification throttle because the fixture shared another test's address. A separate synthetic inbox corrected the harness without a rate-limit change. All 78 server tests and ESLint passed. Changed logic measured 87.34% line coverage and 78.03% branch coverage.

### Shared classroom continuity

A three-account API regression first reproduced the inability to start a shared transfer. The bridge now waits for other writers, rejects a roster change during sign-in and lets a student link without moving the teacher's private information. The original teacher edits the same lesson, with the old source retained. The test rejects a stale edit and access to a different class. It verifies invitation-only membership, role checks, a private grade's full lifecycle, assignment removal and denial after removing the teacher. An interrupted class copy resumed without rewriting its children. The safety checks refused to recreate a missing published class. A moved attachment used only service metadata and honored current membership.

To test the previous production web client after preparing the isolated callback stage, run `node --test scripts/ci/previous-client.test.js` in `app`. The unmodified production JavaScript ran in Chrome 159 against isolated Express, mail and Mongo services. A first run showed an empty teacher label because the original sample assigned the lesson to a student in a teacherless class. Added a real teacher record to the sample. The test checks email verification, profile, session reload and the original registry showing the teacher's name and the updated lesson from the provider. The lesson text includes a time in the same element. The assertion checks both. Production email and user identity were never used.

The final compatibility batch passed all 80 server tests. Changed logic measured 87.56% of lines and 78.31% of branches. ESLint passed in both packages.

### Registered return and paired web preview, 26 December 2026

[6f5ec4e source checks](https://github.com/Xarber/school-manager/actions/runs/51918062460) passed. The matching web export passed both older account migrations with a shared classroom, and recovery after a lost response when creating a class. A local HTTP 429 fixture verifies bounded retries, a server-specified delay and rejecting an excessive delay. Repeated inventory checks were rate limited before this change. The updated client suite passed 219 tests.

The [operator record](OPERATIONS.md#school-manager-sign-in-change-on-26-december-2026) identifies both live and rollback revisions. At 08:02 UTC the real API reported the exact expected SHA, successful readiness and successful direct cancellation. Following the alias move all 169 expected files verified again, including the callback exclusions in the worker. The original application entry and assets were preserved. The issuer accepted the registered URI. A fresh request returned through Expo, the API and back to the app. A declined request produced no session. The probe removed its own transaction.

At 08:04 UTC the Mac preview reached the actual X-Center ID sign-in page in a fresh Chrome profile. A controlled cancellation returned via the registered website and API to the correct browser tab, which showed a translated cancellation message. No test user was signed in to production. Consent, live profile display and user container writes still need a genuine sign-in. Render's immediate HTTP metric response contained no samples. Alert delivery and a live rollback were not tested.

A separate delayed health check reproduced a problem before the first login. The visible sign-in button showed a connection error without even attempting a request. Finishing the health check did not dismiss that error. This delay is independent of issuer acceptance.

The delayed-root Chrome test failed at the expected sign-in completion on 6f5ec4e. The corrected entry uses the already selected deployment. Every request still verifies HTTPS, origin and the school's configured pin before leaving the device. Proof for migration or reauthorization also requires the stored origin to match. Connection errors have a localized retry message. The Account Overview retry action now reruns the network check when offline. All 220 client tests passed, including failure redaction and proof isolation. TypeScript and ESLint passed. The browser case requires the next preview export.

### Basic profile and optional administrative totals

[ea9e967 passed source quality](https://github.com/Xarber/school-manager/actions/runs/51919774967). Comparing the provider contract with the isolated account test exposed an unnecessary totals request. The test originally granted every sample user access. On the prior implementation both the ordinary-account test and real SDK permission test failed. The new tests distinguish a complete profile from optional admin totals. They cover an absent permission, a non-Boolean capability, previously granted data, a narrowed refresh and a synthetic approved registration. The ordinary SDK test confirms no upstream totals request. No new scopes were requested.

Local results on macOS, Node 24, were 81 API tests and 221 app tests, TypeScript and both lint tasks passing. Changed logic measured 87.58% lines and 78.35% branches for the API, 88.93% and 83.64% for the client. The live API does not advertise an administrative grant. The updated client safely skips that call against both API versions.

### School walkthrough and QR fallback

[ab0e99b passed source quality](https://github.com/Xarber/school-manager/actions/runs/51920083921). The isolated school fixture enrolled two fictional members through the existing API, appointed a teacher, posted an event and uploaded a PDF. Four separate Chrome contexts opened the expected student feed, teacher events, office controls and unverified student form. The local launcher's origin checks and Italian mobile layout passed. A separate administration fixture retained its granted storage information.

A browser test feeds the generated QR image through a simulated camera. On 6f5ec4e the permission and email checks passed but the web fallback required two external requests to a CDN. Both failed under isolation. The original form still accepted manual entry. The correction pins the installed versions of barcode-detector and zxing-wasm without changing their resolved packages. Tests check the reader digest, no native or built-in reader download, same-origin loading, retry after failure and invalid asset rejection. The full browser case still requires a refreshed export. Physical camera scan, actual mail delivery and managed school admission have separate verification requirements.

A separate manual-entry Chrome run verified Hidden feed → sample institutional email → one-time code displayed under the badge → gallery event → school feed. It used the real verification endpoints on the isolated API. The launcher binds to 127.0.0.1 and rejected a direct GET to the office action. Local client results were 224 tests, 88.98% changed lines and 83.71% changed branches. TypeScript, lint and all 43 project Python checks passed.

### Notice privacy during account transfers

The original client still calls the same class and invitation routes. In `server/db/migration.test.js`, the new summary assertion first failed because the teacher's list loaded a student reply. After the change a database spy observed zero response reads for summaries, and the student query included the signed-in member ID. The test also checks roster projections, invitation access, scheduled seat masking, invalid replies, a write conflict, duplicate answers and revoked membership. The managed test ignores a supplied expansion option.

On macOS, 82 server tests passed against isolated records with 88.8% changed lines and 78.84% changed branches in the local coverage comparison. Server lint and the isolated browser test with the previous public JavaScript passed. These checks cover source changes since the live API deployment. They do not prove a new deployment or a real user's migration.

### Class records on demand

The nested provider test in `app/tests/agenda-hooks.test.cjs` reproduced eight unnecessary class and personal API reads on a synthetic profile. It now observes zero from those providers. It exercises shared subscriptions, account changes, schedule-only and board-only reads, focus loss and a class change with the previous screen still mounted. The directory on the real Profile screen has its own class list. A separate browser regression covers that distinction in the next production export. The local 226-test client run passed with 89.2% changed lines and 83.9% changed branches. TypeScript and Expo lint passed on macOS.

### Standard school periods

The server test for empty templates initially found the field missing. The revised code passed 83 isolated API tests including permission, overlap, outdated revision, independent clearing and same-revision publication. The 228 client tests passed, including legacy seconds, separate weekday hours, atomic assignments, removed subjects, offline edit serialization and draft selection. Local changed-line and changed-branch coverage measured 88.88% and 78.94% on the server and 89.38% and 84.08% in the app. TypeScript and Expo lint passed without warnings after removing one unused type import. Browser interaction and physical picker evidence are separate.

### Exam day selection

Client tests on macOS group instants across local midnight in Europe/Rome, keep multiple times, select a current seat, skip past times for a new reservation and mask classmates even when input includes a raw member ID. They cover full and unlimited capacity. The 229-test run measured 89.46% changed-line and 84.21% changed-branch coverage. Lint and type checks passed. Browser checks for choosing across days, same-day moves, named teacher seats and the existing regular assignment date picker are queued for the next export.

### 2026-12-26 · Search actions and first visit

On the Mac, the new first-visit React check loaded the active class, announcement, subject and ordinary homework from empty caches. The restricted exam stayed out of Search and no seats, priority list or response list were fetched. A regression initially failed when the title included another subject and clock. The parser now separates the title before detecting those tokens. Five action checks cover both languages, fixed destinations, review permissions, date parsing, title length and draft removal. All 235 client tests passed with 89.79% changed lines and 84.76% changed branches. TypeScript and Expo lint passed. The new browser cases for creation, reload, private worksheets and offline drafts need the next export.

### 2026-12-26 · Class display names

Type check, lint, five register checks and 24 React provider and record checks passed on macOS. Projection from an older profile containing contact data, role and priority kept only the identifier, name, surname and username. The directory excluded the current user from classmates while still resolving the author's own name. Missing references returned no profile. The class conversation and teacher profiles have an exported browser regression awaiting a fresh export.

### 2026-12-26 · Apple continuity preparation

The live association URL returned 200 with an HTML fallback. The Mac had a development identity but no verified School Manager entitlement or association. The development and deployed defaults remain off. Sixteen local Handoff, callback and packaging tests passed. A synthetic team ID resolved both associated domains and the correct head origin in Expo config, without selecting a signer. The React fixture verified the opt-in and suppression for an app lock, custom server, individual record, query, hash, draft and callback. These are configuration and component checks. No authorized Handoff site deployment, signed Apple transfer or Spotlight verification occurred.

### 2026-12-26 · Saved appearances

The new server regression caught the missing default before implementation. Afterward the tests covered two account containers, older settings writes, explicit removal, stale revisions, duplicate names and attempts to use protected schemes. Client checks rejected invalid names and ignored extra fields when reading a saved theme. TypeScript, lint and all 241 app and 84 API tests passed locally. The changed-logic reports measured 89.91% lines and 84.87% branches in the app, 88.91% lines and 78.94% branches in the service. Cross-device browser verification uses the exported app in a later step.

### Class materials on both sides of migration

A focused regression first returned HTTP 400 for both the original and the X-Center class lists. On macOS with Node, a disposable MongoDB and an isolated service container, both list cases and an interrupted import passed after the repair. The fixtures cover mixed class/subject references, a private reply, invalid addresses, revoked membership, a retried submission, a stale edit and reversible removal through both endpoints. Server lint and 85 server tests passed. Changed logic measured 89.09% lines and 79.35% branches. The browser case in `browser-classroom.test.js` still needs the refreshed export.

### Home Screen installation checks

The [Android attempt on 1a25bdd](https://github.com/Xarber/school-manager/actions/runs/51908996354) found the School icon after the two installation confirmations but UI Automator failed to report the installed window. The [Safari checks on 9badc5b](https://github.com/Xarber/school-manager/actions/runs/51907749206) failed at dismissal on the phone and opening the share actions on the tablet. Neither run established an offline restart.

On the empty Play AVD, `scripts/android_pwa.py` still uses Chrome's installation controls and a real launcher tap. A temporary adb connection lets `app/scripts/ci/installed-android.js` verify a visible standalone window at the loopback origin. It cannot navigate or open another tab. The second launch follows airplane mode, force-stop, server shutdown and removal of the web tunnel. Check for the guest agenda and Registry without another tour. On iPad the updated test follows [Apple's View More step](https://support.apple.com/en-ie/guide/ipad/ipad8f1f7a29/27/ipados/27). Both Apple tests check for a real icon and a separate foreground web app. Only the failure screen of an isolated device may be retained for one day.

Local checks passed for 23 Python device cases, 20 client preview and installation cases, Swift parsing, lint, manifest validation and workflow YAML parsing. These cover the test controls. Actual installed behavior is pending the next hosted run.

### Legacy roster check before linking

A disposable source reproduced the failure when a roster named a missing pupil. Both data-source checks now accept all existing accounts under read-only inspection. The original source was not modified. The new synthetic test confirms the inactive ID remains on the original roster and the private reconciliation marker only. It also checks a teacher reference, a possible owner, a booked seat, a restored profile during consent and the valid pupil’s original lesson.

Running the full suite exposed one shared test quota. Independent Express applications were counting deliveries against each other. The counter now follows the app instance, with the same production limits. The fourth delivery is still refused. Server lint, 86 API tests (89.30% changed lines and 79.48% changed branches) and the original published web client against a controlled shared transfer passed. The operational report still flags missing identities for review.

### Migration and server startup • 26 December 2026

[ff4d652](https://github.com/Xarber/school-manager/actions/runs/51930337245) passed all three source jobs. All 86 local API tests passed. The fixture reproduced the missing-profile block before the repair. Checks retained the missing identifier for recovery, denied access without a profile and refused transfers when related schoolwork, teacher roles or ownership made isolation unsafe. A read-only check accepted each legacy account on the configured service. This does not certify every historical class.

On macOS, the earlier Web client and both mail and passkey migration fixtures linked to the expected profile and reopened an existing lesson. Two tests initially waited for storage totals that require an administrative grant. They now verify the ordinary migrated name, username and email and exclude administrative totals. The separate positive grant test remains. The previous website retained its old session and class access in the compatibility check.

Render served the exact new revision. Liveness, database readiness, registration, redirect, an intentional cancellation and its return through the registered Expo site passed. An isolated Chrome sign-in from the Mac preview reached the genuine issuer, showed cancellation and left no session. No consent was simulated on the live service.

On `6f5ec4e`, making only the health endpoint return 503 caused Chrome to time out looking for **Send email code**. The app now uses the verified deployment for login requests even while the health check is unavailable. The [Render free plan](https://render.com/docs/free#spinning-down-on-idle) can take around a minute to resume. Sign-in and pickup allow up to two minutes without replaying mail or one-use grants. This does not extend proof lifetimes or the 25-second wait for ordinary API calls. The focused set passed 23 tests covering callback routing, passkeys, request deadlines, server selection and translated errors. App lint and type checking passed. Repeat the delayed health test against the next app export.

### Active library search • 26 December 2026

A link shared through Resources had no matching material in local storage. The new server lookup and summary tests passed on ff4d652. Four client tests in `tests/library-search.test.cjs` exercise pagination, deduplication, removing link targets, scoped matches, exact item filters, stale responses, deleted records, retries and switching accounts. All 247 app tests passed on macOS, with 90.13% changed-line and 85.25% changed-branch coverage against the established baseline. Type checking and lint passed. The follow-up Chrome test goes from a teacher's newly edited link to a student's search result, checks the request fields, then removes and restores the link.

### Native page drawing and offline response

The [Android guest run on 9badc5b](https://github.com/Xarber/school-manager/actions/runs/51907741989/job/160485681436) passed offline setup, time selection, storing a lesson, cold recovery, deleting work and restoring it. The API 35 emulator used SwiftShader. The cold starts reached the first display at 2,337 and 1,910 ms. The following measurements come from separate intervals with counters reset between samples.

| Stop | Sampled PSS, MiB | Frames | Median, ms | 95th percentile, ms | Input to sync queue median, ms | Sync wait median, ms | Swap to completion median, ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 166.52 | 51 | 116.87 | 433.48 | 0.80 | 25.58 | 37.73 |
| Saved lesson | 146.15 | 119 | 102.46 | 224.86 | 0.77 | 23.99 | 36.96 |
| Reopened lesson | 139.68 | 43 | 85.71 | 428.43 | 0.53 | 23.48 | 27.77 |

All three intervals missed the 16.7 ms frame target. These measurements do not identify a single component responsible for the delay. The Android [overdraw guidance](https://developer.android.com/topic/performance/rendering/overdraw) informed the review. The tab inset wrapper was filling the screen between a root background and a page background. Removing this fill keeps the root, stack backgrounds, top inset, navigation colors and all five destinations. The navigation theme now remains stable between palette changes. The regression test detected the redundant fill before the edit. All 12 appearance tests, lint and type checking passed after the edit. Only a new device run can measure its effect.

### 26 December 2026 · Calendar and web preview

All 47 Chrome journeys passed on d74d225 with isolated accounts. They cover the two legacy proofs, QR decoding with a synthetic camera, class and school feeds, teacher approval, subject links, the priority exam roster, weekly planner, search and offline recovery. The hosted [source run](https://github.com/Xarber/school-manager/actions/runs/51934371232) at c5df389 passed 251 app tests and 86 API tests. Changed lines/branches were 90.24% / 85.31% and 89.30% / 79.45% respectively.

The additional keyboard regression passed on c5df389. Manual checks at 320 px confirmed Italian month headings, readable 200% text, a full selection ring and a scrollable week. Simulated horizontal touches moved the week with enlarged text and the month at ordinary size. The grid's two manual axe findings were the decorative arrows. The buttons use localized previous/next labels. This limited review does not certify screen reader behavior.

The browser capture now checks that navigation does not overlap the sample. The original 931 px booking card was cut off inside a 722 px scroll area. The new capture retains the original device width and gives the sample enough height. All 48 web images were captured from c5df389 and the previously clipped Italian booking card now shows all seats. The desktop preview failed its asset check in run 51934638428. Its isolated entry now calls the same badge reader as school admission. The checksum remains mandatory.

### SM-31 • Authorization return • 26 December 2026

On the Mac, a restricted test form submitted through a synthetic issuer resume step to the live `smxreturn02` callback left Chrome on the issuer. Chrome reported a blocked form action. A direct visit with the same inert query reached the API. The isolated browser-session test failed on the old redirect with `net::ERR_ABORTED`. This reproduces the stalled navigation. The original user session was not replayed.

With the new document, Chrome completed the same form flow for both cancellation and approval. The test recorded no referrer, no exchange after cancellation and one exchange after approval. The profile, photo, friends, session binding and sign-out checks passed. The first sign-in and both legacy flows passed against the a1464f1 web export, using local accounts, an isolated mail sink and a virtual authenticator. Each migration opened Account Overview and the existing lesson in the original class. No live grant or physical security key was used.

UADS-SEC-043, UADS-QA-042 and UADS-OPS-024 cover this repair. The app passed 252 tests, type checking and lint. The API passed 86 tests and lint. The project coverage instrument excludes delivery scripts. The new page is exercised by the Expo adapter, script behavior tests, failed promotion cases and isolated Chrome. The pre-change live and rollback inventories each matched all 169 expected client files. Public activation and real account confirmation are separate checks.

At 10:56 UTC the [tested revision](https://github.com/Xarber/school-manager/actions/runs/51937452931) `40b6331` supplied the return page on `smxreturn03`. All three source jobs passed. The staged and live page bodies and headers matched the reviewed document. Chrome reached the fixed API with a synthetic code query from the restricted form on both origins. The API rejected the invalid test state with HTTP 400 as expected.

A fresh browser started sign-in at the development address and reached the real X-Center ID sign-in page. An isolated form then returned a cancellation for that test request through the staged page at mobile width and through the live page at desktop width. Both reached the live API once without a referring URL, returned to the development site, showed cancellation and left no session. The probe removed its own temporary records. The API health check verified revision `ff4d652`, readiness and registration. These checks do not assert owner consent, a production account transfer or native device behavior.

All 169 files on the live alias matched the preserved inventory after promotion. A subsequent owner attempt reached School Manager and displayed cancellation. No account link was confirmed. A separate SDK check at the token endpoint returned HTTP 401 `invalid_client` before any grant could be processed. The server had stored both exchange errors and explicit denials as cancelled, so the precise error on the user's earlier request is unavailable. Track the distinction and registration separately under SM-33.

### SM-33 • Distinguishing provider errors and cancellation

An SDK fixture with the wrong nonce returned `CANCELLED` before the correction. A browser-handled provider error also produced a cancellation record. The updated tests use the locked SDK, a synthetic Basic challenge, a rejected nonce, incomplete profile, denial and malformed response. They check the proof requirement, redaction, single-use callback, no issued session on failure, and the message shown after an Android browser dismissal. These checks cover UADS-SEC-101 and the handoff in UADS-SEC-103. Real identity approval remains separate from the fixtures.

The owner supplied a correction to the same confidential registration. The issuer accepted the corrected app credential. The same inert exchange that previously produced an invalid-client error now rejected only the non-redeemable test grant. No key was generated or revoked, no device code was displayed to anyone and no user authorization was collected by this probe.

The [three source jobs for f948ad0](https://github.com/Xarber/school-manager/actions/runs/51939011333) passed. Local checks on macOS passed all 253 app tests and 87 API tests, type checking and lint. Changed-line and changed-branch coverage was 90.26% and 85.34% for app logic and 89.32% and 79.69% for server logic. These are the project's instrumented ranges, not a measure of end-to-end coverage. Four focused Chrome scenarios on this export passed. They exercised sign-in during a pending connection check, an invalid app credential after consent, legacy email linking with an unchanged lesson URL, and passkey linking with unchanged membership. The issuer and school records in these scenarios were isolated fixtures. A manual contrast review remains on the legacy screen.

The live API reported the exact revision and passed readiness, registration, return address and cancellation checks. The staged web package contained no matches for the protected server values checked during export. Both the development preview and the first check on the public alias showed guest Home, Add subject, Calendar and legacy verification at 390 and 1366 px. The initial alias check still served the old client. A test grant reached the new API and returned HTTP 400, but the old client could not show the new message. The hosting receipt alone was insufficient to establish the running web version.

After the development alias was reassigned to the same verified stage, nine files and both return routes matched. A Chrome session on the hosted revision reached X-Center ID. The restricted form returned a non-redeemable code to the registered address and the browser made one API callback without a referring URL. The live service classified the grant as an exchange failure, and the page displayed the new failure text. With a separate request at 390 px, denial produced the cancellation message. Each probe removed only its own login transaction.

### SM-34 and SM-35 • Hosted request volume and interrupted import

A later phone-width worker check timed out after 45 seconds. The owner reported Expo's free-tier throttle. A single status check showed the migration page back online. The export requested all 179 offline files separately on a fresh install. Repeated clean-browser checks added to the load. Stop bulk hosted checks and measure cold visits locally.

After owner consent, the API reached the private import. The live provider returned an `XCenterError` and releasing the migration lease also failed. The original log did not include an HTTP status, so the exact provider cause is unknown. A read-only check confirmed an unfinished principal with the corresponding ownership claim. The following busy message is consistent with the outstanding lease. Preserve the staged records and the original source.

The follow-up synthetic migration stopped after writing a lesson and before publishing the root, then simulated a failed release of the lease. A new sign-in while the lock was held returned `MIGRATION_PENDING`. Only the test fixture's lease was expired. A different identity with the same email was rejected. The original subject completed the import, preserving the lesson revision, class and one principal with no additional mail. A lost cleanup receipt also left an unrelated writer intact. The SDK and record transport checks exercised concurrent reads, both retry header formats, sustained limits, cancellation, lost writes and exclusion of token endpoints. The 14 client sign-in tests and server lint passed.

The [API revision c153b2d](https://github.com/Xarber/school-manager/actions/runs/51941244130) passed 93 local server checks, lint and the isolated registration and cancellation probe. Its instrumented server logic measured 89.53% changed-line and 80.04% changed-branch coverage. The local MongoDB configuration pointed to a different source from the live owner claim. It cannot certify the live roster. No manual changes were made to a transfer lease or original account.

For UADS-PLAT-032 and UADS-QA-042, the cold-install fixture checks byte-for-byte reconstruction across multiple groups, MIME types, exclusion of private addresses and assigned artwork, and no retry burst on corrupt data. Browser evidence requires an actual service worker on the exported app, offline route navigation and an interrupted update with an older draft still open.

The [b31af4d quality run](https://github.com/Xarber/school-manager/actions/runs/51941873010) passed all three jobs. Locally, lint, type checking and 256 client tests passed with 90.26% changed-line and 85.38% changed-branch coverage. The web export contained 179 public files. It needed 18 asset requests including four small-file groups. In the 390 px Chrome fixture the worker made 19 requests in total and stored all 179 paths. The 24-request ceiling includes that overhead. Both isolated legacy flows, delayed connection, provider denial versus rejection, and the mobile startup budget passed. Two later launches failed with ENOSPC. After clearing regenerable development caches both passed independently, including offline creation and an interrupted update with an open draft.

The live API check against `c153b2d` passed at 11:36 UTC, including the registered callback and a disposable cancellation. Read-only inspection then showed the earlier transfer lease had expired. A pending owner still needs a fresh grant from that same X-Center ID. The probe cannot certify personal imports or profile values.

At 23:10 UTC read-only verification showed the transfer had completed. The ownership index pointed back to the same original account, the private directory contained the required name and handle fields, all published legacy classes retained their member and the service had issued a session. No lease was active. This does not establish that the account holder saw their profile or photo.

The first staging address returned HTML for three static assets during upload. It was never selected. The repeat export, `smtestb31af4dr2`, passed the seven browser checks plus both legacy sign-in tests. After upload, its HTML, worker, four offline downloads, entry script, manifest and callback matched. The previous development target matched the live alias before the switch. On the new alias, Chrome at 390 × 844 loaded the login screen, activated its worker, saved 179 files and reloaded offline. It made 35 requests to the site, 19 from the worker including all four grouped downloads. None returned 429. This is a single-client test, not a capacity guarantee. Stable stayed on `smxreturn03`.

### SM-36 • Delayed authorization return

On December 26 the isolated Chrome test held the session response after consent on the b31af4d web export. The sign-in page stayed interactive and the progress assertion timed out. On the revised source, all 20 session storage and sign-in tests passed, including a one-use transfer, blocked tab storage, a foreign deployment, cancelled consent, rate limiting, a 503 and a dropped response. TypeScript, focused ESLint and both browser scripts' syntax checks passed. The two delayed return paths, retry and real user profile still need browser verification with the new export. No production authorization was replayed.

### SM-28 • Live migration confirmation

December 26, 23:21 UTC. The owner confirmed success after the transfer. With permission, a second integrated browser tab reopened the development site without a new code. Profile displayed the full name and username. **Settings → Manage account & data** showed the authenticated image, name, username, email and sync controls. **Registry → Lessons and exams** opened an existing lesson. Read-only inspection used the served b31af4d client and c153b2d API. No personal fields or screenshots were retained. This verifies a browser session and leaves native-device sign-in and security-key evidence open. The follow-up progress feedback in 85d3e00 passed [source quality](https://github.com/Xarber/school-manager/actions/runs/52024043187).

### SM-32 • Subject removal

The previous b31af4d export timed out looking for the named trash control in the offline subject list. Existing deletion required opening the editor. The new list action uses the same revision and dependencies as the editor. Six service tests and 24 local class and record lifecycle tests passed, with explicit student rejection for deletion and restoration. TypeScript and focused lint passed. New browser cases exercise the registry shortcut, reload, cancellation, recovery and read-only access.

### SM-20 • Mobile installation recovery

The [Android test](https://github.com/Xarber/school-manager/actions/runs/51934654021) opened the installed window with the server and network off. Its verified failure image shows the landing page after the browser was stopped immediately on reaching Home. [Chromium can defer local storage writes](https://chromium.googlesource.com/chromium/src.git/+/HEAD/components/services/storage/dom_storage/local_storage_impl.cc). Loss of that write is a hypothesis. Removing only the visit flags in an isolated profile reproduced the repeated landing page on b31af4d. Ten visit and release checks cover waiting for completion, two-tab ordering, blocked storage and preservation of later acknowledgments. The browser test and the installed emulator must still reopen after an interrupted write.

Both [iOS failure images](https://github.com/Xarber/school-manager/actions/runs/51934651171) show the installed **School** icon alongside the test runner. The old prefix match allowed either icon. Safari UI tests now use the manifest titles, require a unique match and still require an independent foreground web app with a working agenda after the server stops. Swift parsing passed. A simulator run is needed to verify the result.

### SM-17 • Recovery during isolated device tests

- [Guest Android](https://github.com/Xarber/school-manager/actions/runs/51934643598) failed at the first Restore after finding the removed lesson. The old search only scrolled towards the bottom. Short, overlapping gestures now search in both directions. Success still requires the action, its named confirmation, an empty recovery list, the unaffected assignment and the reopened lesson.
- [iPhone capture](https://github.com/Xarber/school-manager/actions/runs/51934632297) timed out without a single frame, while the subsequent iPad run completed. The simulator controller now checks for an active capture, then permits one fresh launch only if no output appeared. Partial files, stale files, invalid archives and failed icon checks still fail the test.
- [Linux desktop](https://github.com/Xarber/school-manager/actions/runs/51935498793) stopped after one of 24 images. Its preview can now refresh once after 45 seconds with no progress. The driver requires one complete collection from the new document, then verifies each image, the packaged reader and the browser handoff. No explicit renderer errors are retried.
- The underlying cause of each stalled run is unconfirmed. All 25 Python and 11 JavaScript device controller checks passed locally. Rerun the affected targets on hosted machines.

### Testing candidate • 26 December 2026, 23:41 UTC

The full source checks through [0f86ef5](https://github.com/Xarber/school-manager/actions/runs/52025395129) passed. Client lint, types and 263 tests passed, including 90.35% of changed lines and 85.47% of changed branches in measured logic. Server lint and 93 tests passed, including 89.53% of changed lines and 80.04% of changed branches. No skipped tests in those two suites. The coverage scope is defined in `scripts/coverage.cjs`. The two localized draft notes sets and revision references resolve to 23 changes. The structural validator, eight UADS tests, 25 preview controller tests, nine package validation tests and five source tests passed locally after the metadata repair. These checks cover source and packaging rules. Separate runtime evidence is required for the exported web app and installed packages.

The public 1.0.5 Android download completed on a longer timeout. SHA-256 `ea10503c0084b8ddfc710adde297bab4fb0c5250ce3cf465b7f35623b1b115e6` matched GitHub. The package is a historical test artifact. The device IPA and its [metadata repair](RELEASES.md#sm-37--existing-ios-listing-26-december-2026) were checked separately. Neither download establishes physical installation.

### Export 681cf15 • 26 December 2026

All three [source jobs](https://github.com/Xarber/school-manager/actions/runs/52026515800) passed. The exported development site had no matches for protected server configuration values. All 53 browser checks passed on macOS, Chrome 159, with synthetic accounts and no skipped checks. The mobile first-entry sample on loopback measured 640 ms LCP, 16 ms INP, zero CLS and 1,142,706 bytes of gzipped initial JavaScript. These are lab samples. Installing 179 offline files used 19 worker requests. The [Linux Chrome installation job](https://github.com/Xarber/school-manager/actions/runs/52026720181/job/160863325043) confirmed standalone mode and offline navigation.

- SM-32 and SM-36 covered delayed and throttled returns, distinguishing issuer errors from cancellation, migration from both mail and a browser authenticator, role restrictions, cancellation, direct subject deletion and recovery after an offline restart.
- The classroom checks covered priority work, draw conflicts, same-day changes, swaps, timetable suggestions, messaging, sign-out, consent and revocation, conflict review, PDF export, restored links and a scanned office badge using a synthetic QR image.
- All 48 browser captures were regenerated from the isolated app at 1365 × 878 and 390 × 844. Their image hashes were unchanged. Reviewed the Italian booking calendar and English agenda. Supplemental accessibility review found icon glyphs and obscured backgrounds requiring manual review. A passing automated scan is insufficient for full accessibility conformance.
- The [Android PWA job](https://github.com/Xarber/school-manager/actions/runs/52026720181/job/160863325019) stopped before landing at a second Chrome responsiveness dialog on the fresh Play image. The test controller now allows one Chrome restart before installation for this case only. Ordinary failures and repeated stalls still fail. All 27 controller checks passed. The install and offline restart still require another run.

### Safari installation on 681cf15

The [non-delivering device run](https://github.com/Xarber/school-manager/actions/runs/52026720181) reached the landing page on iPhone 17. Safari exposed More and Page Menu simultaneously and the old combined query did not locate Share. On iPad (A16) the install, first launch and guest entry passed. The second launch stopped at an icon count of two. The failure capture shows the same app in the Home Screen grid and the recent section of the Dock.

The simulator controller now checks a visible Share action, then explicitly tries More before Page Menu. It requires a single exact manifest title outside the bottom Dock area and the separate web app process in the foreground. An installed app must open its guest agenda after the local preview server stops. Swift syntax and all eleven local controller checks passed. Both actual simulator attempts must be repeated.

### Desktop frame capture

[Linux WebKit at 681cf15](https://github.com/Xarber/school-manager/actions/runs/52026720181/job/160863324797) stalled after one image on both the initial render and the isolated retry. The precise stalled call could not be established. The disposable package now holds each real preview in place while the controller takes a [WebDriver element screenshot](https://www.w3.org/TR/webdriver2/#take-element-screenshot). The released application has no driver hooks. An isolated preview without a language provider reads the current capture locale.

The driver checks the bounds against the viewport, the PNG against the measured dimensions, nonblank pixels, CRC and the requested name before acknowledging the frame. It still verifies the stylesheet, font, full set of 24 distinct images, QR reader and isolated system browser handoff. The controller discards every partial capture on its one allowed restart. All 12 controller checks, targeted lint and type checking passed locally. A new Tauri run is required.

### Mobile messages and device checks, 27 December 2026

At 43c908c, the app passed lint, type checking and 269 tests on macOS, including paging, grouping, tombstones, text truncation, search, separate draft keys, stale receipts and preview cleanup. Instrumented changed business logic covered 90.49% of lines and 85.62% of branches. UI code needs the exported browser checks. The local project controllers passed 49 Python checks with no release operation.

The [guest phone check](https://github.com/Xarber/school-manager/actions/runs/52026720181/job/160863325147) on 681cf15 passed creation, time picker, restart, deletion and recovery for offline classwork. A software-rendered API 35 emulator recorded 2,463 ms to first display and 2,102 ms to reopen. PSS ranged between 140.87 and 146.97 MiB. Median frame completion times of 153.01, 103.13 and 102.21 ms missed the 16.7 ms target. Median synchronization waits alone took 23.92–24.63 ms. This result cannot identify a particular component to optimize. Reproduce on a GPU-backed device and profile those intervals before changing rendering behavior.

The [Android phone and tablet checks](https://github.com/Xarber/school-manager/actions/runs/52026720181/job/160863325176) passed on the same earlier revision. Their images predate SM-38 and cannot be used to validate the revised chat.

### Conversation layout at b3ac2c9

[Source checks](https://github.com/Xarber/school-manager/actions/runs/52030292386) and the isolated class membership and invalid link test passed. Chrome showed five messages across multiple provider pages and kept the unsent draft when returning to the list. Review at 390 × 844 and 1290 × 875 found that the browser's focus ring drew across the rounded control. Axe also rejected the title-only name on the two inbox rows. The input now outlines its whole container, row names follow visible text, and message actions remain accessible even when only the last message of a group shows its time. Repeat both chat flows on the corrected export.

[Apple previews at 681cf15](https://github.com/Xarber/school-manager/actions/runs/52026720181/job/160863325063) passed on iPhone and iPad simulators. Their 48 images also predate the chat changes.

At [5410bca](https://github.com/Xarber/school-manager/actions/runs/52030586068), the class and direct exchange checks passed. The mobile test initially matched the pending text inside the composer. After waiting for the actual send response it passed the reply, isolation, short window, split view and denied membership scenarios, including axe. Review showed Chromium still drew its automatic outline at zero width and scrolled a long draft into the top edge of the pill. Select the outer ring explicitly, keep the inset outside the scroll area and use [content sizing](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/field-sizing) where available. Repeat with twelve lines, a shorter edit and the two-account check.

The [681f389 source checks](https://github.com/Xarber/school-manager/actions/runs/52030919741) and all three focused conversation tests passed. A separate three-person class exercise on phone and desktop opened seven pages, sent a new message from the scrolled history and checked the preview. The full suite then exposed a lost return path. The replacement header sent people to the inbox from a school feed. Reproduced separately in the school admission flow. Check the original school documents section after returning and the expanded student list after returning from a class.

### Conversation and desktop verification at f6acb90

[Source checks](https://github.com/Xarber/school-manager/actions/runs/52031331748) passed. On 27 December 2026 Chrome 159 on macOS ran all 54 exported browser tests with isolated profiles and no skipped tests. The class roster stayed expanded and the school documents section was still selected after leaving their conversations. Two accounts sent and removed messages. The mobile journey reached a reply beyond the first page, checked access loss, focused and resized a long draft in a 320 × 480 window, and switched rooms and back without mixing drafts. The dark, reduced-motion and wide layouts passed the targeted accessibility checks. A separate Italian session checked a long username, an unavailable contact, multiline input and the Send action at 667 × 320. Enter inserted a newline. No messages went to live users. Browser checks do not exercise a native keyboard.

Refreshed 48 browser captures in English and Italian, light and dark. Reviewed the phone and desktop chat. The [Linux job](https://github.com/Xarber/school-manager/actions/runs/52031546485/job/160879006622) compiled Tauri 2.10.2. The WebView prepared the local QR reader, refused a foreign provider and opened the test address in Chrome. All 24 WebKit captures passed, including the transitions that used to stall. Checked artifact `17944302554` against GitHub's SHA-256 `7150f1b5e56450c2f88ade9678258d10cdb9f0e78686e855ca75c0ec3216f5dc` before importing. Reviewed its Italian class conversation and English calendar. See [the capture manifest](../app/assets/images/screenshots.json) for each viewport, date, revision and digest. Apple and Android captures require separate review.

### Rapid guest edit on iOS

The [guest run at 681cf15](https://github.com/Xarber/school-manager/actions/runs/52026720181/job/160863325073) passed on iPad (A16). On iPhone 17 the subject, lesson and homework, deletion, cold restart and restoration checks passed. The immediate assertion after typing a suffix reported only its leading space. There is no evidence yet whether the last characters were lost or simply late reaching the accessibility tree. The check now waits up to ten seconds for the exact expected value after a single burst, saves the lesson in isolated storage and requires the complete title after terminating and reopening. No characters are filled in on failure.

### Keyboard coverage for Messages

A visual viewport shortened from 844 to 470 CSS pixels in the f6acb90 export left the bottom of Send at 778. Simulated offsets of 114 and 296 also hid it. The [mobile browser regression](../app/scripts/ci/browser-app.test.js) models these [visual viewport](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport) changes separately from the layout size and checks the back arrow, send action, draft, magnification and return to normal size. The native panel measures the top of the room and subtracts the lower inset already reserved when calculating the [keyboard offset](https://reactnative.dev/docs/0.88/keyboardavoidingview).

The isolated [keyboard exercise](../app/scripts/ci/chat-probe.tsx) starts after the last Italian capture. The simulator and emulator controllers must open the keyboard, type four digits and tap the actual composer action before testing the launcher and Android pickers. The Apple controller also checks the position against the keyboard frame. This client has no account provider or network action and discards the synthetic draft. Run the existing ios and android previews. Keep their results separate from browser simulation, full application routing and physical-device input.

The [8e59a3c source checks](https://github.com/Xarber/school-manager/actions/runs/52032951118) passed. In Chrome, Send ended eight pixels above the simulated keyboard in all three positions and returned to its original location after dismissal. The two-account browser chat check passed as well. The [f6acb90 Android run](https://github.com/Xarber/school-manager/actions/runs/52031539104) passed its picker and capture checks. Reviewed the Italian phone and English tablet conversations after verifying artifact `17944563717`. It predates the keyboard exercise.

### School timeline, 27 December 2026

At af3ce33 the seventh sample increased the expected feature, language and appearance combinations from 24 to 28 per device. The archive test still expected 24. It now independently enumerates every expected filename. All 18 capture and controller tests and all 272 client tests passed after correction. Measured changed logic coverage was 90.54% of lines and 85.69% of branches. Type checking, client lint and the 49 controller and contract checks passed. The browser test uses an admitted member, a school moderator and a revocation in isolated storage. Verify this flow in the export and inspect the new images before using them on the hosted site.

The [60868e4 checks](https://github.com/Xarber/school-manager/actions/runs/52033885435) passed. The first browser assertion matched text still in the editor. After waiting for the actual send response and an empty input, both the school admission and timeline journeys passed on that export. The student saw the latest post above the original. The teacher removed the student's post, the student saw the removal on refresh, and disabling membership cleared their draft and posts. Chrome exercised expanding a long post, keyboard submission, a 320 × 480 editor, Italian labels and confirmation, a 620 × 265 landscape window and desktop with and without the inbox. The targeted axe checks reported no violations. Label and contrast items also received visual review.

Captured all 56 web images, seven screens on two browser sizes in English and Italian with both appearances. Confirmed all 28 links from the [visual guide](FEATURES.md#visual-guide) resolve on disk. Reviewed the English phone and Italian desktop school timelines. Native and desktop captures are separate.

### Test preview cleanup

The first grouped browser run on 60868e4 passed 35 cases, then the app test process stayed open with a partially served MaterialCommunityIcons font and a paired loopback connection. Stopped the stalled test process. The remaining suites ran separately within the same invocation, so this run cannot count as a full pass. The regression with an unfinished stream reproduced the hang. The local proxy now cancels the upstream request when the browser leaves, and the isolated preview closes file streams and [outstanding connections](https://nodejs.org/docs/latest-v24.x/api/http.html#servercloseallconnections) when stopping. These changes apply to the development lab only.

The regression passed in 15 ms. The school timeline, cold sign-in, 17 offline and sample checks and lint also passed. On the d9777f5 export Chrome loaded all seven gallery images at their expected intrinsic dimensions on desktop and phone, in both languages and both appearances. A clean service worker cached 187 files from 19 requests. The [source checks](https://github.com/Xarber/school-manager/actions/runs/52034317220) passed. This is separate from verifying the live alias.

### Hosted inbox and school feed

On 27 December 2026 at 01:02 UTC the [development site](https://schoolmanager--development.expo.app/?landing=1) served d9777f5. Verified the staged login page, entry bundle, manifest, worker and four offline groups against the generated bytes. Rechecked the login page and worker after switching the development alias. A clean Chrome 159 profile at 390 × 844 loaded the login control with 33 same-origin requests, 19 by the worker, 187 files cached and zero responses with status 429. Disconnected the browser, reloaded sign-in and opened all seven gallery entries. Each sample image decoded at the expected mobile dimensions.

A returning account initially received the old inbox from its installed worker. Closing the inspection tab and reopening Messages activated the update and retained the session. Verified class rows, local filtering, the empty result and restoration after clearing the filter. No private conversation opened and no import, message, post or school change was submitted. The isolated browser accounts cover those mutations. The [source checks](https://github.com/Xarber/school-manager/actions/runs/52034755415) and [earlier Apple preview](https://github.com/Xarber/school-manager/actions/runs/52031531849) passed. The earlier preview predates the school timeline.

### Narrow composer measurement

The first grouped run with 498a138 passed 56 of 57 scenarios. The remaining assertion measured the previous height before React Native Web had received the browser resize. In 20 transitions from 390 × 844 to 320 × 480, the first measurement was 134 pixels in 14 cases and 112 in six. Every settled measurement was 112. The test now waits up to 1.5 seconds for the height constraint to update and still checks actual growth, the 120 pixel limit, scrolling, focus, collapse to 46, draft separation and membership revocation. No application behavior changed. The focused conversation, panned keyboard and school tests passed.

### Browser and standalone package checks, 27 December 2026

All 57 browser scenarios passed without skips on d9777f5 with the [4880607 test revision](https://github.com/Xarber/school-manager/actions/runs/52035686797). Chrome 159 on macOS, loopback HTTPS and isolated identities. The lab reported LCP 492 ms, INP 16 ms, CLS 0 and 1,154,803 bytes of compressed entry scripts. Checked the inbox, composer, schedule, DSA seats, removal and restoration, in-memory role changes, migration, offline reopening and a school camera fixture. The accessibility audit also asked for manual review of the feed timestamp. Its generic web container did not expose the full date in the accessibility tree.

The [previous package matrix](https://github.com/Xarber/school-manager/actions/runs/51935948420) produced three test packages on f8c3412. Checked their outer digests and inner checksums locally. The arm64 simulator zip contained a 16.4+ app with the expected ID, build 123, revision and embedded bundle. Local apkanalyzer lacked the Android Build Tools. The installed bundletool library verified the APK signature and manifest. Bundletool, jarsigner and keytool also validated the AAB and its signer. Both Android archives included all four ABIs. OTA was disabled on all three. The AAB certificate matched the installed Expo template. Java warned about SHA-1 in that public debug certificate. Never ship this test identity. Removed the verified temporary copies, recovering about 764 MiB.

The testing-only package inspector also checks the compiled app against each job's checkout. The release validator retains its own signing, channel and receipt requirements. Eleven archive tests passed with Python 3.12. Confirm all four testing jobs on the new workflow after the screenshot gate.

### School post accessibility

The accessible text of each d9777f5 post contained only the relative time. Chrome reported four generic elements with a poorly supported label in a four-post sample. The new assertion for an article around the initial post failed with zero matches on the previous export. It also checks the time value, the full date in the accessibility tree and the count after removal. Icon-only controls still require manual checks for their names and colors.

On [487f5e3](https://github.com/Xarber/school-manager/actions/runs/52036659864), Chrome exposed each post as an article with a machine-readable time and full local date in the reading order. Four synthetic posts had four complete timestamps and none of the previous ARIA label warnings. Confirmed one remaining article after removal, blocked access after suspension, Italian replies at 320 × 480 and posting controls above the edge at 620 × 265. Inspected Back, Refresh and per-author action names. Manual color and icon review is limited to the inspected screens.

The source workflow passed all 272 client and 93 API tests. Changed logic coverage against b92291c measured 90.54% of lines and 85.69% of branches on the client, 89.53% and 80% on the server. All 56 new browser captures were byte-identical to their predecessors. Updated their revision and timestamps. Compared the staged login page, worker, four offline files, manifest and entry script with the 487f5e3 export.

### Reply focus at double zoom

The web deployment smtest487f5e3 matched the staged page and worker. The live cold visit used 33 same-origin requests, 19 worker requests and zero throttled responses. All seven sample screens decoded offline. The isolated browser lab also rendered every gallery screen in English and Italian, light and dark, on both browser sizes.

A 320 × 480 timeline with a 300-character word stayed within the viewport. The post menu measured 46 × 46, and Reply measured 80 × 44. Sampled contrast minima were 5.86 for the avatars and muted text, 14.60 for body text, 5.40 for links and 4.68 for filled actions against their backgrounds. The check used all six built-in palettes, five accents and four additional boundary colors.

With the visual viewport zoomed to 200%, four of ten immediate replies lost focus after inserting the handle. An input event trace showed a scroll to zero and a blur on the new post field before Tab landed on Back. React Native Web 0.21.4 calls the drag dismiss handler on every scroll, including one requested by the app. A regression using an older post failed at the focused editor assertion on 487f5e3. The web adapter now leaves keyboard dismissal to the browser. The iOS and Android adapter retains drag dismissal.

At f6c551c, both targeted browser checks passed and ten consecutive replies kept focus at double zoom. The regression types into the editor without clicking it again, checks the original mention and moves keyboard focus to Post with Tab. All 56 browser screenshots matched their previous bytes. The staged HTML, worker, offline packs, manifest and entry script matched the local export. [Source checks](https://github.com/Xarber/school-manager/actions/runs/52037378300) passed.

### Development browser and source checks, 27 December 2026

Chrome 159 on macOS ran **58 of 58** isolated browser tests against the f6c551c web export in 352 seconds. The run covered the returning class, role revocation, actual QR image decoding, school admission, the school post menu, @mention focus, two-account chat, large text, narrow screen, split view, loss of a network connection and recovery after restarting the browser. The QR used fictional office and student identities. The local onboarding sample measured LCP 464 ms, INP 24 ms, CLS 0 and 1,155,457 compressed initial JavaScript bytes. These lab samples do not predict production performance.

[Source workflow 52037825342](https://github.com/Xarber/school-manager/actions/runs/52037825342) passed at f15630f, the same source with updated browser capture dates, revisions and report. This includes lint, type and dependency checks, cross-site session regression, 272 client tests, 93 API tests and the configured audit threshold. The two downloaded coverage archives matched GitHub’s SHA-256 values and the exact source revision.

| Changed logic from b92291c | Archive | Lines | Branches |
| --- | --- | ---: | ---: |
| Client | 17946548967 | 90.54% | 85.72% |
| Server | 17947068072 | 89.53% | 80.00% |

School post helpers covered 17 of 17 lines and 26 of 26 branches. Conversation data covered 56 of 56 lines and 62 of 65 branches. The chat route covered 63 of 65 lines and 28 of 32 branches. Component behavior is checked separately in the browser and device jobs.

At 01:31 UTC, the [hosted login page](https://schoolmanager--development.expo.app/welcome/account/login) and worker matched smtestf6c551c. A new Chrome profile at 390 × 844 reached the X-Center ID button using 33 same-origin requests. Nineteen came from the worker including four offline packs. No 429 response was observed. The cache held 187 files. After disconnecting, the browser reloaded sign-in and displayed all seven gallery images with the expected dimensions. In a separate [Linux Chrome job](https://github.com/Xarber/school-manager/actions/runs/52038069073/job/160900123963), the installed app launched in standalone mode twice and navigated offline.

### School post recovery

The 320 × 480 browser check uses an isolated school and a draft of 2,000 book emoji, the 4,000 UTF-16 unit limit. Reply leaves the draft unchanged and shows the warning when a mention will not fit. After shortening it, the browser adds a handle and sends the question. The test interrupts the successful response after the server writes the post. It confirms the draft is still editable and retries. The reader sees exactly one copy with the original identifier. The sender sees one article and an empty editor. The existing class creation test now uses the same interruption helper. Both paths, reply focus and moderation passed on the f6c551c export.

### Desktop and installed web apps at f15630f

[Linux desktop](https://github.com/Xarber/school-manager/actions/runs/52038069073/job/160900123658) compiled the Tauri client and passed both navigation checks. WebKit prepared the offline QR reader, rejected a foreign provider and opened the permitted test URL in Chrome. Archive 17947271606 matched its GitHub SHA-256, `3387e43c28e4a323c6d3e351e56f7fb02f0cec4675ac97b87e19bfac0bafeb04`. The 28 desktop images passed import. The six existing examples matched their earlier bytes. Four new images show the school feed. Reviewed the seven screens in each of the four language and theme combinations on Linux and both Chrome viewport sizes. All 84 decoded at their recorded dimensions and matched their manifest digests.

[Android Chrome](https://github.com/Xarber/school-manager/actions/runs/52038069073/job/160900123902) on the API 35 phone emulator reached the system installation prompt, added School Manager to the launcher, opened the standalone window online, then reopened the installed guest interface offline. The earlier Chrome startup failure did not recur. [Desktop Chrome](https://github.com/Xarber/school-manager/actions/runs/52038069073/job/160900123963) passed its separate offline installation test. These checks cover isolated profiles and no physical devices.

The complete browser rerun at 57cf309 passed 59 of 59 with none skipped, including post recovery and class creation, on the unchanged f6c551c export. [Source quality](https://github.com/Xarber/school-manager/actions/runs/52038805856) and the [desktop capture import](https://github.com/Xarber/school-manager/actions/runs/52039029002) both passed.

### Android guest performance at f15630f

[API 35 guest job](https://github.com/Xarber/school-manager/actions/runs/52038069073/job/160900123827) passed offline creation, the time picker, removal, reopening and recovery. The Pixel 7 emulator used SwiftShader. Activity Manager reported 2,475 and 1,816 ms to first display. PSS samples for Home, Saved lesson and Reopened lesson were 170.38, 144.73 and 143.49 MiB. Median frames measured 101.94, 85.09 and 70.95 ms for 46, 118 and 54 frames respectively. This still fails the 16.7 ms target. Median swap-to-completion intervals alone were 30.10, 31.39 and 26.62 ms. Hardware graphics, navigation latency, memory peaks and power still need a representative physical target.

### Native keyboard overlap

In [the first Android keyboard exercise](https://github.com/Xarber/school-manager/actions/runs/52038069073/job/160900123915), both API 35 devices captured all 28 images and raised the keyboard, accepted 2048 and exposed Send. Neither reached the next screen after the tap. The earlier test had no measurement of the button's position. No crash was reported. This run cannot validate the picker steps after the chat test.

The Android room relied on an automatic resize. The [Android inset guidance](https://developer.android.com/develop/ui/views/layout/sw-keyboard) and the installed React Native 0.88.2 keyboard implementation show why an edge-to-edge window needs an overlap check. The shared [native padding behavior](https://reactnative.dev/docs/0.88/keyboardavoidingview) now accounts for the room's origin and the bottom inset. The isolated test exposes the keyboard edge in pixels. The controller reads the active app's enabled button and the entered draft in one accessibility snapshot and checks the button's bottom before tapping it. It still requires the resulting screen.

The Metro resolver selected the native implementation for iOS and Android and the existing web implementation for both web targets. The dependency check still rejects changes to shared controls and to the web adapter. The client passed type checking, lint and all 13 preview tests. The 29 controller checks include blocked taps and the isolated diagnostics path. Failed isolated preview screenshots expire after one day and never become tour assets. Physical keyboard coverage remains open.

### Safari toolbar and standalone window

[Safari on iOS](https://github.com/Xarber/school-manager/actions/runs/52038069073/job/160900124099) stopped on the iPhone 17 with the first-use tip over the compact menu. iPad (A16) opened the icon and the standalone app. XCTest could not find the visible Open web app control through the web view. The isolated screens in artifact 17947229804 matched its GitHub digest. The installed landing page was visible. This does not establish offline reopening.

The controller dismisses the tip from a noninteractive page margin, targets the visible toolbar item and checks installed buttons at window level. If a standalone window has no entry control after 30 seconds it can reopen the same installation once. Both launches still require the installed icon, the foreground web app and real guest content after Safari's local server is stopped. Swift syntax parsing passed with the local command line tools. Compilation and execution belong to the remote simulator jobs.

### Accessible name of the iOS chat field

In the [iOS 26.5 job](https://github.com/Xarber/school-manager/actions/runs/52038069073/job/160900123958), the iPhone 17 and iPad (A16) each wrote all 28 images. Neither test could find the empty text view by the exact Italian label. The first run did not record the actual spoken label. In the installed React Native 0.88.2, `Libraries/Text/TextInput/Multiline/RCTUITextView.mm` appends the placeholder to the specified name while the input is empty. The chat field supplied the same string for both.

The empty iOS composer now relies on that placeholder, then supplies the same explicit name after the first character. The simulator finds the dedicated input by identifier, checks its localized name before and after typing, checks the entire button against the keyboard and requires the next view after a tap. This submits the four digits to a local callback in the test client only. Type checking, lint, Swift syntax parsing and 13 preview tests passed. A simulator run and a separate VoiceOver check remain necessary.

### Browser captures on GitHub Actions

The manual `pwa` check can now generate the two browser archives from one export and run the complete browser suite on that export. The archive step requires all 28 captures per size with the matching version, source, full revision, unique content and a readable PNG. A desktop WebKit capture cannot stand in for a browser window. The host checks, exact path lists, workflow parsing, output restrictions, all 14 preview checks, lint, the manifest validator and 53 Python tests passed locally. The strict comparison correctly identified all 156 existing images as predating the shared chat field change in ea7782e. Forty additional variants are needed.

### Native guest recovery and reply checks

The [guest iOS job at f15630f](https://github.com/Xarber/school-manager/actions/runs/52038069073/job/160900123905) passed on both iPhone 17 (279.323 seconds) and iPad A16 (300.766 seconds) simulators. The ordinary guest route created a subject, lesson and homework, restored the removed lesson after a cold launch, typed a rapid edit once, saved, relaunched and verified the edited title. The earlier iPhone failure did not recur. [The Android emulator run](https://github.com/Xarber/school-manager/actions/runs/52038069073/job/160900123827) also passed the offline recovery exercise.

The new reply exercise runs after capturing images and using the direct message editor. It taps the first sample post's Italian Reply action, requires the keyboard and editable mention, types four digits, checks that the enabled Post control sits entirely above the keyboard and taps it. An in-memory callback must receive the full addressed text and show the next view. It uses no real recipient or service. Type checking, lint, Swift syntax parsing, 32 client tests, 54 Python tests and the UADS structure check passed. Simulator and emulator execution remains pending.

### Browser handoff and camera checks on Linux

The [d3e73be browser run](https://github.com/Xarber/school-manager/actions/runs/52042862331/job/160915452938) passed the desktop PWA install, both browser capture sets and 57 of 59 Chromium cases. The legacy USB authenticator test received its one-time response but timed out waiting for the subsequent sign-out prompt. The QR case reported no local decoder request. Its final assertion could mask the original scan error. Neither result identifies a definitive application failure.

Wait for the browser to present the native handoff result before signing out. Bring the student window back to the foreground after generating the office QR, then require a successful scan and the local origin of every decoder request. The two updated tests passed in isolated Chrome on macOS against f6c551c. They still require the one-use exchange, old account linkage, original lesson, actual image decoding and school admission. Linux confirmation is pending.

### Landscape school posts

On the f6c551c export in Chrome a multiline chat stayed inside the visible area. The school Post button ended at 165 px on a 736 × 360 phone view with a simulated visual viewport of 152 or 125 px. The new 125 px regression timed out on the earlier version. The revised feed reads its actual height and keeps the audience label, text area, count and action in a single row when the keyboard leaves too little room for the second line of controls. It keeps the same input mounted. The test checks the three controls, focus and a long draft across keyboard opening and closing. Static checks and 32 focused tests passed. Verify the new export and renew the shared captures.

### Android keyboard and picker rerun

The [Android retest](https://github.com/Xarber/school-manager/actions/runs/52041052245/job/160909627187) at 732bdea passed on both API 35 emulators. The Pixel 7 showed the bottom of Send at 1,478 px and the keyboard at 1,499 px. The tablet measured 668 px and 684 px. Both sent the local draft while the keyboard was open, then passed picker cancellation, retry, confirmation, rotation, foreground return and the launcher checks. Physical-device checks remain separate. The first Safari retry never obtained a hosted Mac. GitHub reported runner capacity in job 160909622226, and [the new attempt](https://github.com/Xarber/school-manager/actions/runs/52042836302) obtained a hosted Mac.

The [Linux desktop job at d3e73be](https://github.com/Xarber/school-manager/actions/runs/52042873383/job/160915490796) passed both Rust tests, started the QR decoder, rejected an untrusted login destination and handed the test origin to Chrome. Archive 17949670054 matched its GitHub SHA-256. All 28 image hashes matched f15630f. The subsequent landscape layout fix requires new captures.

### Test website packaging

Changed only the manual testing workflow. The checked web export includes the newly collected browser images and carries the run and attempt number. Standalone activation remains a separate step. The workflow parsed, 43 client checks and 54 Python checks passed, as did lint, type checking and the structural validator. Retaining a web artifact or importing screenshots requires the corresponding hosted result.

### School replies on Android and source verification

[The API 35 run](https://github.com/Xarber/school-manager/actions/runs/52043361601/job/160917084050) on d3e73be passed both device classes. The controller entered text in the production controls in an isolated screen. Reply inserted the expected handle, kept it while typing and reached the local publication callback. No post left the test. The phone measured the lower edge of Send at 1,478 px and Post at 787 px, with the keyboard at 1,499 px. The tablet measured 668 px and 542 px with the keyboard at 684 px. Both passed the picker and launcher checks again. Verified the outer digest of 17950430402, then all 56 image checksums and dimensions. Inspected English and Italian phone and tablet examples. These images predate d654a99 and were kept out of the tour.

[Source workflow 52044412250](https://github.com/Xarber/school-manager/actions/runs/52044412250) at c864aed passed all three jobs. Verified both coverage archives against GitHub's digests and the source revision. Compared with b92291c, the client measured 90.54% changed lines and 85.69% changed branches (274 tests, archive 17949509374). The API measured 89.53% and 80% (93 tests, archive 17950165217). The jobs also passed the configured npm audits, type and lint checks, and 54 Python tests. The manifest check validates evidence structure only.

For the account guide in 134673d, checked the sign-in and migration controls, then followed the connection watcher in `_layout.tsx` to `sync.ts`, the editable record list in `outbox.ts` and the online-only guard in `datamanager.ts`. On macOS, the 31 tests in `sync.test.cjs`, `record-hooks.test.cjs` and `storageTabs.test.cjs` passed. They exercised reconnects, changes in flight, competing tabs, stale owners and restricted work.

### Offline readiness on the Home Screen

[The iOS installation job](https://github.com/Xarber/school-manager/actions/runs/52042836302/job/160915367507) on d3e73be passed Safari installation and online guest entry on both the iPhone 17 and iPad A16 simulators. iPad then reopened Home with the preview server stopped. iPhone failed the same check. The verified screenshot in 17950750192 showed a connection error in Web.app. The controller had terminated the app as soon as the first agenda appeared. That test did not establish whether the installation had finished. An interrupted save is one possible explanation.

The new worker test failed against the earlier code. The revised client checks the active worker before displaying readiness. The tests cover missing files including a deferred route, stale replacements, access denied, worker replacement, late replies, timeout, disposal, and no new download during inspection. Type checking, lint and all 39 focused client tests passed. The browser test that holds the first pack failed as expected on f6c551c. Test it against the revised build alongside cold activation, simulated eviction, Chrome installation and a fresh Safari installation. The controller must see the actual ready indication inside the Home Screen window and still launch the same icon with the preview server stopped.

### Browser interaction after a handoff

The [c864aed Linux run](https://github.com/Xarber/school-manager/actions/runs/52044944392/job/160922212569) passed the landscape regression and 57 other browser tests. The legacy account test still timed out waiting for the confirmation text after clicking Log out. The school admission test timed out waiting for the manual field to contain the decoded QR value. Waiting for the passkey response screen and bringing the scanner tab forward were insufficient.

The isolated browser now checks the renamed key on return, waits for focus and font layout, and records whether the control received one trusted click. The synthetic video source requests fresh frames. The original logout, account-linking and actual QR decoding assertions remain. On failure, scanner diagnostics are restricted to stream state and generic error flags. Neither test logs the code, credentials or email. Both cases passed in Chrome on macOS with and without the latest test changes, using the existing f6c551c export with CPU throttled to one third, GPU disabled and no enumerated cameras. A Linux result is still required.

### School admission after denial and interruption

The [cc48d22 Linux run](https://github.com/Xarber/school-manager/actions/runs/52047047279/job/160929026772) passed 59 of 61 browser journeys. The school case received one camera request, displayed the generic error and never started video. On macOS Chrome, making the test detector property explicitly read-only reproduced that sequence. Omitting `writable` when defining a new property did this on browsers without a built-in detector. Removing the property instead allowed the real local decoder to read the office’s synthetic 400 × 400 image and the isolated student to join.

A second regression on the earlier export denied camera access and then interrupted only the reader download. The app again blamed the camera. The expanded browser case requires distinct advice, usable manual entry and a successful rescan through the original decoder. It never submits a challenge to a live school. On macOS, 27 focused client tests, TypeScript and focused lint passed for the revised source. The interrupted browser path needs the updated export.

### Legacy sign-out after a passkey return

On cc48d22 the Linux browser returned from the external protocol to a session that could still see the renamed key. A direct navigation to Log out followed by a pointer click did not deliver the click to the control. The underlying timing was not established. The passkey test now signs out via the current device in Settings and still requires one genuine click, the full confirmation, reauthentication and a linked class. A separate direct-link test opens and cancels the confirmation with the keyboard, then signs out by pointer. Both paths passed in Chrome on macOS with a simulated USB authenticator. Linux confirmation and a physical security key are separate checks.

### Installed offline launch and mobile replies, 27 December 2026

At cc48d22, [Safari](https://github.com/Xarber/school-manager/actions/runs/52047065167/job/160929084304) added School Manager to the Home Screen, confirmed that the installed window had the offline files and reopened it after stopping the server. Both the iPhone 17 and iPad A16 simulators passed. The [Pixel 7 emulator](https://github.com/Xarber/school-manager/actions/runs/52047076172/job/160929119403) also passed the launcher and offline checks on API 35. The [Linux Chrome installation case](https://github.com/Xarber/school-manager/actions/runs/52047047279/job/160929026772) passed standalone launch, guest entry and offline navigation. The browser suite passed interrupted setup and recovery, with the two independent failures recorded above. These checks cover installation on these simulators, emulator and desktop browser. Physical devices remain unverified.

[Apple native previews](https://github.com/Xarber/school-manager/actions/runs/52042993483/job/160915896476) at d3e73be passed the message composer accessibility and keyboard checks, an editable school reply followed by local submission, and alternate-icon readback on both iOS simulator sizes. All 56 image hashes in archive 17950827724 were checked against their manifests. Reviewed Italian and English chat and feed images. Like the preceding Android set, they predate later shared changes and will be recaptured.

[Source workflow 52046816348](https://github.com/Xarber/school-manager/actions/runs/52046816348) passed all three jobs at cc48d22. The client passed 277 tests with 90.68% changed lines and 85.75% changed branches. The API passed 93 tests with 89.53% changed lines and 80% changed branches. Verified coverage archive digests and revisions for 17949943898 and 17950228060. No findings were reported by those dependency audits.

### Isolated browser return, 27 December 2026

[Source checks for 79ce9dd](https://github.com/Xarber/school-manager/actions/runs/52049035052) passed. Client and server reports 17951890831 and 17951511815 matched their digests and revision. The client passed 277 tests with 90.68% changed lines and 85.73% changed branches. The API passed 93 tests with 89.53% changed lines and 80% changed branches. Both dependency audits reported zero findings.

[Linux browser checks](https://github.com/Xarber/school-manager/actions/runs/52049332703/job/160936382262) passed the desktop PWA install and 61 of 62 journeys. The office case passed denial, reader interruption, recovery, local QR decoding and admission. Direct logout worked. In the passkey case the first click after the app link failed again, on the signed-in device row this time. The sign-out action never appeared. No website from this run was staged.

The isolated test now separates the temporary browser surface used for a native passkey from the account used to review the registered key. It checks the exact navigation Chromium requested, redeems the code from that navigation, rejects replay and closes the temporary surface. The account must still accept an actual click after reloading. A fresh unrelated tab must require legacy account proof even with the same cookie jar. A separate direct logout test still uses the keyboard and pointer.

The three targeted journeys passed against the earlier f6c551c website export in isolated macOS Chrome. All 15 focused account, return and passkey tests and targeted lint also passed. No provider, app login or API logic changed for this test. Virtual USB verification does not exercise a physical security key or confirm OS-level routing on an installed phone.

### Exam seat visibility in previews, 27 December 2026

At 4ef6c54, [Android](https://github.com/Xarber/school-manager/actions/runs/52051033101) and [desktop](https://github.com/Xarber/school-manager/actions/runs/52051042259) completed their interaction checks. Android covered date and file pickers, rotation, launcher changes and sending local text with the keyboard up on both screen sizes. The desktop job passed two Rust checks and exercised the local QR decoder and browser handoff. Review of the captures found that the first seat panel on Android and in [earlier Apple captures](https://github.com/Xarber/school-manager/actions/runs/52042993483) was often empty or faint. The first render of `ExamCalendar` started a 140 ms fade. Capture could occur a few frames later while the calendar was already opaque.

The initial day now renders at full opacity. A later selection still uses the reduced-motion-aware transition. A regression in `tests/device-previews.test.cjs` reproduced the missing check before the fix. In the new verification, simulated partial fades and missing detail areas failed even though the calendar was still visible. The same check rejected 7 of 8 Android and 8 of 8 earlier Apple booking frames and accepted all 12 Linux desktop and browser examples. No rejected captures were imported. All 21 targeted preview and sample tests, type checking and app lint passed locally. The fresh captures must pass image review before use.

### Development website at 4ef6c54, 27 December 2026

[Source checks](https://github.com/Xarber/school-manager/actions/runs/52050697830) passed for 4ef6c5427f4808f7fc8ed0507a0199060b77415a. The reports for 277 client and 93 server tests measured 90.68% lines and 85.75% branches on the client and 89.53% lines and 80% branches on the server. These percentages cover changed business logic. Both dependency audits reported zero findings. The [Linux job](https://github.com/Xarber/school-manager/actions/runs/52051017264) passed all 62 Chromium journeys including passkey return from another browser window, the synthetic school badge scan with recovery, editable replies and messaging. No production message, enrollment or device credential was needed.

The immutable stage and the development alias served the checked entry files, manifest, worker and account return. Clean Chrome loaded sign-in in 33 same-origin requests including 19 worker requests. Four packs populated 187 public cache entries without an HTTP 429 or server error. The seven offline previews matched the PNG hashes at 390 × 844 and 1280 × 790. Legacy linking, the offline skip action, guest entry and reopening Home passed.

In an existing authenticated browser session the migrated name, surname, username and loaded profile photo agreed in Profile and Account Overview. The sync section opened and Messages restored the class list. Schools displayed the no-school state. No invitations, posts or messages were sent. This does not establish real school delivery, new third-party consent or physical-device performance.

### Standalone package launch checks

The [1a2f84c source run](https://github.com/Xarber/school-manager/actions/runs/52053603375) passed. Coverage receipts 17952489435 and 17953351766 matched their revision and hashes. The subsequent package checks cover **UADS-CI-009**, **UADS-QA-022**, **UADS-UI-037** and **UADS-UI-105**. Test package validation, archive upload and runtime opening are separate outcomes. The [testing workflow](RELEASES.md#standalone-test-builds) launches only the two runnable formats. It does not sign in, import accounts, grant permissions or send school records. The test runner checks the first, second and final tour images by their accessible names and returns to Home after terminating the app.

Locally, 32 Python device tests included a rejected IPA and AAB, incorrect revision, modified package, mismatched build, missing airplane mode, untrusted target and repeated tour. The 21 client preview and sample tests, app types, lint, remaining 24 Python checks and release notes passed. All three related workflows parsed. The hostless project selected exactly its expected Swift files in both modes. Swift 6 type checking against the arm64 iOS Simulator SDK on the external drive passed. These checks do not prove that the packaged apps launch. That requires the manual jobs after the images are refreshed.

### Voice commands for chats and school posts

While reviewing [label in name](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html) on the a28e451 client, a separate check in the browser lab reproduced two prompt mismatches. **Search chats** exposed **Find a friend, class or school**. **What’s happening?** exposed **New post**. The mismatch affected the mobile and desktop cases. The message field already matched. The test read only the rendered label, placeholder and colours of isolated fixtures in Chrome. It used the archived client and the matching registered return route in a temporary environment, with the hosting catch-all removed because the test lab handles its own index fallback.

The fields now use their visible text as the accessible name. The longer instructions remain as hints. Multiline inputs share the existing iOS handling for an empty placeholder. The audience indicator is still visible while writing a post. The targeted checks passed 46 client tests including English and Italian prompt handling with platform adapters, plus app lint and type checking. Browser interactions and the simulator use separate checks. Screen reader and voice control on physical devices remain unverified.

### iPhone keyboard diagnostics, 27 December 2026

On [the earlier iPhone job](https://github.com/Xarber/school-manager/actions/runs/52051006704/job/160946966101), iOS wrote all 28 images. The Italian message field was present and named correctly. The test did not see the app's keyboard notification within 20 seconds of tapping the field. The next iPad test passed the keyboard checks and alternate icon readback. The failed run uploaded no diagnostic image. The log does not establish whether iOS opened a keyboard. A prior iPhone test had passed with the same composer code.

The simulator check now requires an active window, an uncovered field, the system keyboard and the app notification independently. The test still taps the field once. It also checks the school prompt before and after extending a reply. The simulator controller now requests an explicit temporary PNG path, as in the working Safari check. It ignores command status text, limits the number of bytes and preserves the original error if no usable image exists. Only the isolated preview can retain that screen, for one day. The guest and retained package tests do not save diagnostic screenshots. The 33 device harness tests and the Swift 6 type check passed. The new device run is still required.

### Source checks and testing scope, 27 December 2026

[GitHub source checks](https://github.com/Xarber/school-manager/actions/runs/52054250938) on `a28e451e65f1fff16554299a8f73cc953479e57a` verified the repository checks, type checking, lint, dependency compatibility, isolated sessions and both dependency audits. Both audits reported zero findings. Checked the recorded revision and GitHub archive hash of each changed-code report against the download. The thresholds are 80% of changed lines and 70% of changed branches for the business logic selected by `scripts/coverage.cjs`. Components use separate interaction checks.

| Package | Tests passed | Lines | Branches | Report |
| --- | ---: | ---: | ---: | ---: |
| App | 278 | 90.68% | 85.75% | 17953018671 |
| Server | 93 | 89.53% | 80% | 17953976853 |

The integrity check initially reported an invalid reference at `refs/.DS_Store`. The file was verified as Finder metadata and moved intact to a local backup outside the references directory. All 20 names and object IDs matched before and after the move. Full Git integrity then passed. One checkout remains on the requested overhaul branch, matching `testing`. The GitHub repository had no open pull requests or remote temporary branch. Worktree and remote dry runs found nothing to prune. Both existing worktree Finder changes stayed outside the commits. Signing hardware was unavailable. Commits are unsigned.

A clean Chrome session on the development alias at 4ef6c54 repeated the offline gallery and visit checks. While disconnected, the guest created a subject, used **Registry → Subjects → Delete subject**, confirmed it, reloaded and restored it from **Deleted items**. A second reload showed it again. Adding a lesson and homework, reopening their agenda, opening the lesson and using the desktop sidebar after resizing all passed. The temporary browser was closed without reconnecting the guest.

[The Linux browser job](https://github.com/Xarber/school-manager/actions/runs/52054476531) passed the desktop install check and all 62 Chromium journeys. Guest onboarding measured 732 ms LCP, 48 ms INP, 0.0024 CLS and 1,172,733 gzip bytes of startup JavaScript. These are isolated samples. In [Linux desktop](https://github.com/Xarber/school-manager/actions/runs/52054485670) both Rust tests, the external handoff and 28 WebKit captures passed. Archive 17953024169 contained the same 28 image hashes as the tracked desktop set.

The [staged website](OPERATIONS.md#development-website-on-27-december-2026) and its development alias at a28e451 matched the checked entry files, manifest, JavaScript, worker and account route. Chrome at 390 × 844 and 1280 × 790 opened all seven gallery features with matching PNG hashes from 17953873493 after disconnecting. A fresh sign-in page needed 33 origin requests including 19 worker requests. Four packs populated 187 public cache entries. No HTTP 429 or server error. The same guest recovery, classwork and sidebar sequence passed on both hosts. These are development and deployment checks, separate from a real institutional login.

### Preview and source checks, 27 December 2026

The [Android preview](https://github.com/Xarber/school-manager/actions/runs/52054467323) at a28e451 passed on both API 35 emulators. All eight booking images now show the selected time and reserved seat on first display. The phone's Send and Post buttons ended at y=1,478 and y=787 px, above the keyboard at y=1,499. On the tablet the corresponding edges were 668 and 542 px with the keyboard at 684. Date, time and file picker cancellation, retry, confirmation and return from background were also checked. Physical devices remain separate.

[Source quality](https://github.com/Xarber/school-manager/actions/runs/52056628501) passed at `f0b6d4cb7aa4722654e58e5a5fe00a3eb085834a`. Verified both coverage archive digests. The changed production logic reports show 90.68% lines and 85.75% branches in the app, 89.53% lines and 80% branches on the server. These reports do not measure screen-reader or physical-device performance. The [Linux desktop job](https://github.com/Xarber/school-manager/actions/runs/52057014823) passed both Rust tests, QR preparation and external sign-in routing. The 28 checked desktop images match the earlier rendered pixels.

Chrome 159.0.8154.113 in a fresh macOS profile exposed the language model interface in a secure context. Its availability result was `unavailable`. Only the availability query ran. Local inference needs a compatible installed model. The isolated API cancellation probe against c153b2d passed service health, registration, redirection and rejection of a cancelled pickup. It removed its own temporary request. The earlier account confirmation remains the evidence for successful consent.

### Chat, school feed and web staging at f0b6d4c

The [web preview](https://github.com/Xarber/school-manager/actions/runs/52056993156) passed the desktop Chrome installation and offline relaunch, then all 62 hosted browser journeys without skips. The isolated initial page sample gave LCP 632 ms, INP 48 ms, CLS 0.00238 and 1,172,931 compressed startup script bytes. These are measurements from a test runner. Real-user network and hardware conditions vary.

In Chrome 159 on macOS, the visible prompts matched the accessible names in the inbox, class chat and school feed. Of 71 solid-background text samples across 390 × 844 light and 1366 × 830 dark views, the lowest measured contrast was 5.86:1. One translucent selection per dark screen needed another check. For each, the Profile label had foreground RGB (172, 198, 229) on a dominant rendered background of (29, 36, 47), giving 8.89:1. These samples exclude text rendered inside images, other states and assistive hardware.

Two new checks cover keyboard operation of the post menu, focus, editable mentions and newlines under both motion preferences, plus wrapping long lesson links in isolated and grouped messages and school posts. The wrapping check measures the text itself at 320 × 568. On the earlier a28e451 preview with a 258-character link the three bodies wrapped over 10 lines. In the same a28e451 check, Reply preserved a 3,999-character draft and displayed the capacity warning. No test sent a message outside the isolated lab.

The first upload check saw a temporary Chrome profile link, and another noticed a Finder record after extraction. Both attempts stopped before transfer. A separate copy of the archive on the external volume passed SHA-256, path, count and content checks. Preserved Finder metadata outside the two public roots and made those roots read-only before upload. The staging URL served the expected app shell, login, manifest, worker and account return. A clean browser loaded 187 cached entries with 19 worker requests across four packed downloads, 33 site requests overall and no HTTP 429 or server failure. All seven mobile and desktop gallery images matched the archive offline. Subject deletion, reopening, restoration, homework, lesson and sidebar checks passed.

The same export passed all **64 browser tests** in Chrome 159 on macOS, with zero skipped, in 382.75 seconds. This includes the two additional keyboard and line-wrapping regressions in [browser-app.test.js](../app/scripts/ci/browser-app.test.js). The test harness served a disposable copy over loopback and handled the default document route itself. It kept the registered account return intact. The hosted checks above verify the actual static routing separately.

### Apple capture colours, 27 December 2026

The [a28e451 Apple job](https://github.com/Xarber/school-manager/actions/runs/52054497475) wrote 28 captures per simulator, then stopped at the initial booking image validation on both. The keyboard exercise never started. It retained no validated archive. The [pending f0b6d4c Apple job](https://github.com/Xarber/school-manager/actions/runs/52057025394) used the same validator and was cancelled before it ran.

The original validator required the blue channel to exceed red by at least 140 in light mode. An earlier Apple archive (17950827724) stores the blue selection as RGB (43, 90, 176) in Display P3. That difference is 133. The equivalent sRGB selection is (19, 91, 182), a difference of 163. A targeted regression reproduced the false rejection with the measured Apple colour. The [updated check](../app/scripts/ci/screenshots.js) matches the two palettes, allowing up to three levels per channel and requiring 32 opaque or near-opaque pixels inside the seat area. It rejects a seat simulated at 90% on white and an unrelated pure blue. All 16 device preview tests passed, including the missing and faint panel checks.

The new validator still rejects the eight previously faded Apple booking images. It accepts all 20 new booking pictures from the two Android emulators, desktop and two web layouts. The lost Apple frames from a28e451 cannot be assessed directly. Fresh Apple captures and the keyboard and launcher checks are still required.

### Development preview verification at f0b6d4c

At 04:54 UTC the public development URL matched the source, delivery identifier, worker, account return and entry script. After the alias changed, Chrome again measured 33 requests to the site, 19 worker requests, 187 cached entries and four packed downloads. It observed no 429 or server error. The development alias passed the same offline and recovery checks as staging. A separate disposable check passed the c153b2d health and readiness endpoints, the issuer registration, the registered return page comparison and cancellation without issuing an account or session. It cleaned its own request.

The [Android job](https://github.com/Xarber/school-manager/actions/runs/52057004163) at f0b6d4c repeated the two keyboard actions, mention, picker and launcher checks on both device sizes. The measured button and keyboard edges matched a28e451. Checked the current source identity, outer digests, dimensions, image digests and visual sheets of archives 17955452472 (Android), 17954868218 (Linux desktop) and 17955072464 (web). Imported 28 captures per target across five targets. Apple images are independent of these results.

The local TypeScript, screenshot and browser checks use the 1.1.0 development configuration. [Source quality at 215614f](https://github.com/Xarber/school-manager/actions/runs/52058900080) passed all three jobs. Its two new browser cases ran in the Mac lab against f0b6d4c. The added code is test-only.

### Complete 1.1.0 development previews, 27 December 2026

The [Apple job](https://github.com/Xarber/school-manager/actions/runs/52059891410/job/160970298519) on `2113595060de42c414cce9a3b74a708c4176ae67` verified the embedded app and passed the full keyboard and icon check on iOS 26.5 iPhone 17 and iPad A16 simulators. Both tests waited for the system keyboard and app event, checked the Italian draft names before and after input, sent simulated text, exercised the school reply and verified the assigned alternate icon through UIKit. No live account was used. All eight reserved seat images now show the selected date, time and seat. The intermittent failure on the earlier iPhone did not recur in this run.

| Reviewed targets | Source | Archive | SHA-256 |
| --- | --- | --- | --- |
| [Mobile and desktop web](https://github.com/Xarber/school-manager/actions/runs/52056993156) | f0b6d4c | 17955072464 | `b2c73a3aa0bfcdefd50189b47625e11d7d42bc1662d6877c9d02d5b05d707515` |
| [Linux desktop](https://github.com/Xarber/school-manager/actions/runs/52057014823) | f0b6d4c | 17954868218 | `5cc39431e2f2d98d0ecab19eb8d8a844ae9b21bca1e9284effaaf1c12d30887d` |
| [Android phone and tablet](https://github.com/Xarber/school-manager/actions/runs/52057004163) | f0b6d4c | 17955452472 | `6e9ea92c708c0b8a9b603ddd9300f35ea116d73f7ef7e700e232d51a1c87e4f8` |
| [iPhone and iPad](https://github.com/Xarber/school-manager/actions/runs/52059891410) | 2113595 | 17956769276 | `567bcb21ff5e0e6dc2b6b917fab5faef9eb5b2a419e8e89d7922ca4526dcbe73` |

Verified archive hashes and image identity, inspected all seven visual sheets and checked the [individual capture records](../app/assets/images/screenshots.json). These are isolated samples generated using the actual screens. The five earlier targets remain current because the intervening changes affect tests, validation, documentation and capture files only. The first combined `node scripts/ci/screenshots.js --release` check found **196 unique captures, 0 stale, 0 missing**. Each target has the same seven features in both languages and both appearances.

[Source validation](https://github.com/Xarber/school-manager/actions/runs/52059639917) passed all three jobs, including 280 app tests and 93 API tests. Verified the two coverage archive hashes. Changed-line and changed-branch coverage remained 90.68% and 85.75% in the app, 89.53% and 80% in the API. After the Apple import the local TypeScript, capture index lint and 16 device preview tests passed. These checks cover UADS-UI-105 and browser and simulator portions of UADS-UI-018, UADS-UI-037 and UADS-QA-022. This is a development check. Physical device behavior and native installation packages require separate evidence.

### Standalone package verification, 27 December 2026

[The source checks on 1f9acc6](https://github.com/Xarber/school-manager/actions/runs/52064117725) passed. [Manual build 154](https://github.com/Xarber/school-manager/actions/runs/52064383383) produced a validated unsigned arm64 iPhone IPA and a four-architecture Android bundle. GitHub cancelled the simulator job before assigning a hosted Mac. Android's verifier accepted the APK signature. The package check then stopped before upload with `Missing or unexpected signing certificates`.

A copy of the archived testing APK from build 84 reproduced the format change with the official Build Tools 37.0.0 verifier on JDK 17. The V2 certificate line carries the same pinned test fingerprint. A new fixture reproduced the original failure before the reader change. The updated reader accepted the archive and all 12 package tests passed, including altered identities, a public-key digest, debug release signing and extra certificates. No signer, secret or release policy changed. Build 154 remains partial. Run all four jobs together from the corrected revision for a matching set.

### Standalone testing build 155

[Build 155](https://github.com/Xarber/school-manager/actions/runs/52069469761) completed on 27 December 2026 at 07:44 UTC. The owner requested test packages. The four jobs used `testing` at `9d06b2177320b31e567a17de978a0569a57e3d98`, version 1.1.0, development channel, native build 155. The manual workflow ran with delivery and OTA disabled. GitHub run number 154 maps to native build 155. The first attempt finished both Android jobs. No hosted arm64 Mac picked up either Apple job in time. Retrying just those jobs kept the same revision, version and build number. The second attempt completed successfully.

[The three source jobs](https://github.com/Xarber/school-manager/actions/runs/52069170193) passed. Downloaded coverage records 17959736548 and 17959990765 matched GitHub’s digests and the source revision. All 280 app and 93 API tests passed. Changed-line and changed-branch coverage reached 90.68% and 85.75% in app logic, 89.53% and 80% in the server. These measurements exclude the separate platform and interface checks.

| Package and build log | GitHub artifact | Bytes | SHA-256 of the package inside the artifact |
| --- | --- | ---: | --- |
| [Unsigned IPA](https://github.com/Xarber/school-manager/actions/runs/52069469761/job/161011746572) | 17962188650 | 38,888,984 | `f188126cea0013ff6899a07fd4ad6933cfb651d39486ba28d7a75ac33d2baf8b` |
| [Simulator app](https://github.com/Xarber/school-manager/actions/runs/52069469761/job/161011746944) | 17962721565 | 41,416,751 | `aef6d34d3b5995a5de8ec606528b223cf91a5a6fd166bbd59069c86ed0d26cc4` |
| [Universal APK](https://github.com/Xarber/school-manager/actions/runs/52069469761/job/161000717937) | 17960744014 | 254,021,405 | `2d1b442ac572f7ecae27e2d28453c15b3d56110ddf2eb83bcb72e4c83bfe584a` |
| [Android bundle](https://github.com/Xarber/school-manager/actions/runs/52069469761/job/161000717957) | 17960329342 | 186,421,838 | `76c0ce92ab9ba52e5e27fedf949376aad93649fa105ce8b177619c65ab68f3b7` |

Verified the SHA-256 of each outer archive against GitHub and the upload log. Each contained the expected filename, exact source revision and package checksum. After intermittent connection failures, the external SSD transfers resumed at verified offsets. Repeated the integrity checks on all four retained files, including a separate checksum list. The Android packages carry the public Expo template test certificate. Both signatures and the certificate fingerprint passed independent checks. The Java tools warned about the older SHA1withRSA algorithm in the test certificate. Distribution requires its own approved signing identity.

- Both Android archives include the embedded app and all four supported architectures, with minimum SDK 24. The saved universal APK launched in airplane mode on an API 35 emulator. First display took 2,432 ms and 2,104 ms after closing and reopening. The bundle is for packaging checks.
- Both Apple archives contain arm64 binaries with a minimum OS of 16.4. The device IPA is unsigned and needs signing before use. The simulator app passed signature verification and ran on an iPhone 17 simulator with iOS 26.5.
- On both runnable targets the retained package displayed three tour images, navigated Back, completed onboarding and reached Add subject. Closing and reopening returned directly to guest Home. Neither depended on a development server. Neither test exercised real accounts or physical hardware.

The [development site](https://schoolmanager--development.expo.app/) still serves `smtest52056993156r1` at `f0b6d4c`. The 07:48 UTC check matched its root and service worker. The live API at `c153b2d` passed health, issuer registration and cancellation checks again. The temporary request was removed without creating a session. No new release, OTA, production site, provider registration or distribution change accompanied this build.

For UADS review, this verifies the four-format testing matrix, packaged tour and source checks in the scope above. UADS-QA-104 remains failed on the software-rendered emulator. Production signing, institutional access, physical devices, protected restoration and distribution are listed in the [queue](ACTIVE_TASKS.md). No waiver was applied.

### Conversation publishing API, 27 December 2026

All 100 API tests and server ESLint passed on the first implementation. Seven new cases exercise the Express router and isolated service files. They cover ordered media and descriptions, byte retrieval, changed friendship and membership, official role enforcement, calendar edits and removal, lost publication receipts, interrupted cleanup, hidden partial uploads and invalid formats. Header fixtures test classification only. Playback and device permission behavior require separate runtime tests.

### Conversation media and events, 27 December 2026

Compared with `90dcd57`, the isolated API suite (101 tests) covered 90.43% of changed executable lines and 85.45% of branches. The app suite (289 tests) covered 100% and 85.29% of the instrumented changes in data and utility modules. These are logic metrics, excluding React layouts. The server revision was `e16feb5`. TypeScript and targeted lint also passed. The test container stores files in memory. An authenticated read verified the live X-Center ID service file interface without creating records or inspecting anyone’s content.

Exercise the album with a teacher and a student in the isolated browser lab. Check an interrupted receipt, school membership, ordering, captions, full-screen images, event edits, removal, a generated silent video, an original file download and a synthetic voice draft. Also check mobile selection, real camera and microphone permission denial, app suspension, gallery paging, file export and playback on the actual operating systems. Browser media automation cannot establish physical microphone or speaker behavior.

Use new standalone builds for these checks. The photo, audio and video modules add native code. Do not send this update over the air to earlier development builds, including build 155.

### School admission recovery, 27 December 2026

At `92a7f1c` the school and media suites passed 14 isolated tests, including a failed private write and a lost receipt. Neither exposed the feed before the membership was complete. Only the original challenge resumed. A new challenge, an expired badge and a second account failed. The private copy retained its revision on retry. Client type checks and focused lint passed.

For UADS-SEC-105 and UADS-SEC-110 exercise both QR and fallback entry. Simulate a lost response after a successful join and check the read-only roster refresh. Confirm the office can hide its badge and a late response never reopens a hidden code. Real institutional delivery and physical-camera checks require a participating school.

The wider lint pass also covered the test adapters. It found an anonymous focus hook in the agenda fixture and a library refresh that did not bind its result to a refresh version. The ten agenda and library tests passed after naming the hook and isolating each refresh. An added regression verifies that a stale file result disappears while the replacement request is pending.

The follow-up UADS-SEC-105 and UADS-SEC-107 checks cover 103 server tests and 290 app tests. With `COVERAGE_BASE=90dcd57`, measured changed-line and branch coverage was 90.79% and 85.89% for server logic and 100% and 86.20% for app logic. The whole-app ESLint pass (including fixtures) finished with zero warnings. TypeScript, eight UADS infrastructure tests and 33 preview utility tests passed. The previous performance failure, live mail, physical hardware and recovery checks are separate. The offline sample renderer now includes the shared calendar card, announcement and a read-only class file.

### School media service checks • 27 December 2026

[GitHub source checks](https://github.com/Xarber/school-manager/actions/runs/52094534761) passed at `9bfa8ae`. Both downloaded coverage reports matched their archive digests and revision. The CI comparison measured 89.61% lines and 80.68% branches for server logic and 91.18% and 85.70% for client logic. These use the workflow comparison base. They exclude UI rendering.

[Rollout and fallback](OPERATIONS.md#school-media-and-badge-deployment--27-december-2026) cover the two Render revisions of the configuration. The service SDK uploaded 78 synthetic bytes under a random, private probe filename, checked the independently returned name, length and SHA-256, downloaded the exact bytes and confirmed 404 after removing the temporary file. No chat, feed or user container was addressed. Both live checks stopped before user consent and removed their own cancelled request. They do not establish end-to-end sharing with a real class, verified school or friend.

### Conversation focus in the standalone previews

[The first desktop preview](https://github.com/Xarber/school-manager/actions/runs/52094940046) stopped twice after Booking, before Chat. File rows depended on the router even though the isolated capture entry has no navigation tree. A new component regression in `tests/chat-media.test.cjs` reproduced the dependency without a router. The live room now owns visibility and focus, while the sample only shows file details. A solitary file or audio note avoids nested paging. All ten media tests now pass, including the read-only sample, active room and hidden/offscreen states. Focused lint and TypeScript passed. Repeat the desktop and mobile captures to check the native and WebKit paths.

### Media browser regressions • 27 December 2026

[First browser export](https://github.com/Xarber/school-manager/actions/runs/52094938825) passed the desktop PWA install, both web capture sizes and 64 of 67 browser cases. Actual QR decoding with an isolated school, lost badge response, calendar edits, interrupted two-photo publication, keyboard paging, media filters and generated WebM playback passed. The browser audit flagged badge confirmation contrast for manual review. Three failures held back this site.

- The new Expo Image sheet triggered a desktop style violation. Apply the per-document nonce only to the reviewed sheet and require both a readable image stylesheet and rejection of an unrelated inline style. Allow locally created blob URLs for video and audio in the desktop policy.
- At 320 × 480, Tab after replying reached the new attachment control. Move that control ahead of the active editor. Keep the existing Post focus assertion.
- The teacher's inspection of an unsent voice note stopped after the two seeded messages. Follow each cursor and count attachments over the entire test class before and after Send. Check the recipient's saved bytes and playback separately.

The dependency patch and its repeat check, TypeScript, focused lint and 39 targeted tests passed. Recheck all three in the replacement export.

### Replacement previews • 27 December 2026

[Source checks](https://github.com/Xarber/school-manager/actions/runs/52096321888) passed for `70d2acdb842f3f8a7e9e696bc1c9d05b8b755044`. Both coverage reports matched their GitHub archive hashes. UADS-SEC-105 and UADS-SEC-107 now reference this run. The server tree is unchanged from the deployed API.

[Linux WebKit](https://github.com/Xarber/school-manager/actions/runs/52096613395) completed all 28 desktop captures, including the read-only chat file and school event. Archive 17971266147 verified as SHA-256 `1db53c768eac097a1790be7fcec82a19e8b76a3188666944c208ae06962af7a4`. Reviewed the two updated views in English and Italian, in both appearances. The file details and event date remain visible at desktop width. The other five screens were identical to the earlier captures.

[Browser replacement](https://github.com/Xarber/school-manager/actions/runs/52096609768) at `70d2acd` passed installation, offline reopening and all 67 exported-site tests. The desktop nonce, reply focus and document plus voice tests passed. Another student could retrieve the original file and start playing the synthetic audio. Badge confirmation used a local QR decoder and sample office. Contrast on that step still requires a manual check. The album, shared event, notice, file and generated silent video cases used isolated accounts. Verified screenshot archive 17971960245 against `157b3983fa65776f67a1a44d3018e6cc8744af263e08bb0baff714d098a95f76` and imported 56 mobile and desktop web captures. Inspected both changed screens in each size, theme and language. This leaves 112 earlier native captures until simulator and emulator jobs complete.

### Native checkpoint recovery • 28 December 2026

[Testing packages on 421bcf4](https://github.com/Xarber/school-manager/actions/runs/52098265853) produced no packages. The APK, AAB and simulator checks found 112 of 196 screenshots outdated. The device IPA job and [Apple capture job](https://github.com/Xarber/school-manager/actions/runs/52096610373) received no hosted runner. GitHub reported macOS arm64 capacity constraints. A previous note suggesting these packages could run without refreshed captures was incorrect. The testing workflow requires them.

[Android on 70d2acd](https://github.com/Xarber/school-manager/actions/runs/52096615104) passed both emulator checks for picker cancellation, retry, confirmation, rotation, foreground return and launcher changes. Artifact 17972121555 matched SHA-256 `cb40ee304c57619a8a0735f01394c38b56aed049592271a42e723f2fe1f498bc`. Imported the two 28-image sets and reviewed the changed phone calendar, conversations and school feeds, including both languages and appearances. The remaining 56 outdated captures belong to iPhone and iPad. UADS-UI-037 and UADS-CI-009 retain prior evidence for build 155 only. UADS-QA-104 remains failed. The [web check](OPERATIONS.md#testing-site--28-december-2026) does not establish native behavior.

The revised preview check ran against `bdccee7` and rejected the full package set, reporting 28 outdated images for each Apple device and only `ios` in the suggested targets. All 18 focused device-preview tests passed locally on Node 24, including invalid later archives, duplicate images, job dependencies and exact-revision enforcement. Verify the new Linux prerequisite and all four dependent jobs on the next prepared testing commit.

### Replaying the packaged website

For a previously verified Expo Hosting archive, set `SCHOOL_EXPORT` to the absolute path of its `client` directory and run the relevant browser tests from `app`. The lab checks the adjacent server manifest, both copies of the entry document, the callback page and its headers before starting. A raw Expo export still uses its own manifest. The loopback server and issuer use only isolated data.

On the `70d2acd` testing archive, the school email to QR transition passed with a synthetic school and mailbox in Chrome on macOS, 390 × 844 in light and dark mode. Axe asked for manual review of icon glyphs. The code box had a separate problem. At mid-height, its left border measured 1.89 against the outer card in light mode and 2.30 in dark mode. Recheck both appearances after the correction. Eight account-return tests passed, including rejection of mismatched entry pages and a modified return page.

### Busy conversations • 28 December 2026

Compared the TypeScript logic in `33b6eea` with the revised chat merge and inbox ordering on Node 24.14.0, macOS arm64. Both ran in separate JS contexts in the same process, alternating which ran first. Eight warmups, then 60 paired measurements per case. Each pair returned the same rows in the same order. Times in milliseconds are local samples, excluding network, rendering and device storage.

| Simulated work | Previous median / p95 | Revised median / p95 |
| --- | ---: | ---: |
| 60 unchanged records in 20,000 messages | 3.371 / 4.628 | 0.020 / 0.059 |
| Insert one new message | 3.844 / 4.825 | 1.766 / 3.308 |
| Same poll plus 200 calendar entries | 4.235 / 5.462 | 0.321 / 0.554 |
| Order 4,000 inbox entries | 20.001 / 24.856 | 2.020 / 2.594 |

The 26 focused chat and school tests passed. Regression cases check the number of row reads and directory lookups, stable row identity on quiet polls, permission changes, amended attachments, withdrawn events, delayed pages and moderation. The first run compared arrays created in different JavaScript contexts. Copying their elements into a common context preserved the exact order and value assertions. No measurement here replaces UADS-QA-104.

The browser regression samples the middle of the painted border and both adjacent surfaces while the code field is empty. It reproduced 2.30 in dark mode on the packaged `70d2acd` client. The revised shared field stroke passes the 3.0 threshold in the palette tests, including the darkest and lightest backgrounds used by the standard tints. Type checking, targeted ESLint and all 12 appearance tests passed. Recheck the rendered pixels, keyboard validation, scanner and manual admission on the next export.

### Busy classes • 28 December 2026

On `8022a11` a synthetic 240-item homework list started 240 requests while the server adapter held the replies. With the shared read queue it started four. A detail view opened independently. Cancelling one active and 230 waiting links caused only the next retained ID to start. Account changes aborted all active old reads and no prior IDs reached the replacement session. Late results, a 403, aborted handoff, connection loss, reordered and withdrawn links, offline edits and reconnect passed in 35 tests across `record-hooks`, `agenda-hooks` and `managed-hooks`. The network fixture now changes a real React context value on disconnect, including when a parent reused its children. TypeScript and targeted lint passed.

In Node 24, compare the two `linkedRecords.tsx` implementations using the same React DOM fixture, a fresh guest and 800 synthetic cached homework rows. Alternate order after a full warmup. Check each ordered ID and rerender five times with a fresh array of the same IDs per trial. Median across seven pairs on this Mac was 139.27 → 44.15 ms for mount including jsdom setup, and 20.24 → 1.27 ms per repeat render. These are isolated local measurements. They do not measure server throughput or device frame rate.

### Withdrawn event regression • 28 December 2026

A real Chromium session using the isolated `70d2acd` export and synthetic school still showed “Library open evening” in the inbox after the calendar and feed removed it. The new `browser-app` case checks that the preceding school post returns instead. The new snapshot, removal, same-ID post, delayed receipt, preserved draft and cleared excerpt cases passed with the other 27 chat and school checks, plus TypeScript and focused lint. Re-run the browser case on the new export.

### Feed order and rendering • 28 December 2026

All 29 targeted school and media cases passed, including times either side of local midnight, only upcoming, only past, withdrawal of the last matching item and a text-only scroll with an event and message sharing an ID. The list retains the same media window until an attachment actually enters or leaves it. Unchanged rows receive stable actions, and a reply reads the last committed draft. Verify actual scroll, editing, headings, focus and download cleanup in the browser and native probes. The earlier full app run at `0a40836` passed 300 tests. Changed class logic against `8022a11` reached 100% measured lines and 91.22% branches.

### Daily agenda performance • 28 December 2026

The hosted `70d2acd` client in the isolated lab gave two actionable rows on Home for the same assignment due earlier today. The new browser case requires one and checks the full calendar independently. Local regression checks covered equal and midnight timestamps, 23- and 25-hour days in Europe/Rome, crossing a year, teacher periods, calendar files, and keeping the full count while limiting highlights. All 17 Rome cases passed. The six agenda cases also passed with America/New_York selected.

A Node 24 comparison with `ac75acb` ran 60 alternating pairs after six warmups over 10,000 synthetic hourly tasks, lessons and exams. Comparing the same Home highlights, today and tomorrow rows before removing duplicates, and first 40 register items gave equal IDs, order and counts. Combined selection median was 19.67 → 0.29 ms and p95 was 20.00 → 0.35 ms. This isolates date selection on already assembled rows. Native rendering, data fetching and storage are separate.

### Native attachment probe • 28 December 2026

The disposable phone and tablet clients make one working copy of their final sample capture using the app's attachment adapter. They read its bytes, compute SHA-256, convert that copy to a JPEG through the photo picker’s processing path and verify both temporary files disappear. The controller checks the digest against the independently collected PNG and requires a JPEG byte count before accepting the set. It logs the count and does not include the working JPEG in the archive. File writes finish before the manifest is advertised. The iOS icon test writes its short progress markers synchronously so they cannot overtake the final result.

The SDK 58.0.18 [file API](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/) and installed types distinguish asynchronous writes from the synchronous variant. The [image manipulator](https://docs.expo.dev/versions/v58.0.0/sdk/imagemanipulator/) does the conversion. The [picker](https://docs.expo.dev/versions/v58.0.0/sdk/imagepicker/) selection limit is also enforced after the system returns.

TypeScript, focused lint, 34 Python controller checks, 33 media and device cases and the new receipt test with substituted adapters passed locally. The controller rejects missing, mismatched and malformed results. Actual native execution remains pending. These checks do not grant library or microphone access, exercise external file providers, contact a school or demonstrate physical-device sharing.

### Search and native harness follow-up • 28 December 2026

At `d1f8dc2`, a subject plus a day uses the first period still available on that day. An explicit time, including 09:00, takes precedence. The new isolated teacher journey reproduced **09:00 instead of 08:00** on the hosted `70d2acd` export. The new export still needs that check. Nine planner and slot tests passed in both Europe/Rome and America/New_York, including a date outside the usual four-week suggestion window. TypeScript and focused lint passed.

[The first source run](https://github.com/Xarber/school-manager/actions/runs/52199071171) and the local suite both reported a missing `writeSync` in the launcher test double. `17a62a3` aligns the test with the installed File API. The complete app suite passed 307 tests locally with 99.14% changed-line and 94.58% changed-branch coverage against `5f8d266`. Eight validator and 34 device-controller tests passed. These exercise the controllers with fixtures. They do not measure emulator or device performance. The bilingual release data check resolved 23 entries and five historical releases.

### Hosted Mac availability • 28 December 2026

[Apple preview 52096610373](https://github.com/Xarber/school-manager/actions/runs/52096610373/job/161087614265) was cancelled after 18 minutes 52 seconds without acquiring a runner. Its annotations explicitly mention arm64 capacity. The alternate Apple runner selector is confined to testing. All 19 preview tests passed, including the runner choices, Linux routing and release isolation. Actionlint and the tracked source and lockfile checks passed. This changes neither the rendered app nor the package checks. Availability of a second image is not evidence that a job has run.

### Recording interruptions • 28 December 2026

A delayed native prepare followed by a cancel and retry started two recorder preparations before the first had stopped. With the new audio route guard, the second waits for playback restoration. The isolated test also covers a competing active session, cancelling a queued retry, a repeated stop, storage failure with the previous URI and a disconnected recorder. Four focused voice tests passed with simulated media and recorder adapters. A hardware microphone, Bluetooth interruption and real permission dialogs remain to be tested.

### Priority work in two tabs • 28 December 2026

[Browser job 161419079384](https://github.com/Xarber/school-manager/actions/runs/52199907486/job/161419079384) passed 68 of 69 journeys, including badge contrast, agenda deduplication, event removal and an editable assignment suggested by Search. The one failure reproduced on `70d2acd`. On Monday the Art fixture proposes Tuesday morning. Both the mounted Home tab and Registry therefore contained the lesson and homework titles. Inspection found one hidden and one visible title for each, and a single accessible button. The test now waits for each Registry route and clicks the unique matching button. The complete three-account journey passed locally against the previous export, including denial, revocation on return and cache removal. No application role or visibility rules changed. The failed run supplied no deployment.

### Offline native playback

Only the `android` and `ios` preview jobs stage `sample-voice.m4a` (one second of silence) and `sample-video.mp4` (one second of color bars). Both are generated, with no user recordings. The regular entry, packages and web build use neither. From `app/scripts/ci`, these commands reproduce them in an empty scratch location with FFmpeg.

```sh
ffmpeg -n -v error -nostdin -f lavfi -i 'anullsrc=r=44100:cl=mono' -t 1 -c:a aac -flags:a +bitexact -fflags +bitexact -movflags +faststart sample-voice.m4a
ffmpeg -n -v error -nostdin -f lavfi -i 'smptebars=size=128x72:rate=12' -t 1 -c:v libx264 -pix_fmt yuv420p -profile:v baseline -bsf:v 'filter_units=remove_types=6' -fflags +bitexact -movflags +faststart sample-video.mp4
```

The [audio](https://docs.expo.dev/versions/v58.0.0/sdk/audio/) and [video](https://docs.expo.dev/versions/v58.0.0/sdk/video/) players consume the app's temporary attachment files with sound muted. Each decoder must advance at least 100 ms within the one-second clip. The video player must also return a 128 × 72 thumbnail. The check releases each native handle and verifies deletion before writing the receipt. The controller checks positions independently. They describe the playheads, **not** startup latency. A failure blocks the preview. Neither a live microphone nor a speaker or school delivery is exercised.

Local fixture decoding with FFmpeg and ffprobe identified mono AAC at 44.1 kHz and 128 × 72 H.264, both 1.000 s. Type checking, 37 media and preview tests and 34 device-controller tests passed. Hardware playback needs separate confirmation.

### Simultaneous feed opens • 28 December 2026

Compared the SDK transport in `f277487` with the waiting-group change on Node 24, using synthetic responses, deterministic time and an empty first page. Each simulated reader fetched the school root, an individual membership, the first school timeline page and events in order. With 1, 8, 24 and 32 readers the calls fell from 4, 32, 96 and 128 to 4, 13, 33 and 41. Every reader completed and each kept an independent membership request. These are counts from an isolated burst, with no network or production latency measurements.

`cd server && node --test db/recordFetch.test.js` reproduces the 32-reader service client flow, independent cursors and bodies, rejected starts, retries, extra headers, credentials, private reads, and writes during the queue. The original implementation fetched the same school 32 times. The revised one fetched it twice. All 108 API tests passed with 100% changed lines and 97.22% changed branches against `f277487`. The live API remains on its previously approved revision.

### Web and Android retest • 28 December 2026

[Chromium on the exported site](https://github.com/Xarber/school-manager/actions/runs/52202215837) passed 69/69 with no skipped cases on `f277487`. The isolated startup sample measured LCP 588 ms, INP 56 ms, CLS 0.00238 and 1,212,704 gzip bytes of startup JavaScript. The service worker installed 187 assets in 19 requests. [The hosted checks](OPERATIONS.md#second-testing-rollout-at-0138-utc) replayed login and migration entry and verified all seven offline English gallery images at 390 × 844 and 1280 × 790 on each host. Inspected both languages and both themes in the 56 web captures. The 28 WebKitGTK desktop captures came from [a23aa3a](https://github.com/Xarber/school-manager/actions/runs/52199916976), with the renderer inputs checked for freshness before import.

[Android guest and cold reopen](https://github.com/Xarber/school-manager/actions/runs/52199958124) on `a23aa3a` passed offline entry, subject and lesson creation, time selection and persistence after restart. Initial display took 2,699 and 2,004 ms. Home, save and reopen samples had 144.94, 149.62 and 148.96 MiB PSS. The emulator's median frames were 110.91, 116.81 and 100.63 ms. The 16.7 ms frame target **failed**. Median time from input to the sync queue was below 1 ms in each sample. Sync waiting and swap completion together accounted for much of the elapsed time. The hosted emulator uses software rendering. These observations cannot establish physical GPU performance, peak memory or navigation latency.

### Read isolation at the access boundary

The combined-read tests also send concurrent student, staff, suspended and unrelated identities through the actual `schoolAccess` and `membership` helpers with the service SDK and an in-memory provider. Only active members obtained data. The suspended member still appeared in the administrator list and was denied. Immediately archiving both roots denied everyone on the next read. The burst made six requests before archival and two afterwards. All 109 server tests passed locally, with 100% changed lines and 97.22% changed branches against `f277487`.

[98c7e97 source checks](https://github.com/Xarber/school-manager/actions/runs/52204066259) exercised 310 app tests and the prior 108 API cases. CI measured 91.57% lines and 86.24% branches for app changes, 89.67% and 80.89% for server changes against the configured base. An isolated server with the same application code started without the legacy database or background jobs, passed health, storage readiness and X-Center ID start and cancellation, and removed its temporary request. No user login, profile changes or load test against the live provider.

### Feed admission during a class change

`cd server && node --test db/feedBurst.test.js` uses the SDK with a virtual clock. It exercises two independent session reads, a simulated issuer delay, the school, each individual membership, messages and events. This extends the earlier four-read comparison. No personal records or real network load were used. At 75 ms per simulated operation, simultaneous opens for 40 readers went from 34 completions at `e136877` to 40. The final virtual receipt arrived in 17,025 ms. All 40 also finished over a two-second arrival window at 300 ms of simulated latency.

Extending every wait made sustained overload worse. Limit the adjustment to the initial rush. Out of 64 readers at 75 ms, 49 completed within 25 s when arrivals spanned 15 s. The remaining requests saw a busy response. All 64 completed when spread over 22 s at 300 ms of latency. These are isolated scheduling scenarios, unsuitable as live latency or capacity guarantees. The test server also checks that publishing and other methods keep their existing limits. The full server suite passed 113 tests and ESLint passed. Both changed lines and branches reached 100% against `bff8dcf`.

### Pixel media and picker results

[Run 52202227885](https://github.com/Xarber/school-manager/actions/runs/52202227885) exercised the phone and tablet on `f277487`. Both emulators passed picker cancellation, retry, date and time confirmation, rotation, resume and launcher selection. The generated images were converted to JPEG (143,290 and 73,408 bytes), then their temporary files were removed. The audio and video playback clocks advanced by 130/114 ms on phone and 135/105 ms on tablet. Each decoded a 128 × 72 video frame. These were local synthetic inputs. They do not measure audible output, microphone capture or camera access.

Matched artifact 18013023519 with GitHub's SHA-256, checked both manifests and reviewed 56 images in English and Italian, light and dark. Imported the results. Only the two Apple sets were stale at that point.

### Assignment editor at 340 × 650

Replayed the exported `f277487` client against the isolated school. The subject list and the loaded edit screen both exposed deletion at 320 px. Opening an oral exam retained the **Create a lesson** heading. The web date borders measured 1.89 in light and 2.30 in dark, and the inputs inherited a serif font. The regression in `scripts/ci/browser-app.test.js` failed at the expected heading on this export.

The form now shares the current activity with its parent. The header uses **Add exam** for both exam types, and Search retains its review heading. The browser fields use the same outline palette as other editable fields and the system typeface. Native pickers retain their own styling. The regression changes the activity with a title already present, opens the manual date and time controls and checks their painted contrast, focus and a short landscape viewport. TypeScript, focused lint and 310 unit cases passed. Check the browser run on the next export.

### Chat under back pressure

The isolated timer in `tests/chat-refresh.test.cjs` checks the interval after a slow reply, single-page catch-up, timed and manual retries, backgrounding, revocation and stale completions after disposal. The full suite passed 314 tests with 100% changed scheduler lines and branches against `058fdd7`. This measure covers instrumented logic, excluding the rendered component. TypeScript and focused lint passed.

On the prior `f277487` export, an injected busy response failed the new browser assertion for a localized retry message. The next export must keep an unsent draft and recover from both 429 and 503 without displaying the response body. Test-only account and messages remain inside the isolated browser environment.

### Five-minute feed replay

On Node 24, `node --test server/scripts/feed-load.test.js` runs the real app scheduler and the service SDK with a virtual clock. Both sets of dependencies must be installed. The app quality job runs this check after installing the server modules. The isolated adapter `server/scripts/simulate-feed.js` uses fake identities and empty pages, 75 ms per operation and deterministic retry jitter. Each reader refreshes one calendar at most once per minute after first entry. The final in-progress wave can drain after minute five.

| Simulated students | Previous refreshes / busy | With admission / busy | Fewest updates per student | Longest successful read |
| --- | --- | --- | --- | --- |
| 40 | 407 / 22 | 600 / 0 | 15 | 17,025 ms |
| 64 | 441 / 92 | 672 / 16 | 8 | 20,625 ms |

The earlier comparison at `667e502` left at least one of the 64 readers without an update. Every new successful read checked membership and finished within the 25 s client timeout. The 64 simultaneous initial opens limit work to 48 sessions, with 16 timeouts in the waiting line before any provider call. Staggering 64 opens across 15 s now yields 58 successes, previously 49. Staggering across 22 s with 300 ms latency still completed all 64. These are simulated transport results for one worker. They exclude real payload size, additional pages, session renewal, competing traffic and network loss. No live service was load tested.

### Web and desktop retest at 667e502

[All 71 browser tests](https://github.com/Xarber/school-manager/actions/runs/52207352436) passed with no skips, including exam title changes, timetable and manual choices, and retaining the composer through 429 and 503. Isolated Chrome measured LCP 628 ms, INP 40 ms, CLS 0.00238, 1,213,392 bytes of gzip startup JavaScript and 19 worker requests for 187 files. On the downloaded export both exam date edges measured 4.33 in light and 8.05 in dark at 340 × 650. The local browser repeated both new tests with simulated data. The [Linux Tauri window](https://github.com/Xarber/school-manager/actions/runs/52207359159) and both web layouts supplied 84 verified gallery entries. All 84 matched the previous picture bytes. Their new capture receipts are in the screenshot manifest.

[1129011 source checks](https://github.com/Xarber/school-manager/actions/runs/52208461613) passed 314 app tests, 118 API tests and the cross-workspace checks. Changed-code coverage against the configured base reached 91.65% lines and 86.30% branches in the app, 89.85% and 81.22% in the server. The server delta against `667e502` covered 100% of changed lines and branches locally. [The actual rollout](OPERATIONS.md#testing-rollout-at-0221-utc) is web only.

### Safari preparation and share sheet

[On the Intel host](https://github.com/Xarber/school-manager/actions/runs/52204321572) at `98c7e97`, iPhone 17 hit the 90 s preview startup limit before browser entry. iPad (A16) reached the landing page but XCTest failed to find Add to Home Screen. Its final image showed the ordinary Safari toolbar and an unconfirmed offline status. No installed window was tested. The screenshot does not establish whether service worker initialization finished or which interaction closed the share panel.

Start the disposable export before boot. Recheck the School Manager manifest over HTTP once the simulator is up. Require an actual share action to detect the menu and resolve its toolbar button again if needed. Still require the icon, the installed window's own offline check and a fresh launch with the server stopped. The real `667e502` export passed the new loopback check and shutdown locally. 37 controller checks and Swift 6 type checking against the external simulator SDK passed. A simulator retest is required.

### Pixel retest at 667e502

[Android 15 on emulated Pixel 7 and tablet](https://github.com/Xarber/school-manager/actions/runs/52207355860) passed the picker lifecycle and launcher checks again. Both read, converted and removed the synthetic photo. The phone and tablet produced 143,290 and 73,408 bytes of JPEG respectively. Audio and video playheads moved to 199/111 ms on the phone and 207/101 ms on the tablet. Both decoded the 128 × 72 check frame. Reviewed 28 English and Italian light/dark images from each device in archive 18014744355. The 56 Apple previews remain from an older revision. This exercise used the disposable native test entry and does not establish physical-device behavior.

### Homework lookups during a feed refresh

At `fe3d693`, opening the same school thread for 40 simulated students delayed a separate record lookup behind up to 32 identity and session requests. The mixed test uses the real SDK, a virtual clock and empty records. Each run schedules homework lookups over 16 seconds and checks storage starts in every interval. These times measure a single SDK lookup, including its queue wait. They exclude the network, rendering, and other work a full homework page can require.

| Simulated provider delay | Lookup interval | Previous p95 | New p95 | Feed opens within 25 seconds |
| --- | --- | --- | --- | --- |
| 75 ms | 1 s | 4,474 ms | 374 ms | 32 of 40 → 40 of 40 |
| 300 ms | 2 s | 3,699 ms | 599 ms | 32 of 40 → 40 of 40 |

The scheduler reserves an opportunity after three timeline starts and the feed can wait for admission for 16.5 s within the same 23 s total. The initial prototype started the next wait before the preceding caller saw its turn. The original bulk import timing regression caught it. A separate mixed test now accounts for replenished starts after a quiet interval. It checks the full allowance in every window, including the end of each run.

All 24 focused tests passed on Node 24, including cancelled lookups, pending writes, retries, session and membership isolation. The five-minute replay still recorded 600 successful reads and zero busy results for 40 students, 672 successful and 16 busy results for 64. On a slower service or more frequent lookups the client may still need to retry. No traffic from this test reaches a real account.

All 121 API tests and focused lint passed locally. Coverage against `fe3d693` reported 100% of changed server logic lines and branches. The 24 focused cases include two cross-workspace tests that run separately in the app job.

### Hosted client and testing API at 4ddae6a

Chrome 159 on macOS ran the downloaded `667e502` export against `4ddae6a` with isolated school storage. All 11 targeted journeys passed, covering Account Overview and friend imports, priority booking, offline subject recovery, badge enrollment, retaining drafts when busy, moderation, calendar removal, albums, downloads, voice review and video. The separate registration probe used the configured issuer and the new local API without starting migration workers. Health checks, redirect validation and cancellation passed. It removed its temporary handoff. No personal sign-in was performed.

A second review checked the icon fonts flagged for human inspection on the outgoing message, school timeline, moderation and two-photo screens. All 23 flagged button instances had a text label and a target at least 44 CSS pixels on each side. Compared with a second capture of the same view with the glyphs transparent, the fifth highest foreground-to-background pixel contrast in each of 52 visible glyphs was at least 5.86:1. This is a spot check of rendered strokes. Four hidden or obscured glyphs were excluded. It does not assess physical screen readers, arbitrary photo content or full WCAG conformance.

On the same secure origin, the fresh Chrome profile returned `unavailable` for its language model. No model was downloaded or prompted.

[Source checks for 4ddae6a](https://github.com/Xarber/school-manager/actions/runs/52211948298) passed. Downloaded artifacts 18015998222 (app) and 18016163957 (server) matched their archive digests and the exact testing revision. Against `b92291c`, recalculating the reports gave 3,559 of 3,883 changed client lines and 3,787 of 4,388 branches, 3,457 of 3,845 changed server lines and 2,549 of 3,135 branches. The 314 app tests and 121 API tests passed. Twenty samples per route on the runner measured p95 3.6 ms for health and 6.5 ms for the protected API with isolated storage. These are local results.

All 21 classroom cases then passed against the same export and API. They include both legacy login routes, the same class and lesson following migration, family revocation, offline edit recovery, PDF download and worksheets, live role changes, timetable selection, seat privacy and recovery of deleted work. This brings the scoped rerun to 32 cases, with no skipped cases. Identity, mail and school records were simulated.

### Intel trial and replacement Apple checks

On `98c7e97` the [iPhone 17 trial](https://github.com/Xarber/school-manager/actions/runs/52204315700) confirmed a 260,546-byte JPEG, temporary file cleanup, audio and video playback with a decoded frame and alternate icon selection. The iPad booted but the job reached its 65-minute limit. [Guest work](https://github.com/Xarber/school-manager/actions/runs/52204318872) hit the 2,200-second build and test limit on iPhone, then the job limit during iPad. Neither run supplies a current gallery or package. Retain the prior data and check [the replacement gallery](https://github.com/Xarber/school-manager/actions/runs/52210945125) and [separate guest build](https://github.com/Xarber/school-manager/actions/runs/52210948146) on `fe3d693`.

### Offline installation and subject recovery

[Safari on iPhone 17 and iPad A16 simulators](https://github.com/Xarber/school-manager/actions/runs/52209684604) passed both test cases per device at `0ee3581`. Each added the packaged web app to the Home Screen, completed entry as a guest and reopened the saved workspace after the test server stopped. This resolves the automated check that failed on the Intel runner. Physical installation remains untested.

With the reviewed `667e502` export offline, Chrome passed the two subject scenarios. It restored an empty subject after a reload and blocked removal when a lesson and homework still depended on it. A further reload retained both records. The test also checks that no action goes to the server.

The Android guest controller now exercises these two paths on a test-only package. The separate retained APK check collects the same per-app display, PSS and frame metrics before and after a cold restart. No real account or connected phone participates. Forty Python controller tests and 19 app preview tests passed locally. The new native paths need hosted execution.

### Android offline recovery on 2999d28

[The first Android guest run](https://github.com/Xarber/school-manager/actions/runs/52213314931) passed deletion and reached the empty Subjects list after restarting in airplane mode. It then timed out before the first Restore after ten scrolls. No crash was reported. Without a guest screenshot or a distinct check of the expanded list, the log does not show whether the row was offscreen, the panel remained closed or the data was missing. Do not treat this as successful recovery. The initial Home sample showed 2,664 ms to first display, 145.01 MiB PSS and median frame time 110.70 ms on the software renderer.

The new step checks the disclosure bounds twice and verifies Geometry before attempting to restore. It can retry opening the disclosure once. An empty recovery list fails explicitly. Only known sample labels are checked. No guest screenshots or UI dumps are retained. The 42 controller tests passed, including a moving row, a missed open and an empty result. Repeat the test on the optimized Android guest.

### Cold recovery and Apple processor checks • 29 December 2026

[Android guest dc6f5ec](https://github.com/Xarber/school-manager/actions/runs/52216894466) passed on a Pixel 7 emulator with API 35. The test verified the removed subject after a restart, restored it, and checked a saved lesson across a second restart. Homework and lesson removal and recovery passed. Deleting the in-use subject was refused and both records were still present. No physical device was involved.

| SwiftShader interval | Frames | Median ms | Input to queue ms, median | PSS MiB |
| --- | ---: | ---: | ---: | ---: |
| Home | 50 | 122.70 | 0.45 | 146.94 |
| Restored subject | 30 | 104.73 | 0.45 | 135.89 |
| Saved lesson | 84 | 103.54 | 0.85 | 143.31 |
| Reopened lesson | 39 | 100.47 | 0.49 | 149.73 |

Initial displays took 2719, 2048 and 2170 ms. UADS-QA-104 still fails. Queue waits and swap completion times warrant GPU-backed comparison before attributing the delay to application work. Phase medians cannot be added to reconstruct an individual frame.

[The Intel guest job](https://github.com/Xarber/school-manager/actions/runs/52215802127) finished compiling but Xcode 26.6 interpreted the executable path after `-verify_arch` as a processor. Both simulator workflows now put the executable first. All 43 controller tests passed, including a regression check on both commands. The Mac command line tools accepted the two installed slices of a system binary and rejected one absent slice. Repeat the remote tests to verify the app itself.

### Waiting for a complete gallery

[iOS 26.5 gallery fe3d693](https://github.com/Xarber/school-manager/actions/runs/52210945125) passed on iPhone 17. It converted a 260,597-byte JPEG, released the temporary copies, advanced audio and video to 100 and 180 ms, decoded a 128 × 72 frame and switched the icon. The iPad A16 took 396 seconds to boot, saved all 28 images and reached the three-minute collection limit without a manifest. The failure image showed the last worksheet. The earlier log does not identify a specific stalled operation.

The isolated host now grants up to three minutes from the last increase in image count or forward media step, with an eight-minute overall ceiling. It accepts only the completed receipt after validation. The test client reports photo read, conversion, voice, video and receipt writing in order, without recording filenames or payloads. The emulator keeps its existing two reads per poll. A repeated marker, a partial JSON file, or images alone cannot pass. All 45 controller and 18 chat and media tests passed locally. The initial local lint attempt could not resolve the SSD-linked audio and video packages. Use clean CI and rerun lint with the SSD attached.

[The first clean checkout](https://github.com/Xarber/school-manager/actions/runs/52414350865) passed source integrity and the API checks. The app suite found an older assertion expecting the broken processor argument order. The updated assertion requires the full loop over every requested architecture. All 19 preview tests then passed locally. The app audit separately flagged node-forge.

### Server checks for 4ddae6a

From the same server tree at 207dac0, 121 tests passed against isolated records, covering 100% of changed server logic lines and 99.05% of changed branches from 9bfa8ae. The separate targeted run passed 32 tests including mixed roles, expired grants, file access and queue fairness. With simulated storage, 40 readers completed 600 reads without deferrals. At 64 readers, 16 attempts were deferred and all readers completed at least eight requests, 672 successful reads in total. These are isolated simulations. See [the live check and fallback](OPERATIONS.md#approved-timeline-read-scheduling--29-december-2026).

### Large exam schedules, 29 December 2026

The local Node 24.14 check combined grouping 150 shuffled sessions, formatting Italian time choices, finding 300 student assignments and preparing eight visible seats in Europe/Rome. After five warmups, 60 in-memory trials measured a median of 4.43 ms and p95 of 5.02 ms before the change, then 0.35 ms and 0.41 ms with indexed reservations and bounded cards. This measures the data functions only. The 19 date, register and roster tests passed, including anonymous seats, invalid dates and the maximum roster. Browser cases cover paging, filtered selections, keyboard day changes, target sizes, teacher cancellation and confirmed moves.

### Android dynamic panel bounds, 29 December 2026

The earlier testing APK 155 (9d06b21) reproduced a failure on the dedicated SSD Pixel 7 emulator, Android 16 ARM64 with host GPU and airplane mode enabled. After creating and removing Geometry, cold starting, reopening Subjects and expanding Deleted items, the visible Restore button did not respond. Android reported its bottom above its top, clipped to a 73 px ancestor. Closing and reopening still clipped it. Rotation restored valid bounds and tapping then opened confirmation. The subject was recovered, a real Android time picker opened and dismissed, and Triangles saved and reopened across another cold start.

The correction shares an opacity-only fade in `components/Reveal.tsx` across panels with changing content, independent of layout animation snapshots. The Android guest flow now cancels and reopens the confirmation before restoring without rotation. Repeat on the candidate and keep physical-device verification separate.

For comparison, the earlier build reported 137.24 MiB PSS and a 17.10 ms median frame after creating a subject, 135.81 MiB and 24.03 ms in Registry, 145.62 MiB and 16.97 ms on lesson save and 144.64 MiB and 35.77 ms on cold reopen. ActivityManager reported 646 ms to initial display on that reopen. These simulated interactions exceed the 16.7 ms frame target. Initial display excludes time to interaction.

### Testing candidate at 36f5cd1

Local macOS source checks on 29 December passed with Node 24.14. The app passed 317 tests and the cross-site sign-in, profile and sign-out exercise. Changed logic since 51af7e6 measured 100% of instrumented lines and branches. The coverage scope is the data, utility and constants paths in `scripts/coverage.cjs`. Components have separate browser and device tests. Regenerated the local Expo route types to include Registry → Subjects before checking TypeScript. Focused lint passed. The attachment tests include delayed and corrupted content, audio consent and background cleanup. The browser cases also exercise full-screen keyboard navigation and original file indexes.

The manifest, 8 validator tests, 45 preview tests, 5 distribution checks, 12 package inspector tests, four Expo patches, version references, SVG and seven web icon exports passed. Source inspection covered 938 tracked paths, both lockfiles and a scan of 325 commits. The capture inventory found 196 historical images requiring refresh. These are preparation results for UADS-QA-042, UADS-UI-018, UADS-UI-037 and UADS-REL-016. Device performance remains failed under UADS-QA-104. No new executable, release or production delivery is established by these checks.

### Offline lesson after changing tabs

[Web run 52420982943](https://github.com/Xarber/school-manager/actions/runs/52420982943) passed 71 of 72 cases at `6c01f42`. The test reloaded immediately after tapping Home in the subject list. Chrome on macOS, with a twofold CPU slowdown on the earlier `667e502` export, reproduced the same timeout. The trace showed a reload of the class address. A second attempt reached Home. Waiting for the actual Home URL before reloading passed three consecutive offline attempts with the same slowdown. Each restored the lesson and homework, rejected deletion of their subject and opened Search. The new web export still needs its full run.

### Native lock and recent-apps regression

On 29 December 2026 a disposable Pixel 7 emulator (Android 16, ARM64, host GPU, airplane mode) ran [testing APK 155](#standalone-testing-build-155). The external SSD held its data. With no device passcode the app refused to enable the lock. After the test device received a temporary passcode, cancellation left it off and OS confirmation enabled it. Turning on background locking required confirmation. The locked view alone was accessible on return and restart. Back and cancellation did not dismiss it. OS confirmation reopened the settings and later the guest Home screen with its original lesson. Cancelling disable kept it on. Confirming disable restored normal startup. Removed the test passcode and stopped the private emulator.

**Found a separate regression.** The OS preview still displayed the guest lesson despite background lock. This affected build 155. `withTaskPrivacy` addresses this separately from authentication. The app tests exercise the actual Expo 58.1.5 templates and repeat generation to detect duplicate hooks. Compare the next signed test APK on the same device with foreground screenshots, recent-apps preview and return. Still check background snapshots on iPhone, iPad and older Android, plus biometric enrollment and recovery on hardware. Browser and generated template checks alone cannot validate a native preview.

### PWA installation on mobile, December 29

On `6c01f42`, the [Android browser check](https://github.com/Xarber/school-manager/actions/runs/52420998834) launched the installed interface online and verified the guest workspace again offline. In [Safari](https://github.com/Xarber/school-manager/actions/runs/52420998842), iPhone 17 installed, opened and confirmed the offline files. Once the server stopped, Xcode 26.6 could no longer find that destination. The iPad A16 test timed out waiting for the first Add control to become enabled. The retained image showed the Add to Home Screen sheet, blue Add control and enabled standalone setting.

The new runner waits up to 90 seconds for that specific simulator. Only a discovery failure before any test starts permits one boot check and retry on the same identifier. No reinstall, data reset or server restart. Safari looks for a single visible and enabled Add button and stops on ambiguity. The launcher, installed-window and server-offline assertions remain mandatory. All 47 Python controller checks and 19 app preview checks passed locally. These tests cover runner decisions and the expected selectors. A fresh Safari installation on both simulators still has to pass.

### Launcher and calendar fallback, 29 December 2026

On the isolated Android 16 device, the four real launcher actions opened personal homework, Calendar, a study session and Search on APK 155. A grade goal and a 45-minute study session with 20% progress survived a cold start alongside an earlier lesson. **My planner** and **Your study journal** showed their respective records. Calendar displayed all three. Opening the session in the system editor failed. The crash buffer names `com.android.calendar` and a missing `EditEventActivity`. School Manager stayed usable. No external calendar save confirmed.

The new UI checks use a mounted React tree and simulated native responses in `tests/activities.test.cjs`. All 10 tests passed on Node 24, including Android's ambiguous return, an event that moved, a title change, file failure and retry, pre-17 iOS denial, current iOS cancellation, confirmed save and an unavailable editor. The web test verifies the MIME type and a retry. TypeScript and targeted lint also passed. Test native sharing with a real recipient separately.

### Agenda refresh under load

A mounted offline provider test reproduced a new agenda array on an ordinary clock tick at `a529715`. The updated hook keeps the sorted array when only a homework deadline passes. The overdue count still changes immediately on the same tick, and a completion updates the array. Schedule edits invalidate the start-time index. Tests compare direct evaluation with the indexed clock before, at and after exam starts, including duplicate timestamps, a repeated local hour and clock rollback. All 23 agenda, provider, activity and shortcut cases passed. TypeScript and targeted lint also passed.

A Node 24 simulation used 2,500 tasks and 2,500 lessons across 20 subjects, including 50 campaigns with 10 periods each. After five warm-ups, 120 half-minute ticks covered one hour and one exam boundary. Rebuilding the agenda and calendar for every tick plus Home summaries measured median 6.261 ms and p95 8.419 ms. Reusing the ordered list between boundaries required one rebuild, median 0.089 ms and p95 0.212 ms. Both produced the same aggregate count of rows, invitations and overdue items. These numbers measure synthetic logic time and exclude fetching, React rendering and device frame time.

### Guest simulator diagnosis

On [52420998998](https://github.com/Xarber/school-manager/actions/runs/52420998998), the iPhone guest step failed and the subsequent iPad step kept the job active. The logs were unavailable during the job. The guest runner now shares the simulator discovery guard with the installation tests. It uses the prebuilt test plan, retries once only when the destination disappears before any case starts, and requires the named guest test to pass. It can keep one size-limited PNG per failing disposable simulator for a day, separately from the verified gallery. This is limited to the testing workflow and the isolated guest backend. Successful guest checks save no diagnostic frames. All 47 controller and 19 capture validation tests passed. A controller test does not certify the app's guest flow.

### Corrected Xcode test receipts, 29 December 2026

[52420998998](https://github.com/Xarber/school-manager/actions/runs/52420998998) reported a failed job. Both guest cases actually ran and passed on `6c01f42` with zero failures, 183.431 seconds on iPhone 17 and 210.047 seconds on iPad (A16). Xcode printed `** TEST EXECUTE SUCCEEDED **` for `test-without-building`. The original controller only recognized `** TEST SUCCEEDED **`. Reproduced the error using the observed success message. The new controller also recognizes the prebuilt receipt for that mode, still checks the process exit code and requires a passing case by name. Both sets of actual case lines passed revalidation. All 48 controller checks passed, including missing, failed and different test cases. The original job remains failed. Superseded guest-only run 52423372602 used the old check and received a cancellation request.

[Android guest run 52423372715](https://github.com/Xarber/school-manager/actions/runs/52423372715) passed on `3038c06`. Initial display took 2614, 1998 and 1759 ms on the hosted API 35 phone. Sampled PSS ranged from 128.57 to 147.87 MiB. Software-rendered frame medians were 95.49, 86.46, 101.13 and 102.03 ms. This misses UADS-QA-104's 16.7 ms target. The launcher, keyboard, picker and media checks in [52423372675](https://github.com/Xarber/school-manager/actions/runs/52423372675) passed on both Android device sizes. Physical GPU performance remains unmeasured.

### Planner return path and calendar arrows, 29 December 2026

[Browser run 52428623747](https://github.com/Xarber/school-manager/actions/runs/52428623747) failed one of 73 tests on `ba934c3`. In a clean Chrome guest on the earlier `3038c06` export, both Save and Cancel from the study journal changed the path to `/registry`. The journal had pushed a second tab's anchored stack. `347877b` uses the ordinary sheet instead. Direct launcher links still open the existing route. Type checks, lint, 18 personal entries, search and handoff tests plus 15 release and update checks passed.

The first direct export could not change a generated dependency file on the Mac. A clean install from the lockfile in a restricted SSD build area kept all generated files on the external volume. The first local delivery label included a hyphen, so the web packaging step correctly rejected it. With an alphanumeric label, the `6ec30db` export had 189 offline files in 18 requests. Chrome on macOS passed all four focused cases. Offline homework and journal launches survived save, reload, edit and Cancel. Browser Back discarded an unsaved journal edit. The calendar retained its selected day and open disclosure after save and cancel. A separate local API exercise tested two-device conflict review and sign-out, then a PDF worksheet review with a single Cancel control. The automated accessibility scan left color contrast for manual review. This run used the repository's existing tour assets. The hosted web job must embed the newly captured set before deployment.

Compared iOS Simulator captures from [6c01f42](https://github.com/Xarber/school-manager/actions/runs/52420998880) and [3038c06](https://github.com/Xarber/school-manager/actions/runs/52423372631). 51 of 56 were identical. The differing pixels in the other five were confined to the two month arrows. In the English light iPhone calendar the accent pixel count in the changed areas dropped from 724 to zero. The [calendar header](https://wix.github.io/react-native-calendars/docs/Components/Calendar#renderarrow) in 1.1314.0 loads two PNGs by default. Using the existing icon font for the two chevrons keeps the calendar's own swipe behavior and accessibility actions. All 30 activity and device checks passed, including a mounted control test and resolution on iOS, Android and web. Metro resolves the browser and desktop to the unchanged web grid. Require new native captures and visually check both month controls before embedding them.

### Installed Safari cold launches, 29 December 2026

[52424668918](https://github.com/Xarber/school-manager/actions/runs/52424668918) passed installation and offline launch on both simulators. In [52428664087](https://github.com/Xarber/school-manager/actions/runs/52428664087), iPad passed both again. On iPhone the installed window confirmed its offline files, completed the tour and showed the guest agenda. After immediate termination and shutting down the preview server, the Home Screen icon opened a connection error. The failure screenshot confirms that an offline page was unavailable, without establishing why. Do not count this as an offline pass.

The installation check now backgrounds the installed app and verifies its process stops. The controller shuts down the local server. Require a cold Home Screen launch showing the guest agenda without the tour, force termination in the foreground and require a second cold launch while the server is still off. Neither launch retries a failed guest check. The service worker, installation and account data are unchanged. Swift syntax parsing, 19 preview tests and 48 Python controller tests passed locally. A simulator run is needed to verify behavior.

### Hosted planner and session, 29 December 2026

[Linux web export 52431345632](https://github.com/Xarber/school-manager/actions/runs/52431345632) passed 74/74 browser checks and the installed PWA check at `6ec30db`. Initial compressed JavaScript measured 1,224,181 bytes. Lab LCP was 780 ms, INP 80 ms and CLS 0.00238. These are isolated samples, not field measurements.

- On macOS Chrome 159 the [staged and hosted copies](OPERATIONS.md#development-website-at-6ec30db) each loaded sign-in and migration controls, accepted keyboard onboarding, reached Home at both widths and downloaded 189 cached files in 19 worker requests. Both web layouts had seven English light previews. An offline guest created, deleted, recovered and reopened a subject, returned to Registry, and saved, reopened and cancelled edits from the personal homework and study shortcuts. No page errors or outgoing writes.
- On the development URL two tabs began on `3038c06`. Applying the update through Settings in one kept the other on its earlier revision with the unsaved lesson. Offline creation, the older planner route, reload into `6ec30db` and local continuity passed. No page errors.
- At 340 × 650 a synthetic guest added 16 entries. The first 12 appeared before Show more. Title, accent-insensitive notes, off-page results, no matches and completed filters worked. Median click to list was 124 ms in this run.
- Reviewed the exported guest planner and journal with keyboard at 320 × 550 in dark mode with reduced motion and at 720 × 340 in light mode. Checked date navigation, save, focus, filters, field boundaries and overflow. Automated checks on these five views returned contrast cases for review. At 340 × 650 per theme, 42 glyphs and 14 other samples over composited backgrounds had minimum calculated contrast of 5.86:1 light and 6.56:1 dark. The separate Subjects check at 375 × 720 exposed the target subject in the delete button name. This is scoped keyboard and visual evidence, not a screen reader certification.
- At 02:36 UTC a new integrated browser tab restored the existing migrated session on development. Profile and Settings loaded a photo, multi-part name, handle and email. Verified profile, classes and Manage account & data with sync, planner, study and appearance were visible. No new consent or migration and no account edits. A restored session does not exercise fresh native consent or a physical security key.

The Mac also ran the full browser suite against a separate SSD-only export of `6ec30db` with an isolated school and the test identity provider. 74 passed, zero failed or skipped in 490.81 seconds. This export had the local gallery. The production-style preview above came from GitHub Actions.

### Media counter review, 29 December 2026

The additional axe review of the downloaded `6ec30db` export found a generic web element labelled “Photo 2 of 2” in the full-screen album. It showed “2 / 2”, but did not expose a status role supporting that name. `AttachmentPosition` now keeps one polite status in the active viewer. The new browser assertions read the computed role and name in chat and the school feed. Use a photo, a document and another photo to distinguish the attachment count from the photo count, and verify that the document remains unopened.

The local media and locale suites passed 23 tests, including English and Italian labels with web, iOS and Android adapters. The platform adapters do not exercise actual screen reader speech. Recheck the exported app and the named status after moving in both directions.

### Active student report, 29 December 2026

The additional accessibility pass on the downloaded `6ec30db` export recorded 42 screens, 470 foreground and background comparisons (minimum 5.05:1), and 61 name or ARIA cases. 60 were icon-only controls with text names. The remaining counter is covered above. This review used synthetic data on Chrome 159.

The two instrumented browser suites reported 71/72. During the family test, the hidden grade summary and the active report both contained “No grades have been published here yet.” A strict lookup found two elements, including the hidden summary. The check now waits for the grades route and student-only prompt and requires one visible empty message. The focused run passed with the same extra instrumentation. The check still rejects another student's title or name and exercises invitation, consent and revocation.

## Exam bookings at class opening, 29 December 2026

SM-55, SM-21 and SM-48. The local Express fixture used isolated students, a delayed in-memory service and the actual booking routes. Each schedule read and conditional write took an added 12 ms. With 32 students competing for 1, 8 and 32 one-place slots, the previous handler on `344c2e2` saved 1, 4 and 4 bookings after 32, 104 and 122 write attempts. Grouping by exam saved 1, 8 and 32 in one write each in this run. Timing can split arrivals into multiple batches. A separate 32-seat loopback simulation included the real record start queue, two simultaneous synthetic identity reads per participant and a 45 ms response delay. All 32 seats matched the private replies after 80 service calls including two schedule writes in 9.671 s. Neither measurement represents production latency or live authentication.

A test first reproduced a stale priority grant during a schedule read. Rechecking access after the read fixed it. The eight booking burst cases also cover a concurrent teacher lock, preservation of losing students' seats, stale retries, lost receipts, repeated choices, cancellation on disconnect, expiry and recovery after four conflicts. Lint and all 129 server tests passed locally. Changed testable server logic against `4ddae6a` measured 100% line and 94.64% branch coverage. No live exam was created or changed.

## Testing website and simulator handoff, 29 December 2026

[Web run 52436543443](https://github.com/Xarber/school-manager/actions/runs/52436543443) passed 74 browser checks on `344c2e2`. A separate five-case Chrome run on the SSD export covered mixed photo albums, a lost upload receipt, teacher seat changes, grades and priority withdrawal. The targeted checks found no remaining label issues in 17 reviewed controls and 78 measured contrast pairs reached at least 5.26. Actual spoken announcements remain a device check. All 84 desktop and web images matched their last inspected counterparts.

Only the development alias switched to `smtest52436543443r1`. Its HTML, worker, manifest, two script hashes, migration and subject deep links matched staging. Both callback probes passed. Chrome kept a lesson open in a second tab during the update, saved offline and restored it after reload. The reverse rehearsal on the SSD returned to `smtest52431345632r1` with that work intact. Both widths, keyboard tour, offline subject delete and recovery, homework and journal shortcuts passed with zero external writes. The public site retained its previous entry.

[iOS run 52432892740](https://github.com/Xarber/school-manager/actions/runs/52432892740) failed. The iPhone wrote 28 images and last reported photo conversion, then exceeded 180 s without a receipt. The diagnostic frame showed the next screen. This shows progress after the last poll and does not establish a cause or a pass. The iPad's installation lookup timed out. The controller now takes a single temporary frame after 90 s without media progress and retries one timed-out container lookup. It still requires a genuine app, matching bundle, complete manifest, media receipts and alternate icon readback. The 180 s idle and 480 s overall limits remain. All 51 local controller tests passed including a frozen simulator and malformed paths.

## Website propagation and exam regressions, 29 December 2026

SM-56. [The live switch](OPERATIONS.md#development-website-at-344c2e2) took longer than the previous 10-second retry period. Three tests reproduced the short timeout on promotion, indefinite propagation and recovery. All 13 delivery tests and focused lint passed after the change. Simulated delays include a 315-second promotion, 310-second recovery, a stuck index and a newer source revision arriving during the wait. Unknown live pages did not trigger a move, and a bad asset or callback did not get the extended delay. No delivery workflow, mobile update or public release ran for this test.

SM-21, SM-23, SM-45 and SM-55. The checked `344c2e2` web export exercised the `c02e3aa` API against isolated accounts and storage in Chrome 159. Eight classroom scenarios passed, covering subject and class restore, migration retaining a lesson URL, priority withdrawal, previewing and moving seats, stale teacher changes, weekly timetable entry, anonymous availability and subject-time suggestions. The runner's ninth pass was a file with no matching test, excluded here. Four sampled screens returned 54 measured text comparisons at or above 5.45. This is separate from the migrated session check on the live API.

SM-20. [The Safari run](https://github.com/Xarber/school-manager/actions/runs/52432892601) installed the PWA on iPhone 17 and iPad (A16) simulators at `32b6dbe`. With the test server stopped, both devices opened the agenda from the Home Screen, backgrounded the installed window and reopened the agenda after force quit. No physical iOS device was used.

## Integrated checks before packaging, 29 December 2026

[Source run 52439983326](https://github.com/Xarber/school-manager/actions/runs/52439983326) on `ff01f44` passed dependency checks, lint, type checks, source integrity, 333 app and 129 server tests. The policy, device controller and distribution fixture suites passed 8, 51 and 5 tests respectively. Verified both coverage archives against the run and revision. Relative to `b92291c`, changed testable lines and branches were 91.71% and 86.43% in the app, 90.10% and 81.43% in the server. No vulnerability was reported by either dependency audit. These checks cover source and configurations, not release readiness.

- **Bookings and access.** In six additional loopback trials, 32 synthetic callers shared one in-memory store through two or four independent booking queues. The 1-, 8- and 32-seat exams saved exactly that many students with each configuration. Every reply matched the stored winner and exposed no classmate IDs. This simulated scheduling contention without deploying more instances.
- **Chat and admission.** Nine further Chrome scenarios passed using the checked `344c2e2` export and local API. Coverage included timetable and priority access, profile and friend grants, retrying drafts, switching rooms, email and office admission, moderation, withdrawing an event, document and voice playback, and school video. Ten sampled screens had 125 measured contrast pairs with a minimum of 5.05. The 32 extra label checks needed no further review. No outside recipient, real inbox, physical badge or microphone was used.
- **Distribution.** The app's catalog selected the existing 1.0.5 release and ignored the metadata tag. Both download headers matched the approved sizes (200,815,689 bytes Android and 36,565,197 bytes iOS). The public iOS file matched the current AltSource, build 1, minimum iOS 16.4 and seven permission descriptions. The repository, AltDirect and two hosted badges responded. Both README links matched their decoded destinations. External installation apps were not launched. No distribution record changed.
- **Performance.** A repeat run on the SSD Android 16 ARM emulator with APK 155, guest data, host graphics at 60 Hz and 12 tab transitions produced 289 measured frames, 52 after their Android deadline. The median of transition medians was 20.31 ms to completion and 6.03 ms to submission. The highest sampled PSS was 122.93 MiB. The Mac's one-minute load average varied widely during the run, from 7.1 to 165.2. Keep the 16.7 ms target open. Compare on physical hardware before attributing delays to a specific component.
- **Live API.** At 03:19 UTC Render reported `4ddae6a` with no error or fatal application logs since deployment. Liveness and readiness returned 200. Only scoped chat and feed uploads were enabled. The largest of 36 five-minute memory samples from 00:21 through 03:16 UTC was 113.95 MiB against a 512 MiB limit. No HTTP count or latency samples were available for the requested interval. A missing series does not establish a zero error rate.

### Apple module discovery, 29 December 2026

[Hosted capture 52439606197](https://github.com/Xarber/school-manager/actions/runs/52439606197) on `5911854` stopped before launch. The Swift scanner hit its 5,000 ms deadline and Expo reported missing modules. The original scanner directly and an isolated copy using the new deadline both found eight declarations across expo-application, expo-haptics, expo-modules-core and expo-sqlite (1, 1, 5 and 1). The second scan took 297 ms on the Mac. No installed package was modified.

All seven packaging tests passed, including repeated invocation, rejection of an unknown digest or version and placement in four hosted Apple paths. The three workflows parsed, scoped lint passed, 51 preview controller tests passed and the UADS structure validated. Hosted prebuild, simulator captures and testing packages remain separate checks.

### Guest background transitions, 29 December 2026

[Hosted guest exercise 52432892755](https://github.com/Xarber/school-manager/actions/runs/52432892755/job/162196621225) on `32b6dbe` passed the full iPhone 17 scenario including background return, two cold starts, deletion, recovery and rapid edits. On iPad A16, XCTest reached the saved lesson and failed at line 32 after pressing Home. The diagnostic image shows SpringBoard. It cannot establish the process state at the earlier assertion. The old check waited ten seconds for running in the background and sampled suspended only once at the end.

The test now observes both [Apple background states](https://developer.apple.com/documentation/xcuiautomation/xcuiapplication/state-swift.enum) for up to 30 seconds. It reports termination separately and never tries to recover an exited app with `activate()`. Foreground, hit testing, cold relaunch, stored data and test receipt checks still apply. The test target alone changes.

The local Swift compiler parsed the simulator branch. An isolated Swift harness with synthetic state and clock inputs exercised the helper on the Mac. Nine cases passed, covering both initial background states, foreground to running, unknown to suspended, delayed suspension, two exits and two timeouts. The 51 controller and five source checks passed. A simulator rerun is still required. Neither this state check nor the Home Screen image verifies the privacy cover in the app switcher.

### Five refreshed galleries, 29 December 2026

The five sets from `344c2e2` still matched their rendered dependencies at `480b71d`. Each set contains seven actual feature views in English and Italian, in light and dark mode. Source, size, PNG dimensions, archive and image digests were checked before the import. These are isolated sample profiles.

| Target | Artifact | Archive SHA-256 |
| --- | --- | --- |
| [Desktop and mobile web](https://github.com/Xarber/school-manager/actions/runs/52436543443) | 18110365671 | `5038199347b2667cd424ddccb7f967fe488f21b5eb4e44f609bc57800b698957` |
| [Linux desktop](https://github.com/Xarber/school-manager/actions/runs/52436551864) | 18110395095 | `069847b7cdaa75dad4c9fd11dabe61e7209f8dceab03dde511b3e981327142b3` |
| [Android phone and tablet](https://github.com/Xarber/school-manager/actions/runs/52436560698) | 18111005801 | `feac5de5ecf8167afc55cd658bbd6678aeb18c7471245ef6d0a72fcafe22bcdd` |

Of 140 current images, 112 matched the previous files exactly. Twenty booking images reflect the new date and seat controls, and eight Android calendar images include the updated month arrows. The generated registry stayed the same. An independent digest check covered all 196 files after import and matched the two existing Apple sets byte for byte to the previous manifest. The screenshot tool reported 56 stale images, 28 per Apple simulator, zero missing and only `ios` in the required targets. The [older seven-set review](https://github.com/Xarber/school-manager/actions/runs/52059891410) remains historical.

Keep UADS-UI-105 pending until the Apple captures match and the full set passes. UADS-UI-037 also requires a check of the refreshed tour inside the new standalone packages. The live development URL already serves the matching web images. No distribution or live service changed during this import.

### Booking queue capacity, 29 December 2026

At `61b22d4` the local Express fixture used 96 synthetic students and a 12 ms delay per schedule operation, with no request to a live school. Across runs offering 1, 32, 96 and 150 single-seat times, respectively 1, 32, 96 and 96 reservations persisted. The first run arrived in waves, so none hit the waiting limit. The other three returned 32 busy responses each. Retrying just those requests after the first group finished either found the place full or saved it. Every HTTP success matched the teacher's report. No slot exceeded its capacity. Students saw their own identifier and anonymous occupancy for others.

`server/db/bookingBurst.test.js` also exercises 96 requests in one turn, eliminating network timing differences. The first 64 saved in one write. The remaining 32 received a busy response before their places were reserved. Resubmitting those choices together saved them in one more write. Repeating the final request through the HTTP route returned the same place and no classmate identifiers, with no additional write. All nine focused booking tests and scoped lint passed. The two-write result describes the controlled batch. Individually spaced retries can require one write each. These checks do not change the live API.

### Temporary storage for migration tests, 29 December 2026

The SSD-only Mac run rejected an attachment test write inside `server/db` with EPERM. The same run failed to start the temporary legacy database. A focused MongoDB 8.2.1 diagnostic reproduced exit 48 and identified a denied bind to the default `/tmp/mongodb-<port>.sock`. Earlier hosted checks allowed those writes.

The synthetic file in `resourceFiles.test.js` now uses the runner's temporary directory. It retains an exclusive create, private mode, a random identifier and cleanup of its own file. In `testLegacy.js`, mongodb-memory-server 11.0.1 uses loopback as before with [the extra Unix socket disabled](https://www.mongodb.com/docs/v8.2/reference/program/mongod/#std-option-mongod.--nounixsocket) on Unix. This option only applies to the isolated migration fixture.

All 130 server tests passed on the Mac with the same write restrictions, including the 96-student case, legacy OTP, passkeys, role checks and attachment recovery. ESLint passed on the three changed server test files. All 22 empty temporary directories created by failed database starts were removed. The checkout and live database setup remain separate. No real account data was involved.

### Integrated migration and source checks, 29 December 2026

[GitHub source checks](https://github.com/Xarber/school-manager/actions/runs/52445998693) on `9b193e0` passed. The retained coverage receipts identify the checked revision and base `b92291c`. Changed lines and branches were 91.71% and 86.43% in the app, 90.10% and 81.41% in the server. All 335 app tests and 130 server tests passed. Both dependency audits reported zero findings.

After the server fixture change, three more Chrome cases ran using the packaged `344c2e2` client and an isolated local server, identity provider, mailbox and passkey authenticator. The initial browser launch failed before navigation because Chrome could not create its process socket under the server test's write restrictions. A shorter temporary path alone did not help. The browser rerun used the normal Mac browser process with a disposable profile, home, caches and test database on the external volume, write protection for the project and user documents and no database download. All three passed. Mail linking preserved the lesson URL. Registration, rename, browser sign-in and linking retained the same class. The keyboard cancelled sign-out before a pointer confirmed it. No user account, email delivery or physical security key was used.

The isolated test directories and the short-lived path alias were checked after the run. No disposable legacy database or synthetic attachment remained. The previous Android emulator measurements still exceed the 16.7 ms frame target. Repeat the navigation checks when the new APK is available.

### Completed seven-device gallery and guest recovery, 29 December 2026

[Apple gallery 52444236279](https://github.com/Xarber/school-manager/actions/runs/52444236279/job/162234544470) compiled `0dafd59`. Artifact 18113384815 matched SHA-256 `d8cada18a33b449b5f1730f5a914acab8cb18d41f0aee3877c4c8d3a48432835`. The two simulators passed media conversion and removal of temporary bytes, alternate icon selection and readback. The app returned 28 genuine captures per device with isolated data. Both displays showed the calendar arrows, reserved seat and date controls in light and dark mode in both languages. These are simulator observations.

The 56 Apple captures replace the older inventory from `2113595`. Forty PNGs changed, in booking, calendar, chat, feed and grades. The other 16 acquired current capture metadata. All 196 image digests, dimensions, source revisions, themes and locales matched the [seven input sets](#five-refreshed-galleries-29-december-2026). The project tool reported zero stale, zero missing and no remaining targets at `01d31f7` with the reviewed files imported. The generated index did not change. This closes UADS-UI-105 for these rendered inputs.

[Apple guest run 52445011848](https://github.com/Xarber/school-manager/actions/runs/52445011848/job/162237068210) on `480b71d` used Xcode 27.1. Both the iPhone 17 and iPad A16 recorded a passing `testReopenLocalLesson` and a successful execution receipt. Background return, cold reopen, confirmed removal, recovery, rapid edit and a final cold launch passed on both. The check does not inspect the app switcher's stored snapshot or a physical device. No failing run was counted as a pass.

### Development website and recovery at 033503b

SM-02, SM-03, SM-41–48 and SM-54–56. The [source checks](https://github.com/Xarber/school-manager/actions/runs/52468625959) passed for `033503b71df74da17cbc01da654ec12f8358fce8`. Against `b92291c`, changed-line and changed-branch coverage was 91.71% and 86.43% in the app, 90.10% and 81.41% in the API. These figures describe changed code in the measured modules.

The [Linux browser job](https://github.com/Xarber/school-manager/actions/runs/52469242443) installed and reopened the PWA offline, then exercised the final export in 74 tests. Those included legacy verification with the old lesson URL, X-Center ID account details, two-role media access, a mixed photo and document viewer, voice playback, a school album after an interrupted receipt, priority bookings and revocation, navigation after a personal edit, and keyboard and accessibility checks. The site included byte-identical copies of all 84 reviewed desktop and web captures.

On the Mac, a second Chrome check used the **two actual website archives** in the isolated school lab with local server fixtures. It ran `344c2e2 → 033503b` and `033503b → 344c2e2` in separate profiles. For each, the first tab opened a lesson editor with unsaved text, the second checked for updates and confirmed the switch, then the first saved offline. The lesson remained visible after reload under the target revision. Both directions passed. This was an isolated rollback rehearsal, without moving the live alias back. See the [operator record](OPERATIONS.md#exam-bookings-and-the-development-website-at-033503b) for the actual shared API switch, sign-in checks and development alias. Hearing the media counter spoken by a screen reader and using a real institutional mailbox or camera remain separate checks.

### Development build 226 on 29 December 2026

[Hosted run 52469235119](https://github.com/Xarber/school-manager/actions/runs/52469235119) used `033503b71df74da17cbc01da654ec12f8358fce8`, version 1.1.0, development, OTA disabled. All four jobs passed. Rechecked the archive digests, inner checksums, identifiers, native platforms and embedded data separately on the Mac. Both Apple package jobs discovered the modules and installed 158 pods. Each Apple file included all 56 matching images. Each Android archive matched all 56 decoded Android images. Both Android packages used the same Expo **test** certificate. Its legacy algorithm warning is recorded here. No production key was used. The Android bundles included arm64-v8a, armeabi-v7a, x86 and x86_64. The device IPA was unsigned. The signed simulator app and universal APK ran the three-step tour, Back and guest reopen offline.

| Format | Actions artifact | Bytes | File SHA-256 |
| --- | --- | ---: | --- |
| ipa | 18122609052 | 39,988,622 | `d9463d556f7621711dbba8d1abf2813b6ba9aabe02984a78806cdf86f21958af` |
| simulator | 18124087685 | 42,628,464 | `a1245b253f9df6faf4c3624b47e95b6b911510ff0baa6048d933cbec20b21350` |
| apk | 18124651973 | 256,176,596 | `8924660bd77e96ba88d7dd56f7cbdc7e3604f422f1dea26dc19c8c7f949f243b` |
| aab | 18124617951 | 190,034,696 | `8ab026ee3bfdc85b0411978054589ab5e4a109a6a990ecde9eeb32e7ba5d2c33` |
| Local IPA | External SSD | 42,771,213 | `2f2c46c055dde5421bc86e8f94a21151849922b021a99fe6154e6d5eb0dce344` |

The separate Xcode 27.1 device archive on the external SSD passed on the fifth attempt. Temporary writes for the asset compiler and nested Swift compilation had prevented an archive. The owner allowed temporary system compiler files. The project copy, build tools, archives, dependency caches and working directories remained on the external volume. The Apple module dependency was compiled for iOS arm64 with the same toolchain. The final archive command returned success at 07:38:11 UTC despite intermediate Swift diagnostics mentioning exit code 0. The independent ZIP and native validators, build number, commit, channel, OTA flag, bundle, all 56 images, unsigned status, iPhoneOS, ARM64 and deployment target 16.4 passed. Retain the reference until the replacement passes. Deliver only the final locally built IPA to iCloud.

**Android 16, ARM emulator on the SSD.** Updated 155 to 226 without clearing data. The offline Geometry subject, Triangles lesson, grade target and study session survived. Created Music in Registry, deleted it and restarted. The first restore was cancelled and the next succeeded. Both subjects remained accessible. The system calendar editor again exited with its missing activity. The file fallback opened the emulator's only receiver, the Bluetooth confirmation. Cancel returned to Calendar without starting a transfer. Import into another calendar app remains untested. The launcher saved a private assignment and a study session with 15% progress to the correct lists. Cancelling edits returned to the journal and the original calendar day.

| Emulator scenario | Frames past deadline | Median of tab medians | Median to swap | Highest sampled PSS |
| --- | ---: | ---: | ---: | ---: |
| 155, accelerated | 52 of 289 | 20.31 ms | 6.03 ms | 122.93 MiB |
| 226, during compilation | 17 of 350 | 17.62 ms | 5.42 ms | 124.20 MiB |
| 226, after compilation | 5 of 386 | 17.05 ms | 4.07 ms | 134.30 MiB |

Each series used 12 transitions across Home, Calendar, Profile and Registry with the same offline guest. After compilation the largest transition p95 was 41.82 ms. The median of the swap-to-completion intervals was 13.43 ms. Three process starts reached first display after 1263, 884 and 1381 ms with the old lesson still present. Host load varied. Physical GPU performance and the change attributable to code remain unmeasured. UADS-QA-104 remains above its 16.7 ms target.

**Two regressions.** Opening Overview directly kept the activity resumed and exposed the live school screen. Returning to Registry after saving a study session also reopened the old form. These prevent treating this build as the final development package. No beta, store or stable release was made.

### Two regressions from build 226

SM-49. On the offline Android 16 AVD, `KEYCODE_APP_SWITCH` transferred focus to the Recents consumer without pausing School Manager. The same task remained resumed and its contents were readable in two samples several seconds apart. The new card check in `d68e81d` rejected that build with “Visible content in Recents”. It accepted the saved card after Home. During setup the isolated lab's PATH omitted Node. The rerun used the existing Node 24 binary. Seven lock and snapshot checks, 52 controller checks and lint passed. The new native behavior still requires a replacement binary.

SM-51. After a successful launcher save on 226, returning from Search to Registry showed the submitted title again. A new homework shortcut opened at the previous scroll offset. Chrome against the actual 033503b export reproduced the stale creation link. A socket restriction prevented the first Chrome launch. The rerun used the normal browser process with an isolated SSD profile and protected user folders. The new assertion timed out on `/registry/planner?add=session&from=shortcut`, while the ordinary sheet test passed. `ef2ce2e` resets the originating screen only after saving, and keys each list by its destination. The installed Router 58.1.2 types require `undefined` for clearing these route parameters. Type checking, lint and 19 related tests passed after that correction. Recheck the new export and the native launchers.

### Album keyboard focus, 29 December 2026

SM-54 and SM-62. The [browser export at 600c575](https://github.com/Xarber/school-manager/actions/runs/52477321504) passed the 74 original scenarios, including shortcut return paths, both album positions and a lost upload receipt. The desktop and web jobs captured 84 images with exactly the same pixels as their previous versions.

An additional check in Chrome on the Mac used the actual `033503b` export, a synthetic class and two photos separated by a text file. The accessibility tree contains the inline position and a separate modal position. Only the modal position changes when using the arrow keys there. The dialog exposed its modal state, but at the last photo focus stayed on the body even after 500 ms. Tab went to Close and Escape returned to the opener. New regression assertions reproduced the loss of focus in both the chat and school album.

`6dbee0e` keeps a web button mounted with its disabled state exposed to assistive technology, suppresses activation when unavailable and takes it out of the tab order. The native control still uses the platform pressable or the existing chat button. The 28 media, refresh and translation tests, TypeScript and targeted lint passed. The browser cases now also check focus, repeated presses and reopening after Escape. Run them on a new export before marking SM-62 verified. A browser accessibility tree does not verify physical screen reader speech.

### Playback after the last capture, 30 December 2026

SM-63. The [source checks for 1cbb2b8](https://github.com/Xarber/school-manager/actions/runs/52479807632) passed. The preceding [iOS gallery for 600c575](https://github.com/Xarber/school-manager/actions/runs/52477321253) produced 28 files on each simulator. The iPhone and iPad both reported “playing voice” before failing about ten seconds later. The error referred to the last study capture. No media receipt was written, so these captures are ineligible. A slow decoder is plausible. The old report cannot establish the exact cause.

The isolated capture client now waits up to 60 seconds for the sample to load, then separately checks up to 20 seconds of playback. It still requires a playhead of at least 100 ms within the one-second clip, a 128 × 72 video frame and cleanup. The probe reports named media failures without printing file paths. The 180-second host inactivity and 480-second total limits still apply. The test uses installed Expo Audio 58.0.12 and Expo Video 58.0.14. It does not record or upload any media.

A simulated 30-second load failed on the old check. The new check passed the delayed start, indefinite load, video load error, stopped playhead and wrong-size frame tests. All 47 focused app tests and 52 Python controller tests passed, as did type checking and targeted lint. Simulator, emulator and package results are separate.

## Full-screen album images on 30 December 2026

SM-41, SM-42, SM-54, SM-62 and SM-64. The [first browser job](https://github.com/Xarber/school-manager/actions/runs/52713081975) at `f3bdfdb` passed PWA installation and 74 tests. All 56 browser and 28 [desktop](https://github.com/Xarber/school-manager/actions/runs/52713082617) images matched their previous pixels. The two album tests checked the caption, keyboard and request order, but an attached image was sufficient.

On macOS, the exported app passed four focused launcher and album checks. Keyboard navigation, modal focus and the position announcements worked at 320 × 568, 667 × 320 and 1440 × 820. One resize produced a scroll-region accessibility warning that cleared by the following frame. A separate layout check exposed a blank viewer. Both 120 × 80 test images decoded. Their actual boxes were 390 × 0 and 667 × 0 after layout. Both strengthened browser tests failed on this export. The React Native Web 0.21.4 scroll snap wrapper stretched, while its child relied on the image to size itself. The full-screen page now fills that wrapper. The inline file row and native sizing remain unchanged.

A temporary sizing experiment in the isolated lab kept the right picture on screen through 36 immediate resize and arrow-key changes. Type checking, targeted lint and 29 media and device-lock checks passed. Require the new export to paint the expected blue or gold pixel, including after rotation. The earlier capture runs remain diagnostic evidence only.

The [browser run at `1610407`](https://github.com/Xarber/school-manager/actions/runs/52717427039) passed the chat PNG and rotation checks. The school library painted `#115eb0` for an original `#115daf`. The first test incorrectly expected a source PNG after `localMedia.web.ts` had encoded a JPEG. The revised test requires every rendered RGBA channel to match the decoded file exactly. It separately checks against the original solid-color fixture, allowing at most three levels per RGB channel only for library JPEGs. Files still require an exact source match. Twelve library checks passed in the temporary layout experiment. Require both the chat and school fixture on the unmodified new export.

## Pixel emulator startup on 30 December 2026

SM-65. In [52713081462](https://github.com/Xarber/school-manager/actions/runs/52713081462/job/163139882757) the Android phone passed its picker step. Audio advanced to 173 ms and video to 112 ms with a decoded 128 × 72 frame. On the tablet, `emulator -accel-check` reported usable KVM at 08:50:50 UTC. The emulator process then reported missing permission on `/dev/kvm` at 08:50:52, before the app was installed. The log does not identify which operation changed access.

`scripts/check-android-acceleration.sh` is limited to GitHub-hosted Linux jobs. The [runtime device rule](https://manpages.ubuntu.com/manpages/noble/man7/udev.7.html) names only the runner's numeric UID and the KVM device. It reapplies that UID's read/write ACL on add and change. A [targeted change event](https://manpages.ubuntu.com/manpages/noble/man8/udevadm.8.html), access check and acceleration probe precede each Android launch. No world-writable device, persistent system rule or change to a developer machine is needed.

Bash syntax, all 54 controller tests, five source tests and actionlint 1.7.12 passed. Checks include rejecting a self-hosted runner and macOS, and applying the guard to all five hosted Android launch steps. Actual device access and both picker runs need hosted evidence.

The [first full app check](https://github.com/Xarber/school-manager/actions/runs/52716438021/job/163151163202) rejected the workflow because `device-previews.test.cjs` still required the inline command. The existing assertion now checks all five launch paths, the user-specific ACL, the device filter, the acceleration check and the absence of broader device permissions. Removed a duplicate Python wiring test and retained the environment guards. All 26 app preview and packaging tests and 53 controller tests passed locally after the change.

## Priority changes while students book on 30 December 2026

SM-07, SM-21, SM-48 and SM-55. At `f3bdfdb`, 31 focused queue, booking, record access and feed tests passed on loopback. A separate local experiment used the priority-only fixture in `server/db/bookingBurst.test.js`. All 32 simulated students requested distinct seats at the same time. After the first schedule read began, the teacher removed every fourth student from the eligibility list. The harness delayed every schedule read and write. It checked the teacher's final roster and every response.

| Added delay per schedule operation | Schedule reads / writes | Accepted | No access | 95th percentile |
| --- | --- | --- | --- | --- |
| 75 ms | 2 / 1 | 24 | 8 | 240 ms |
| 300 ms | 2 / 1 | 24 | 8 | 926 ms |

Both trials met the 1,500 ms target. The eight withdrawn seats stayed vacant. Each affected request received 404. Accepted students could see their own identifier and anonymous occupancy, with no classmate identifiers, priority list or draw candidates. Counts exclude the teacher's final inspection. These are simulated storage delays. No live class or production student was involved.

The [source workflow](https://github.com/Xarber/school-manager/actions/runs/52712699538) passed on the same revision. The downloaded reports matched their artifact digests. Relative to `b92291c`, measured changed-line and changed-branch coverage was 91.71% and 86.43% in the app, 90.10% and 81.41% on the server.

### Navigating during an album resize on 30 December 2026

SM-66. In the exported web app at `d6ee192`, quickly alternating between phone and desktop sizes and pressing an arrow key could return to the blue photo after the gold photo was selected. The mismatch persisted for at least 640 ms. In one trace, after expanding from 320 to 1,440 px, the browser reported a 1,440 px viewport, a 1,440 px scroll area and offset zero before the new page widths took effect. Two pages of 1,440 px should occupy 2,880 px.

The new component test reproduced the incorrect selection and then passed with the size check. It includes a late measurement, a shrinking window, a valid swipe in both directions and fractional widths. All 30 media and privacy tests, targeted lint and TypeScript passed on the Mac. The browser test adds simultaneous resize and keyboard input, horizontal scrolling and exact download order. A single run could also pass on the older export, so the component test covers the actual event sequence deterministically.

### Android text size and drafts on 30 December 2026

SM-67. On the external Android 16 ARM emulator, verified the installed build 226 APK digest. The offline guest reopened the existing Geometry lesson and private homework. Developer Options rendered all seven dark sample previews. The grade example averaged 8.17/10 with a target of 8.5, which required a single 9.5 or two 9s. The archive action reached the system's only sharing target, Bluetooth. Cancelled without sharing or enabling it. Clear previews and switching tabs returned to ordinary Settings.

At 175% text, the replayed tour allowed scrolling to Continue, Back and the last step in landscape. Rotation preserved the step. Returning to portrait and choosing Done reopened Settings. Changing Android's text size during replay or with an unsaved personal homework title instead returned to Home. Both event traces showed `wm_relaunch_resume_activity` with flag `40000000`, followed by `wm_on_create_called` in the same process. No saved record was lost.

Checked the [Android lifecycle](https://developer.android.com/guide/topics/resources/runtime-changes), [font scale flag](https://developer.android.com/guide/topics/manifest/activity-element), [React Native dimensions](https://reactnative.dev/docs/usewindowdimensions) and the installed React Native 0.88.2 defaults. The installed framework has `enableFontScaleChangesUpdatingLayout` enabled. Its Android host updates display metrics and requests layout on scale changes.

The installed Expo template test preserves every pre-existing activity flag across two applications of the plugin. Expo introspection initially hit a write restriction in the alternate icon generator. With the same dependencies and reviewed configuration on the external volume, Expo reported one font scale flag, four aliases and resize-on-keyboard. The Android guest controller now changes text size after entering a lesson, checks the field and the changed layout, restores the emulator setting even on failure, then checks the typed title again. All 54 controller tests passed. Recheck on the guest build and the standalone app.

For a same-day baseline, 12 tab switches on the offline ARM emulator took a median of 17.23 ms across transition medians. 16 of 371 frames missed their deadlines. The median time to swap was 3.85 ms. Three first displays took 1,744, 1,064 and 3,085 ms. These measurements apply only to build 226.

### Keyboard focus on the album on 30 December 2026

SM-64, SM-66 and SM-68. All 74 [browser flows](https://github.com/Xarber/school-manager/actions/runs/52723667988) passed on `ed414d5`. On the same export in Chrome on the Mac, a second exercise checked 36 fast changes, 48 JPEG resizes and 12 each from Files and the photo library. Six simulated touch swipes and six horizontal wheel movements kept the visible color, position and caption together. With eight pictures and long captions, all 15 forward and return positions matched. Only the active photo was requested.

One supplemental accessibility scan during a size change flagged the full-screen horizontal scroller as unreachable from the keyboard. Four follow-up scans passed but the scroller had no explicit tab stop. A new keyboard test failed to find a named region on the old export. The viewer now gives the album a focus target and reuses the translated position. Require Tab from Close photo, retained focus while changing photos, both navigation directions, a touch scroll and Escape to the opener.

### Measuring Android text changes on 30 December 2026

SM-67. The [first guest job at b537d6a](https://github.com/Xarber/school-manager/actions/runs/52726969066) restored Geometry after a restart. It could still find the lesson title after increasing the system text size. The input bounds did not change across four observations. That alone cannot distinguish a fixed-height field from an out-of-date layout.

A separate check on the Android 16 ARM emulator with build 226 reproduced the old return to Home. On opening a fresh lesson editor, the title label and typed field measured 54 and 126 pixels high at 100%, then 87 and 148 pixels at 175%. The test restored the original size. The updated guest check requires the actual typed title and visible label in one frame, growth of both heights and restoration of both heights. It reports a separate Home and return measurement on failure. Scrolling and a successful return alone cannot pass this check. All 55 Python controller tests and 27 preview and lock tests passed. The hosted check is still required.

### Browser and desktop regression checks on 30 December 2026

SM-23, SM-51, SM-54, SM-62, SM-64, SM-66 and SM-68. The [source run](https://github.com/Xarber/school-manager/actions/runs/52726585213) for `b537d6a` passed 340 app and 130 server tests. The two verified coverage reports against `b92291c` measured 91.71% of changed lines and 86.41% of changed branches in the app, and 90.10% and 81.41% on the server.

The [Linux browser job](https://github.com/Xarber/school-manager/actions/runs/52726969032) launched Chrome in standalone mode twice and passed offline navigation and all 74 browser checks. The mobile onboarding and guest entry sample had a largest contentful paint of 640 ms, a layout shift score of 0.0024 and an interaction to next paint of 56 ms. These are lab observations. The [desktop job](https://github.com/Xarber/school-manager/actions/runs/52726969489) captured 28 WebKit views.

In Chrome on the Mac the same export passed these additional checks with isolated data.

- Four regressions covered shortcuts, returning to the editor from the journal and calendar, mixed attachments and the school album after an interrupted save. The Italian tour worked at 320 × 590 and 659 × 298. Deleting and restoring an offline subject survived reloads. Desktop layout and replay from Settings passed.
- Two temporary measurement scripts initially found no scroller. They were searching only for `div` elements after the viewer gained a named region. Selecting the accessible region fixed the probes without modifying the app or any measurements. All 36 resize and navigation sequences selected the expected picture. Screen pixels matched 48 resize checks, 12 chat samples, 12 library samples, six horizontal wheel gestures and six simulated touch swipes. The eight-photo album passed all 15 forward and return positions.
- Tab, Space, arrows, Escape, modal focus and the accessibility tree distinguished photo numbers from attachment numbers. Browsing did not open the intervening document. Caption contrast measured 17.61:1 in dark mode and 21:1 in light mode. The sampled dark control focus ring measured 14.94:1. VoiceOver and TalkBack speech still need real device checks.

### Picker and playback checks on 30 December 2026

SM-41, SM-42, SM-63 and SM-65. The [Android previews](https://github.com/Xarber/school-manager/actions/runs/52726969184) on `b537d6a` started both API 35 emulators on the same runner. The Pixel 7 and Pixel Tablet both kept the composer and reply actions above the keyboard and accepted a draft and reply with a mention. Picker cancellation, retry, confirmation, rotation, foreground return and launcher changes passed on both. The phone recorded audio at 163 ms and video at 114 ms. The tablet recorded 154 and 105 ms respectively. Both decoded the 128 × 72 sample frame.

The [earlier Apple preview](https://github.com/Xarber/school-manager/actions/runs/52717427009) on `1610407` passed the separate loading and playback test on iOS 26.5. Both simulators completed all captures and verified alternate icon selection. The iPhone recorded audio and video at 163 and 114 ms and the iPad at 166 and 115 ms. The iPad took 529.6 seconds to boot.

### Android editor measurements on 30 December 2026

SM-67. The [API 35 test at b50469b](https://github.com/Xarber/school-manager/actions/runs/52731908892) confirmed that the lesson title survived. On switching to 1.75, the label and input stayed at 54 and 126 pixels, even after switching away and returning. The controller restored the original system setting. By comparison, a newly opened editor in build 226 on Android 16 measured 87 and 148 pixels at 1.75. That older build lost the in-progress draft when the activity restarted.

The next candidate requests layout on the React surface after forwarding a font change to Expo. Nine template, lock and preview tests passed locally. This is a proposed fix pending the same runtime test. The tests still require a larger label and input, the unsaved title and the original dimensions on return.

A separate comparison on the SSD Android 16 emulator used six swipes in each settings screen. Android Settings missed 9 deadlines in 325 frames and School Manager 226 missed 12 in 392. Both recorded a median of 16.98 ms. Repeating the planner sample gave 15 misses in 383 frames and 16.98 ms. These measurements do not establish the 16.7 ms target or physical performance.

### Sample class and desktop changes on 30 December 2026

SM-69, SM-70, SM-72. Source checks covered the 4B session, selections, calendar ordering, invalid subjects, completion, timetable slots and capacity, reservation moves, cancellation, conversation separation, reset and read-only fixtures. Sixteen focused cases passed including the template and Handoff checks. TypeScript and targeted lint passed. The history check at `9134b8d` found 24 localized changes.

With writes restricted to the external test area the first full run could not write Handoff fixtures or Expo's generated icon types into the source dependencies. `9b60dca` now uses the configured temporary directory for the fixtures. The rerun passed 343 of 344 tests. The Metro cache identity test passed separately on the SSD where Expo could generate its icon types. Require a clean run in the hosted checkout before starting capture work.

The standalone package checks now reopen the empty guest class, mark one sample assignment complete and open the sample a second time without restarting the process. Both visits must start at zero of two. All 55 preview controller tests passed. Swift parsing of the simulator test passed with the SSD toolchain. These checks cover test code only until the retained APK and simulator app run.

### Focusing the iPad composer on 30 December 2026

The [Apple capture job](https://github.com/Xarber/school-manager/actions/runs/52726969641) for `b537d6a` produced both image sets. On iOS 26.5, the iPhone audio and video playheads reached 149 and 112 ms and iPad reached 157 and 114 ms. Both decoded the 128 × 72 frame. iPhone passed the composer, reply and alternate icon checks. On iPad the software keyboard did not appear within 20 seconds. The failure image showed the empty Italian composer and the initial status with no keyboard. The reason the tap did not focus it is unknown.

The simulator check now activates the app only when necessary. A second focus gesture is logged and allowed only before typing when the composer is reachable in the foreground and both UIKit and the app still report no keyboard. Typing, Send, Post, button geometry, the reply mention and UIKit icon readback remain mandatory. No production composer change. The SSD toolchain parsed the updated Swift test.

### Trying the sample class on 30 December 2026

SM-44, SM-62, SM-65, SM-67 and SM-69–74. At `b3cc82a`, [source quality](https://github.com/Xarber/school-manager/actions/runs/52737261463) passed with 91.77% of changed app lines and 86.48% of changed branches. The corresponding server figures were 90.10% and 81.41%. The [web run](https://github.com/Xarber/school-manager/actions/runs/52738127802) passed all 76 cases. In its lab the largest content paint took 960 ms, interaction to next paint took 72 ms, layout shift was 0.0030 and initial compressed JavaScript was 1,228,017 bytes. These are isolated samples.

- Chrome 159 on the Mac loaded the same downloaded export with isolated storage. An Italian phone opened the tour, changed orientation, created, removed and restored a subject. Offline restart, replay and the desktop menu passed. Album gestures, keyboard and endpoint navigation, the selected image on resize, eight photos and the JPEG and attachment pixel checks passed.
- Sample class checks covered the two languages and both modes. Across 51 views at 320 × 568, 667 × 320, 839 × 455, 840 × 480 and 1060 × 500, axe reported no violations and the horizontal boundary checks passed. Contrast and accessible names still require manual review. The 56 browser screenshots had matching pixels and dimensions. Dedicated captures of the new route showed a crowded desktop menu and a line break before the class number in Italian.
- A signed-in synthetic student created a sample subject, sent a practice chat and posted to the demo feed. Closing and reentering cleared the work and draft, preserved the profile and left no practice text in network requests or Web Storage. A mouse worked, but Space on the checkbox did nothing. React Native Web 0.21.4 handles Space for the button role only. `7d7b327` uses the ordinary click path for checkboxes and radio choices and skips repeated, modified, composing and disabled presses. `a06b0d0` uses the existing rows for the desktop menu. Type checking and lint passed.
- The [Android gallery](https://github.com/Xarber/school-manager/actions/runs/52738127099) passed picker lifecycles, focus, chat and post entry, alternate launchers and playback on both emulators. The Pixel 7 measured 170 ms audio and 106 ms video, the tablet 175 ms and 115 ms. Both decoded the 128 × 72 frame.
- The [guest job](https://github.com/Xarber/school-manager/actions/runs/52738128044) restored the deleted subject but still saw heights of 54 and 126 px at 1.75, even after resuming. `b3b66d1` refreshes the activity metrics before measuring. The disposable test-only build compares the requested, activity and React surface font scales with the pixel values of 16sp in Android and React Native. This probe records no screen or input contents. The same test still requires both views to resize and revert while retaining the unsaved title.
- GitHub [cancelled the Apple run](https://github.com/Xarber/school-manager/actions/runs/52738127120) before allocating a hosted Mac. Its annotation reported ARM runner capacity. No Apple check ran. The updated sources passed 34 focused app tests, 56 emulator and simulator controller tests and the localized release history check. Device and browser verification of these follow-up changes is pending.

### Source dependency checks on 30 December 2026

SM-75. [Source quality at 5d9d0b8](https://github.com/Xarber/school-manager/actions/runs/52741866886) passed 347 app and 130 server cases. App changed-line and branch coverage was 91.82% and 86.57%. The server measured 90.10% and 81.41%. The [Linux check](https://github.com/Xarber/school-manager/actions/runs/52742280611) passed two Rust tests and captured 28 WebKit images. Four moderate audit findings still required follow-up.

[Dependency update](SECURITY.md#browser-and-build-dependency-patches-on-30-december-2026) `1db8e6e` was evaluated on macOS, Node 24.14.0, npm 11.9.0. The external test install used `npm ci --ignore-scripts`. Both the project and the iOS workspace matched all 972 versions and integrity records. Each passed all three build tooling tests. The project passed TypeScript, targeted lint and the Expo version check. The initial dry run tried to refresh npm's generated lock cache outside the scratch profile. Allowing writes just in the existing client dependency tree resolved it. The previous coverage report survived the install byte for byte. Only dependency checks were run in the Apple workspace.

[Hosted source checks at 94abcdb](https://github.com/Xarber/school-manager/actions/runs/52743267573) passed 348 app and 130 server tests. Changed lines and branches reached 91.82% and 86.55% in the app, 90.10% and 81.41% on the server. The app audit returned zero findings. One moderate server finding affected only lint dependencies. Compared with a clean install of the original lock, the server patch changed exactly three of 423 dependency records, all development tools. Two SSD installs verified the original package contents and the three replacements. Both audits, server lint and 130 server tests passed locally after the change.

SM-74. [The keyboard regression](https://github.com/Xarber/school-manager/actions/runs/52742280415) passed with all 77 browser tests at 5d9d0b8. The same export in macOS Chrome let a signed-in test student switch choices with the keyboard and return to the original account. No practice records appeared in network requests or Web Storage. Checked the agenda and compact menu at 1280 × 828 in English and 320 × 568 in Italian. The next export must use the patched app lock.

### Android surface measurement on 30 December 2026

SM-67. The [guest test at 5d9d0b8](https://github.com/Xarber/school-manager/actions/runs/52742280449) kept the unsaved lesson, but its label and input stayed at 54 and 126 px. The requested scale, activity and React surface all read 1.75. Both Android and React Native measured 16 sp as 66.9375 px. In React Native 0.88.2, `RootShadowNode::clone` marks the root dirty on a constraint change and `layoutIfNeeded` can skip a clean root. The follow-up asks for an intrinsic height within the window before normal layout. The measurement probe runs only in the isolated guest job. It reports a sixth number for the focused field’s font in pixels, with zero meaning no focused editor. It never reads the text. All 29 app template and preview tests and 56 Python controller tests passed. Verify an actual size change and restoration before accepting the fix.

SM-65. Both [Android profiles](https://github.com/Xarber/school-manager/actions/runs/52742280429) reported usable KVM and passed picker cancel, retry, confirmation, rotation, foreground return and launcher changes. SM-73. GitHub assigned no host to [xcode-27](https://github.com/Xarber/school-manager/actions/runs/52742280506) after failing to assign [macos-26](https://github.com/Xarber/school-manager/actions/runs/52738127120). Neither ran the simulator. The next request uses the existing Intel runner option.

### Class 4B and the web gallery on 30 December 2026

SM-62, SM-69, SM-70, SM-72, SM-74 and SM-75. [Source checks](https://github.com/Xarber/school-manager/actions/runs/52745330545) at `ff718d2f1c3782a4020026b1f3ef0fd2145e961e` passed 348 app and 130 server tests, contract checks and both audits with zero findings. Changed lines and branches reached 91.82% and 86.55% for the app and 90.10% and 81.41% for the server. [Hosted Chrome](https://github.com/Xarber/school-manager/actions/runs/52745872908) passed standalone desktop installation, offline navigation and all 77 browser tests. In the mobile guest startup test LCP was 648 ms, INP 40 ms, CLS 0.0030 and initial JavaScript 1,228,866 gzip bytes. These are lab observations.

On the same export in Chrome 159 on macOS, with temporary SSD profiles and synthetic records only, the following checks ran.

- Tested 51 layout and axe states, including 320 × 568, 667 × 320, both sides of the 840 px breakpoint, and a short desktop. No horizontal overflow or automated violations. Reviewed 21 of these states in detail in Italian dark and English light. Of the checks axe left for review, 171 active text samples had computed contrast of at least 5.27 to 1. The 24 flagged accessible names belonged to labeled icon controls without competing visible text. Screen reader speech and complete WCAG conformance remain unverified.
- A signed-in fixture regained its original profile and sent no practice content. A separate two-tab test kept an unfinished lesson while opening class 4B offline 108 times, alternating between sent and unsent sample chats. No write request, saved sample or shared draft appeared. After collection the page held 388 DOM nodes and 275 event listeners at each 12-visit checkpoint. The JS heap rose from 20.36 to 21.86 MiB between the first and last samples. Long-term memory growth remains unmeasured.
- Verified keyboard selection, homework completion, offline subject creation, restore after deletion, demo reset, oral booking, short and wide layouts, appearance settings, Italian onboarding in both orientations, replay and the four launcher, journal and media regressions. For photo navigation, the selected image matched 48 painted checks, six wheel movements, six touch swipes, 36 simultaneous changes of size and selection, and a second set of 24 painted checks. The eight-photo viewer preserved selection and control states over 15 positions. Caption contrast reached 17.61 to 1 in dark and 21 to 1 in light. Keyboard focus and arrows measured 14.94 to 1 on the sampled background.

### Android label and input sizes on 30 December 2026

SM-67. In the [Android 15 guest test](https://github.com/Xarber/school-manager/actions/runs/52745871926) at `ff718d2f1c3782a4020026b1f3ef0fd2145e961e`, the draft survived the change to 1.75. Both Android and React Native measured 16 sp as 66.9375 pixels. The focused editor already used 67 px text, but the label and field stayed at 54 and 126 px tall. Forcing a surface measurement did not fix the line boxes.

Replaced that extra layout pass with [measured style changes](EXPERIENCE.md). The first resolver test caught a platform mismatch. Metro selected the generic .ts export before the Android .tsx file. Both now use .tsx, and the test checks Android, iOS and web resolution. The 68 focused tests, TypeScript and uncached ESLint passed. Local Expo lint tried to use the restricted Mac cache, so ESLint ran with its cache location on the SSD. In the earlier full run 350 of 351 tests passed. The alternate icon generator tried to write inside the Mac install. Its test passed on the matching SSD install. The live Android regression and clean hosted suite remain required.

At the same revision, the [desktop run](https://github.com/Xarber/school-manager/actions/runs/52745871985) passed both Rust tests and [both Android profiles](https://github.com/Xarber/school-manager/actions/runs/52745872155) completed capture, picker and attachment checks with acceleration. No pixels changed across the 140 compared desktop, browser and Android images. These are comparison results. Regenerate the sets after the shared import changes.

### Live text sizing and class recovery on 30 December 2026

SM-19, SM-23, SM-67 and SM-75. [Clean source checks](https://github.com/Xarber/school-manager/actions/runs/52752230724) on `4e2a504881a8924b4920438f20476d6a2b008d4a` passed both installs, the contracts, type and lint checks, and both dependency audits with zero reported findings. The checked coverage files used the configured baseline `b92291c`.

| Project | Tests passed | Changed lines | Changed branches |
| --- | ---: | ---: | ---: |
| app | 352 | 91.85% | 86.64% |
| server | 130 | 90.10% | 81.41% |

[Android 15 guest](https://github.com/Xarber/school-manager/actions/runs/52752702100). With a half-written lesson open, the system text preference went from 1.0 to 1.75 and back. The label grew from 54 to 87 pixels, the field from 126 to 150 pixels. Both returned to their original size. The typed title survived. The same run exercised first launch, deleting a subject from Registry, restoring it after a cold start, using the time picker, saving and reopening a lesson.

Performance is a separate result. On this software-rendered runner, the four frame medians ranged from 98.61 to 150.66 ms. Android reported 229 of 242 frames late. Peak sampled PSS was 150.12 MiB. UADS-QA-104 remains open.

### Apple accessibility startup on 30 December 2026

SM-63, SM-73 and SM-76. In [the Intel comparison](https://github.com/Xarber/school-manager/actions/runs/52745872184) at `ff718d2f1c3782a4020026b1f3ef0fd2145e961e`, Xcode 26.6 (17F113) used iOS 26.5. The iPhone 17 and iPad A16 each saved 28 images. JPEG readback and cleanup passed for 260,546 and 163,976 bytes. The two devices decoded the video frame and advanced the audio and video playheads by 128 and 128 ms, then 163 and 113 ms. Neither result proves audible playback.

Both UI runners then failed to initialize with “Timed out waiting for AX loaded notification”. The two isolated failure screens showed the message field with no text entered. The icon step had not started. No keyboard or icon result is recorded for either device. The underlying reason for the startup delay is unknown.

A failing controller test reproduced the missing recovery. The new [bounded startup check](RELEASES.md) passed four focused tests, the complete 57-test device suite and five source checks. Replaying both diagnostic texts with simulated exit statuses rejected 14 conflicting messages, all unexpected statuses and both missing pass receipts. Only a sole startup failure before testing can retry. A second failure stays visible. Hosted Apple checks already running at `4e2a504` use the previous controller.

### Which iPad editor lost the title field?

SM-77, 30 December 2026. [Apple silicon guest run](https://github.com/Xarber/school-manager/actions/runs/52764012259) at `4e2a504881a8924b4920438f20476d6a2b008d4a`. The iPhone 17 completed the full test in 190.475 s. The iPad A16 started the case and reported a missing Title after 165.008 s. The saved frame showed SpringBoard after the test. It does not identify the form or establish whether School Manager exited during use. Opening a lesson and opening homework used the same field lookup and failure line.

The guest test now passes the action into the field helper, [waits for the native control](https://developer.apple.com/documentation/xcuiautomation/xcuielement/wait(for:toequal:timeout:)) before scrolling and checks the field's location is tappable before entering text. A failure records the foreground state or the isolated form's field and button labels before teardown. It never logs field values or repeats the Add action. The checks for every typed character, confirmation, restoration and rapid editing still apply. Three controller tests passed locally. The revised Swift test requires a hosted simulator run.

### Assistant actions and simulator status on 30 December 2026

SM-79. Fourteen activities and assistant tests passed on Node 24, including stale, malformed, private and route-injection requests. The installed Expo 58 iOS project and Android Gradle templates accepted the plugin transformations twice in memory. The resulting Xcode project parsed and contained one source and both localized catalogs. The manifest kept the existing service and added one permission-protected service. Checked all four action IDs, distinct PendingIntent request codes and the Italian translations. TypeScript and targeted lint passed. Generated metadata, Siri invocation, Android dispatch and an approved Gemini account remain separate native checks.

[Earlier Apple preview](https://github.com/Xarber/school-manager/actions/runs/52756999872) at `4e2a504` captured both sets of 28 images. iPad passed the composer, reply and alternate-icon checks. On iPhone the media check passed, but XCTest observed the app already stopped before the first keyboard interaction. The diagnostic showed the home screen. That observation does not identify why the app stopped. Preserve the failure and run on Apple silicon after the new feature batch.

### Class post isolation on 30 December 2026

[Hosted checks at a3b7700](https://github.com/Xarber/school-manager/actions/runs/52779906347) passed for the initial class feed. The additional isolated Node 24 checks in `chatMedia.test.js` and `managed.test.js` passed 26 tests. They cover separate collections, teacher removal, revoked access, an archived class, missing reply targets and cleanup after moderation during upload. The app's `chat-media`, `chat-refresh` and `school` suites passed 42 checks including late receipts and per-tab drafts. Targeted lint passed. The new browser case in `browser-app.test.js` needs the next export. No production post or school record was created or erased.

### Reading an edited title on iPhone

The [30 December guest checks at fd3a65d](https://github.com/Xarber/school-manager/actions/runs/52774341440) passed on iPad. On iPhone the predicate timed out on line 86, but its diagnostic read the exact requested value, “Triangles geometry”. The test stopped before saving. `GuestUITests.swift` now waits for the matching field if needed and checks the actual named field unconditionally. It still types once and requires the same text after saving, termination and reopening. The Apple command line Swift parser accepted the simulator source under a read-only filesystem policy. Execution on the next hosted phone and tablet is pending.

### Archived class and school removal on 30 December 2026

43 Node 24 tests passed across erasure, management, trash, expiry, media and school enrollment, using in-memory service and file fixtures. They include attempts by a teacher or different administrator, a changed name, stale and expired approval, restore conflicts, 17 private replies across pages, family link isolation, retained personal copies, interrupted file storage and retry. TypeScript and targeted lint passed. No live erasure, device test or deployment was performed. Keep the feature gated until the shared server is ready.

### Shared submissions at the 40 percent checkpoint

On 30 December, 35 Node 24 tests in `app/tests/record-hooks.test.cjs` and `app/tests/sync.test.cjs` passed on the changes in `63de60c`. They cover a disconnected lesson, repeat presses, a transient class creation failure, a restart, user and server isolation, cancellation and a missing receipt. TypeScript and targeted lint passed before the final two hook tests and browser test edits. A fresh export is still needed for the browser checks. The [preceding hosted quality run](https://github.com/Xarber/school-manager/actions/runs/52796331139) passed at `e25684a`.

The managed queue uses a separate submission entry per UUID. The original owner and server must still match. Creation uses the existing `/add` operation and mutation ID. A successful response needs a nonempty record ID. Account Overview shows pending work and allows cancellation. Existing edits keep their revision-based flow. Chat and post endpoints are reserved in the transport. Their composers are not connected to the queue yet. Scheduled bookings, selected or priority-only audiences and media require a live connection in this revision.

### Pending messages and media on 1 January 2027

SM-82, UADS-DATA-012, UADS-SEC-021 and UADS-QA-023. The 70 existing sync, chat media, record, managed hook and cross-tab checks passed. Five new cases in `app/tests/pending-media.test.cjs` exercise the real queue with isolated storage, including a moved native app container, partial writes, missing parts, an interrupted cleanup, lost response, two owners using the same ID and a stale send callback. TypeScript and targeted lint passed. The browser cases in `browser-app.test.js` cover retry, cancellation during a disconnect and a restarted album upload. These require the next export. Device persistence, native file selection and actual delivery remain separate checks.

### Notice decisions on 1 January 2027

SM-82, UADS-DATA-012 and UADS-SEC-043. The managed server suite passed 16 tests including two concurrent submissions, the prior client route, a changed decision, stale version, different student and filtered reply details. Eight managed app hook tests passed including a mismatched receipt and queue refresh after cancellation. TypeScript and targeted lint passed. The mobile browser scenario changes a fictional school trip after an offline answer. It is pending the next export.

### Provisional exam requests on 1 January 2027

SM-82, UADS-DATA-012, UADS-SEC-043 and UADS-QA-003. The isolated API passed 39 managed classroom, booking burst, booking policy and class creation checks. They include 32 simultaneous seat requests, an earlier cancellation retried after a new booking, a last-seat race, restricted exams and a changed lesson. The app passed 32 sync, exam roster, register, sample class and managed hook tests. TypeScript and targeted lint passed. The added disconnect and last-seat browser case requires the next export.

### Offline library submissions on 1 January 2027

SM-82, SM-85, UADS-SEC-043 and UADS-DATA-012. The isolated API ran 24 tests across schools, media, hosting and erasure. Checked the separate document flag with legacy uploads disabled, teacher access, filenames with accents, rejected mismatched types, idempotent retry, deletion and denial of re-publication. The app ran 40 tests across pending media, managed hooks, sync and school helpers. The browser storage adapter simulated a restart and an incomplete receipt, retained a single file with its original ID, then released its bytes on confirmation. Class links retained subject and revision. Cross-scope requests and URLs containing passwords were rejected. App type checking and focused lint passed.

The exported browser suite now interrupts a real file response and disconnects the editor before adding a subject link. Execution and native document picker checks are pending. No user files or production writes were involved.

### Delayed register writes on 1 January 2027

SM-82, UADS-SEC-043 and UADS-DATA-012. The managed server, exam eligibility and erasure suites passed 30 checks. New fixtures exercise simultaneous duplicate grades, changed scales, stale revisions, wrong students, removal from class, mixed occupied and empty attendance cells, access control, private reports and compatibility with earlier requests. The app passed 58 managed hook, register, queue, attachment and record tests, including wrong acknowledgments, missing network, restart, account change, revocation and cancellation. App type checks and focused lint passed. Added browser scenarios for offline publication and concurrent attendance edits, pending a fresh export.

### School calendar retry on 1 January 2027

SM-82, UADS-DATA-012 and UADS-SEC-043. All 40 isolated school, class, media and erasure tests passed, including concurrent submissions, two calendar clients, feed consistency, archived items and role changes. The first fixture used the display term for withdrawing school publishing rights. The existing member API correctly rejected it. The fixture now uses the established remove action. All 73 selected app checks passed, including service errors, prior receipts and queue conflict handling. Type checks and focused lint passed. The browser case now disconnects during calendar editing and checks the published feed on reconnect. Exported browser and device tests remain pending.

### Review material for a grade, 1 January 2027

SM-86. The study, agenda, register and managed hook suites passed 29 checks on the Mac. They cover separate classes with identical subjects, missing scales, a mismatched assessment reference, restricted or personal records, explicit links, repeated passages, long text and preservation of existing edits. App TypeScript and targeted lint passed. The classroom browser scenario follows a grade into the editor and checks the linked source. Its run is still pending.

### Classes shared with the previous app, 1 January 2027

SM-85 and UADS-SEC-043. An isolated MongoDB 8.2.1 instance on the external drive reproduced a stale bookmark after a teacher lost access. The old account response still named the class even though the lesson endpoint denied access. The corrected lookup passed that test and the full migration, trash, erasure, managed classroom and school suites (54 checks). Targeted lint passed. Both clients hide archived classes, restoration preserves bookmarks, and an import retry leaves the retired ID unavailable. The mixed-class case checks the offline selection, duplicate IDs, temporary provider errors and a maximum of four simultaneous roster lookups per request. No real accounts or classes were changed in these tests.

### Opening class posts together, 1 January 2027

SM-48, SM-80 and SM-85. The new class feed initially missed both the request queue and the waiting-page rule. Three targeted tests failed before the change. All 34 feed queue, record fetch, burst and chat media checks then passed, as did focused server lint.

In the SDK fixture with a simulated 125 ms storage delay, 40 simultaneous readers made 89 reads for Posts alone. Those were 40 principals, 40 sessions, six roster reads and three pages. Splitting the same group between Posts and Chat added three distinct chat pages for 92 reads. Last completion took 11.075 s and 11.525 s respectively on the virtual clock. These figures describe a simulated burst with empty pages. The fixture did not send traffic to the live service.

### Development release notes and archive controls, 1 January 2027

SM-79 through SM-86. The 1.1 development draft keeps three highlights. Its 30 changes resolve to real commits and have English and Italian text and icons. Release history and release data checks passed against the five existing history entries. The update, release, first-visit and assistant suites passed 23 tests. Type checking and focused lint passed for the archive controls. The isolated administrator browser check now exercises cancelling the final question, leaving review, reopening a blank confirmation and returning to the archive. This is a test of the unpublished app.

### Guide images from the browser lab

To capture the guide examples, set `SCHOOL_GUIDE_CAPTURE` to an absolute, empty, writable directory outside the checkout for one `npm run test:web` in `app`. Use the same `SCHOOL_EXPORT` and browser configuration as the ordinary browser suite. The optional helper only runs at twelve named checkpoints on `https://school.test`. It waits for fonts, checks viewport width and writes a new PNG at CSS resolution. It refuses to overwrite an existing file. Normal test runs save no images.

The school examples include the verified list, the unknown-domain warning, the empty six-digit field, the badge before generation and the scanner before a camera permission request. Keep these calls ahead of code entry and camera access. Use only the isolated mail and school fixtures.

Inspect the images before adding any to the [development notes](DEVLOG.md). Record the export revision, date, viewport, fixture and browser there. The examples demonstrate individual interactions. The onboarding gallery has its own manifest and separate native capture requirements.

### Shared API and client compatibility, 1 January 2027

At `7bf740a`, [source CI](https://github.com/Xarber/school-manager/actions/runs/53077818711) passed 373 client and 145 API tests with clean dependency audits. Against `b92291c`, measured changed-line and changed-branch coverage was 92.35% and 87.50% on the client and 90.71% and 82.73% on the server. Both reports were checked against the workflow artifact hashes and revision. The earlier account view and the managed account view now use the same roster read. The focused set covered archiving, restoring, import and membership changes. See [production checks and recovery](OPERATIONS.md#shared-classroom-api-at-7bf740a). The signed-in browser retained the prior web build during this check. Published native binaries and physical security keys were outside this test.

### Android plugin resolution

On 1 January 2027, [Android captures](https://github.com/Xarber/school-manager/actions/runs/53079572615) and [guest recovery](https://github.com/Xarber/school-manager/actions/runs/53079572417) at `26c3bc1` failed while resolving the classpath for KSP 2.2.10-2.0.2. Gradle reported that the app buildscript defined no repositories. The configuration added in `241da01` now follows the installed expo-updates 58.0.25 buildscript and declares Maven Central for plugin resolution.

The regression failed on the old generator. All four assistant checks passed with the correction against Expo's actual Android template, including a second prebuild and upgrading an existing generated block. Focused lint passed. No plugin versions or runtime dependencies changed. Verify compilation and the generated assistant metadata separately.

### Refreshing a directory after removal

The [1 January browser run](https://github.com/Xarber/school-manager/actions/runs/53079572354) passed 83 cases. In the archived class case the fixture reached an empty list after confirmation, then the test could not distinguish the role and directory buttons. Administration now says **Refresh list** or **Aggiorna elenco**. The test waits for a successful second class directory response and checks both the returned data and the refreshed view. Type checking and focused lint passed. Run the full browser case against the new export. This test uses an isolated administrator and disposable class.

### Android assistant description

Both the [capture run](https://github.com/Xarber/school-manager/actions/runs/53080416501) and [guest run](https://github.com/Xarber/school-manager/actions/runs/53080416665) at `4895b87` reached the KSP task. Android resource linking then stopped at `@xml/app_metadata`. The plugin now writes the application resource separately from the generated service. Five assistant tests and focused lint passed. The new test follows the manifest reference with Expo's XML reader, resolves English and Italian text, repeats generation and checks that unrelated XML survives a conflict. Packaging and assistant discovery are distinct checks.

### Opening shared feeds during a school rush

SM-48 and SM-88, 1 January 2027. Run `node --test scripts/feed-load.test.js` in `server` with both workspaces installed. The app timer, admission queue, storage scheduler and real SDK run against a simulated clock and an in-memory provider. No traffic goes to the live service. Each run represents five minutes of one-page reads, including separate school membership checks and periodic calendar reads. It cannot predict latency on a real network or with long histories.

The original fixed refresh interval left 644 of 4,100 simulated readers without a page across 40 trials. Slowing all successful readers based on elapsed time alone broke the existing 40- and 64-student throughput checks. Limiting the change to a full queue preserved both checks. A stricter repeat caught a shared request at 25,456 ms. A reader could borrow a longer deadline after its own membership lookup. A regression now checks that only this reader expires and that a single fetch still serves everyone else.

With the correction, all 4,100 first pages arrived within 134,950 ms across the 40 trials. The four repeatable random sequences cover groups of 64 to 128, mixed and single feeds, and simulated provider delays of 75 to 300 ms. There were 65,319 storage reads and 3,606 unsuccessful attempts, down from 83,486 reads and 6,097 unsuccessful attempts (including client timeouts) in the initial comparison. All 6,000 homework lookups succeeded and the 95th percentile stayed under 750 ms in every trial. This is a recovery exercise. A wait of over two minutes can still occur at saturation.

The separate 40 and 64 student cases retained 600 and 672 successful reads respectively. Both 128-student cases with a 300 ms delay served everyone by 126,900 ms with a homework 95th percentile of 599 ms. All 41 focused server and load checks passed. The app tests cover manual refresh, suspension, page cursors, refusal parsing and ordinary retry timing.

The 55 focused app tests, TypeScript and focused lint passed. The [source checks](https://github.com/Xarber/school-manager/actions/runs/53081939951) at `825d004` cover the directory label and Android description. After `317c1e2`, the release data and history checks verified 31 localized details with three highlights. All 25 first-visit, release, update and assistant checks passed. These checks do not establish native installation or a successful live rollout.

### Restoring a guest lesson alongside newer homework

SM-77, 1 January 2027. On the [first run at 26c3bc1](https://github.com/Xarber/school-manager/actions/runs/53079572642), iPhone reached the confirmation for the deleted lesson. The check for “Nothing to restore.” timed out after the tap (line 70). That assertion stopped the run before it looked for the lesson on Home. The log cannot establish whether the confirmation moved, storage failed or XCTest missed a refresh.

A new storage test repeats the actual order, including two restarts. It deletes Triangles, adds Angles to the same subject, restores Triangles and checks the change notification, both records, the original lesson contents and an empty bin immediately and on a fresh read. All 31 storage and record-hook tests passed. The first test compared arrays from different JavaScript contexts by prototype. The final assertion checks both lists have zero entries.

In the simulator, the test brings a partly obscured confirmation above the bottom tabs, taps once, checks that the prompt closes and inspects the final list snapshot. It requires the empty message, disappearance of Restore and both records on Home. If the empty message is missing the failure now includes the preceding guest labels and whether Home contained the restored lesson. The complete edit and third restart still follow. The Swift test passed a type check against the SSD's simulator SDK. All 57 Python preview controller tests passed. These checks do not substitute for running the new test on iPhone and iPad.

### Empty replies, concurrent tabs and offline detail screens

SM-82, SM-89 and SM-90. On 1 January 2027 the [browser export at 264b2a4](https://github.com/Xarber/school-manager/actions/runs/53085051208) passed the existing 84 checks. Additional Chrome 159 checks on macOS used an isolated class and a 390 × 844 viewport. Two signed-in tabs saved different messages while disconnected. Reloading one offline showed both copies. Reconnecting produced two successful requests and two different published IDs, with both visible in each tab.

A fresh reply failed on the first press of **Add**. Its button moved from (15, 230) to (249, 185) on blur and stayed closed. A second press or typing first worked. With text entered first, two described pictures kept their order. Removing the parent before reconnect produced HTTP 409 instead of a stray post. Cancelling removed the local blobs. Neither path wrote to class chat.

`5488c45` separates expansion on focus from the placement of Add. The browser suite now starts with pictures and checks both delivery outcomes and the two-tab case. It also checks for a single queue status while offline. `414d3ac` scopes the booking status to the current exam and verifies the administrator title. The study guide scrolls to the saved passage before capture. Type checking, targeted lint, JavaScript syntax, 67 focused checks and 10 release and first-visit checks passed. The new browser cases require a fresh export.

A separate check of the previous export found a second heading inside the administrator page. Its text could accidentally satisfy a page-title check. The first heading must now be **Administration**, and it must occur once. The section underneath says **Choose a list**. Targeted type checking, lint and syntax checks passed after this change.

### Browser and Android comparison on 30 December 2026

At `4e2a504881a8924b4920438f20476d6a2b008d4a` the [desktop](https://github.com/Xarber/school-manager/actions/runs/52756999917), [web](https://github.com/Xarber/school-manager/actions/runs/52756999950) and [Android](https://github.com/Xarber/school-manager/actions/runs/52757000389) checks completed. All 140 reviewed images from those five profiles matched the previous pixels. Both Rust tests passed. The desktop PWA installation and offline reopen passed, as did 77 browser tests with no skips. The mobile browser sample measured LCP 688 ms, INP 40 ms, CLS 0.0031 rounded up and 1,229,037 bytes of compressed entry JavaScript.

Both Android 15 emulators passed picker cancellation, retry, confirmation, rotation, resume and launcher changes. JPEG readback and cleanup covered 143,290 and 73,408 bytes. Both decoded the 128 × 72 video frame. Audio and video advanced 184 and 116 ms on the phone and 177 and 113 ms on the tablet. These figures measure playback progress.

The extra Mac Chrome pass on the same hosted export examined 41 guest views and 51 states for accessibility and horizontal overflow. The automated checks were supplemented by 30 foreground and background samples with a minimum measured contrast of 5.43 to 1. Two windows reopened the offline demo 108 times with a draft open in the other window. The signed-in fixture retained its own profile. No practice message or demo class was sent to the server. These results belong to the earlier revision. The next export exercises the shared outbox, Posts and archive controls as well.

### Android assistant and guest checks on 1 January 2027

At `264b2a49e5605a2475609fcb90b6cbe48917ae6a`, [both Android 15 devices](https://github.com/Xarber/school-manager/actions/runs/53085051632) compiled and launched after the KSP and application description corrections. Picker cancellation, retry, confirmation, rotation, resuming and launcher changes passed on both. JPEG readback and cleanup covered 143,290 and 73,408 bytes. The players decoded a 128 × 72 frame and advanced 183 and 114 ms on the phone and 178 and 115 ms on the tablet. The [guest workflow](https://github.com/Xarber/school-manager/actions/runs/53085051316) also compiled, recovered offline work and measured the unchanged draft's text at 67 and 42 pixels after changing the system text size. This establishes that the processor and resources work in the two preview builds. Assistant invocation on an eligible physical device remains unverified.

### Keeping Create within reach on iPhone

SM-91. The [guest workflow at 264b2a4](https://github.com/Xarber/school-manager/actions/runs/53085549269/job/164384987456) reached the test and failed at line 184 after 96.181 seconds. XCTest reported an invalid activation point on **Create** while polling for hittability. This happened before the bin checks. The output did not identify which of three creation forms was active or prove the keyboard caused the failure.

All three fields and the title editor are single-line React Native 0.88.2 inputs without a submit handler. Return ends editing. The iOS test now presses Return, checks that the keyboard has gone, reads back the full field, verifies the enabled button, logs the form and taps once. This follows Apple's [tap](https://developer.apple.com/documentation/xcuiautomation/xcuielement/tap()) behavior for offscreen controls instead of requiring a valid [hit point](https://developer.apple.com/documentation/xcuiautomation/xcuielement/ishittable) before scrolling. The saved item must still appear. The same test covers deletion, the empty bin, restoration alongside newer homework, a subsequent edit and three cold starts. Swift type checking against the installed iOS Simulator SDK on the SSD and all 57 controller and five source checks passed locally. The simulator workflow is the behavioral check.

### Restoring work below the fold on iPad

SM-92. In the [same guest run](https://github.com/Xarber/school-manager/actions/runs/53085549269/job/164384987456) iPad A16 reached **Restore** after 207.668 seconds. The failure on line 184 matched the iPhone's **Create** failure. Both queries asked XCTest to compute a hit point. No text entry was involved on the iPad at that point. Both diagnostic images showed the Home Screen after teardown, so the exact button position is unknown.

The action helper waits for an enabled button and logs its frame in the isolated guest test. It leaves ordinary scrolling to XCTest. For a destructive action and its confirmation, it scrolls past the bottom tabs if needed and finds the replacement button after the warning appears. Each button is pressed once. The empty bin and the restored lesson alongside the newer homework are independent assertions. The combined test compiled in the local Swift type check. All 57 device controller and five source checks passed. The iPad and iPhone runs check the real UI separately.

The [separate media preview on iOS 26.5](https://github.com/Xarber/school-manager/actions/runs/53085051240) at `264b2a4` passed. The iPhone 17 launch and retry both timed out but the app supplied a fresh 28-image manifest and completed all subsequent checks. The iPad A16 also supplied 28 captures. The devices converted 260,597 and 164,074 bytes of JPEG data and cleaned up. Both decoded the 128 × 72 video frame. The audio and video playheads advanced by 165 and 114 ms on iPhone, 135 and 114 ms on iPad. Sending, the Italian reply field, keyboard clearance and alternate icon readback passed on both. The new composer needs another set of captures.

### Additional classroom load trials

SM-88. On 1 January 2027 the unchanged simulation from `f2b1454` exercised 96 further five-minute runs with the production feed scheduler at `ec17c2a`. These used the SDK fixture and a virtual clock. No live school or X-Center service received the load. All 10,432 simulated readers got a page and all 14,400 homework reads completed. A busy room can still take over two minutes to show the last reader a first page. The 25-second bound applies to each request, including the time it waits for storage, rather than the whole sequence of retries.

| Readers | Simulated storage delay | Feed | Last first page | Longest successful read | Worst homework p95 |
| ---: | ---: | --- | ---: | ---: | ---: |
| 76 | 125 ms | Posts | 110.269 s | 20.225 s | 399 ms |
| 96 | 250 ms | Mixed | 127.745 s | 23.250 s | 549 ms |
| 104 | 250 ms | Chat | 127.700 s | 22.572 s | 549 ms |
| 120 | 275 ms | School | 134.058 s | 23.250 s | 574 ms |
| 128 | 300 ms | Mixed | 128.008 s | 23.270 s | 599 ms |
| 128 | 300 ms | School | 132.445 s | 23.250 s | 599 ms |

Use `observe` in [the load harness](../server/scripts/feed-load.test.js) with 150 homework checks per run. For each row set `i` from 1 through 16, initialize `randomSource(7601 + 131 * i)` and skip the first `90 + i` values before passing the generator to the client. The per-reader overlap and membership checks remained active.

### Class replies and offline delivery on 1 January 2027

SM-72, SM-80–82, SM-86 and SM-89–90. [Web run 53088660651](https://github.com/Xarber/school-manager/actions/runs/53088660651) at `f2b1454f4ba52e3a00b551b77373fd35895fb3aa` passed all 87 browser tests. In that run the initial JavaScript was 1,246,207 gzip bytes. LCP was 784 ms, INP 72 ms and CLS 0.0030. The offline installation used 18 requests. These are lab measurements.

- The two class members kept distinct chat and post drafts. A reply referenced its parent. After teacher moderation the original text was hidden and private notices were still separate.
- A missed connection kept two ordered photos with the linked class post. The server accepted a reply once or returned 409 if the parent had since been removed. Chat stayed empty. Two browser tabs sent two different messages after an offline reload and produced two deliveries.
- An offline time request yielded to a student who had already booked the last seat. The study guide added a related lesson to existing notes, preserving the student's text. Removal required an archive, the name and a final confirmation. Only disposable classes were removed.
- In the [Android run](https://github.com/Xarber/school-manager/actions/runs/53088660812) both phone and tablet passed attachment reads, picker cancellation, retry, confirmation, rotation, resume, launcher changes and keyboard checks. Audio and video advanced on both. Both Android sets, both web sets and [desktop](https://github.com/Xarber/school-manager/actions/runs/53088660765) matched the previous 140 images pixel for pixel.

On macOS, Chrome 159.0.8154.113 and Playwright Core 1.66.1 passed the seven [guide scenarios](DEVLOG.md#browser-examples) using the same web artifact and a disposable service. Repeated the attachment check with a mouse and simulated touch, for class and school posts, before and after typing, at widths of 320, 359, 360, 390, 736 (landscape) and 1366 px. All 48 attempts opened one tray with the first press, kept the draft and fit within the page. These checks reproduce the lost first click on the earlier export.

In light and dark modes the five signed-in guide workflows passed the accessibility checks. A separate inspection of 106 visible text samples per theme found a lowest contrast ratio of 5.44 in light mode and 6.56 in dark mode. This comparison used computed foreground and ancestor backgrounds. It excluded icons, images, translucent layers, disabled controls and occluded content. The flagged name comparisons were labeled icon actions. This does not establish full accessibility or screen-reader support.

### Room for translated desktop tabs

SM-70 and SM-93. At 1060 × 500 on the same export, doubling just the text in the sidebar clipped 10 pixels from **Calendario**. The English **Appearance** label reached past its row. The new browser case failed with `Calendario was cut off`. A temporary style comparison in Chrome tested a fixed expansion and a bounded flexible column. The latter kept the original 232 px width at normal size and let all seven labels fit up to double size. It passed the isolated check in both languages. `435fa01` implements the bounded column and the regression test. TypeScript, focused lint, and seven locale and release checks passed. Check the built version separately.

### Old and new clients sharing a queue

SM-82 and SM-94. In a disposable Chrome 159 profile on macOS, sign in as the sample teacher at `033503b` and leave the account sheet open. Activate the `f2b1454` web update in a second tab. Create a class offline there. Close the second tab, reconnect, choose **Sync now** in the old tab and then reload it. The original browser test observed one POST to `/api/classes/update` returning 400. The new app then had no created class. No live account or API was used.

Two tests failed before correcting the stored key. TypeScript, focused lint and all 99 tests across sync, tab storage, media, managed records, personal work and study passed after the change. The album test also confirms that reading an older entry alone does not write storage. A separate comparison loaded the two Git revisions of `data/outbox.ts` with `tests/load.cjs`. For each of three server and owner combinations the queue held five creations beside five edits. Before the fix the old module attempted 15 creations. After the fix it handled only its 15 edits and left all 15 creations for the updated client, each on its correct add route. Retest the two built exports before changing the development alias.

### Two versions open at once, 1 January 2027

SM-70, SM-82, SM-93 and SM-94. [Source checks](https://github.com/Xarber/school-manager/actions/runs/53091641808) for `6b9c29d5e304e61f23893e3e238fae232f359581` passed 382 app and 147 server tests. Changed lines and branches against `b92291c` measured 92.37% and 87.63% on the app, 90.76% and 82.80% on the server. Both dependency audits returned no findings.

The [web preview](https://github.com/Xarber/school-manager/actions/runs/53092095378) passed 88 browser tests, including subject removal and recovery, timetable priority and offline delivery. The initial JavaScript was 1,246,531 bytes gzipped. The lab recorded LCP of 572 ms, INP of 48 ms and CLS of 0.0030. The offline shell used 18 requests.

A separate Chrome 159 profile on macOS ran the earlier two-tab procedure with `033503b` and the downloaded preview. The old tab submitted nothing. After reload the new app made one request to `/api/classes/add`, received 200 and showed one new class. An extra sync added nothing. Two tabs with separate messages also recovered after an offline reload. Two linked photos arrived in order when the parent existed and waited for review after the parent was removed. A teacher used the cached subject, notice, lesson and homework forms. Both the teacher and a class member saw exactly one new record of each type. All records and sign-ins were fixtures.

At 1060 × 500 the sidebar was 232 px wide at normal size and 272 px with text alone at 150% and 200%. All seven labels fit in both languages and both themes. The lowest calculated contrast using text colors and sampled backgrounds from the running app was 5.41 to 1 in light mode and 8.89 to 1 in dark mode across 84 samples. Enter opened all five tabs and Appearance. Moving between 1059 and 1060 px kept the same route. The seven [guide screenshots](DEVLOG.md#browser-examples) matched the new captures exactly. The first click or tap opened the attachment menu once in all 48 class and school cases across six widths. Both empty and filled editors kept their contents.

### Returning to a lesson on both Apple simulators

SM-73, SM-77 and SM-91. The [guest workflow](https://github.com/Xarber/school-manager/actions/runs/53088660331) on `f2b1454` used Xcode 27.1. The iPhone 17 and iPad A16 both completed `testReopenLocalLesson`, in 209.867 s and 197.282 s respectively. The test reopens the lesson, checks the edited title, removes and restores work, and verifies the newer homework is still there.

The [media and keyboard run](https://github.com/Xarber/school-manager/actions/runs/53088661424) on iOS 27.2 completed on both simulators. Each produced 28 captures, decoded the video frame and advanced the audio and video playheads by 143 and 115 ms. The JPEG conversions yielded 260,478 bytes on iPhone and 164,152 on iPad. Both cleaned up, kept Send and Post reachable with the keyboard open and read the selected icon back. These results cover the simulator previews, independently of the final development packages.

### Busy classrooms in a running browser

SM-48 and SM-88. The built client at `6b9c29d` ran in three visible Chrome 159 pages using separate sample sessions on the same isolated API. To repeat the check, record the wall time of each room's outgoing `chat/messages` requests. On the first successful responses for chat and school, include `slowPolling: true`. For class posts, return a single 503 with `code: "STORAGE_BUSY"` and the same hint. Allow subsequent reads to complete normally. This injects a response in the test browser. It sends no production traffic.

The first refresh took 120.017 s in class chat and 120.005 s in the school feed. Both kept a typed draft. The class posts tab displayed the busy message without the private response details, retried after 101.338 s and loaded the class page. The next interval on each page was between 15.010 and 15.015 s. All three kept working without a manual refresh. These observations measure the time between requests, including the intentional wait, and say nothing about live response latency.

### Android phone and tablet on the new gallery

SM-19, SM-42 and SM-63. The [Android run](https://github.com/Xarber/school-manager/actions/runs/53092095285) used a Pixel 7 and Pixel Tablet emulator on API 35 at `6b9c29d`. Both finished picker cancellation, retry, confirmation, rotation, background return and launcher changes. Both created 28 captures, kept the mention in a school reply, and accepted a message with the keyboard open. Invia cleared the keyboard by 21 px on the phone and 16 px on the tablet. Pubblica cleared it by 712 and 142 px.

The JPEG checks converted 143,290 and 73,408 bytes and cleaned up the temporary files. Both devices decoded a 128 × 72 frame. The audio and video playheads moved 193 and 112 ms on the phone and 170 and 125 ms on the tablet. The standalone device package is a separate check.

### Development rollout checks on 1 January 2027

At 05:28 UTC the landing page's release selector read the public repository and identified one compatible stable release, 1.0.5. The Android and iOS download headers matched the respective 200,815,689 and 36,565,197 bytes. The release metadata digests matched the previously recorded files. The [AltSource](https://github.com/Xarber/school-manager/releases/download/0.0/apps.json) matched the iOS file, build 1, minimum iOS 16.4 and seven privacy entries. The repository and AltDirect answered. Both README links decoded correctly, and the two banner images on the existing development site matched the project files. This checked links and metadata without installing a package or changing distribution.

The shared API on `ec17c2a` reported no error, fatal or critical application logs from deployment through 05:29 UTC. From 03:53 to 05:28 UTC the highest of 20 five-minute memory samples was 91.04 MiB against a 512 MiB limit. Render supplied no HTTP count or latency samples for that interval. Live throughput and error rates remain unmeasured.

At 05:34 UTC the public site's index and its three initial scripts matched the stored public client. The first comparison counted lazy chunks as startup files, so the final check reads the script list from the index. All 169 local file digests matched their receipt. All 39 web script files also matched the original hashes and the saved callback deployment.

Running `node --test scripts/ci/previous-client.test.js` in `app` let that unmodified client sign in through an isolated mailbox, open its existing class, reload after a simulated handoff and show the changed lesson and its teacher. The API and vendor trees at `6b9c29d` exactly match deployed commit `ec17c2a`. This trial used local sample identities and no production write.

### School recovery and removal in the browser

1 January 2027, 05:45 UTC. Chromium on macOS ran the `6b9c29d` web export with a disposable school, local mailbox, isolated database and the API's removal switch on. No production record was changed. The first rehearsal clicked Schools on the outgoing Profile page. Waiting for the Administration list chooser makes the two destinations unambiguous.

An administrator entered a school name and left the city blank. The form rejected both a missing domain and an entire email address. A domain alone worked. The administrator did not become a member automatically. A student joined with both proofs. Archiving hid the school and restoring it brought back the same membership. An incorrect name blocked removal. Cancelling the last confirmation made no request to begin. Confirming once started removal once and two batches completed it. A new school could not claim the retired domain. An unrelated class was still accessible.

The permanent test in `scripts/ci/browser-classroom.test.js` repeats the archive, restore, school warning, removal, reserved domain and class checks with the populated sample school. Run the two browser suites with `--test-name-pattern='permanent removal|school admission requires'` against a built site. All three cases passed, including the class warning and school admission tests. ESLint passed on the updated file. Axe left contrast for manual assessment. The badge field outline measured 4.33 to 1 in light mode and 8.05 to 1 in dark mode.

### Apple guest launch on 1 January 2027

SM-77, SM-92 and SM-95. On `2f8126c`, [Xcode 27](https://github.com/Xarber/school-manager/actions/runs/53090439831) started `testReopenLocalLesson` and timed out launching the app on iPhone 17 at `GuestUITests.swift` line 12. The failure image showed the simulator Home Screen with School Manager installed. No guest action had run. This does not establish why the launch timed out. The same test on iPad A16 completed in 304.750 s, including the offscreen Restore action. On both devices the [previous version of the test](#returning-to-a-lesson-on-both-apple-simulators) passed against the same app.

We preserved the failure and the rule against retrying a started test. The next comparison uses an [independent Apple silicon runner](https://github.com/Xarber/school-manager/actions/runs/53096725370) at `2ddb7ea`. This includes the planner changes at `6b9c29d` and keeps the guest assertions from `2f8126c` intact. The [source checks](https://github.com/Xarber/school-manager/actions/runs/53096402391) measured changed line and branch coverage of 92.37% and 87.61% in the app, 90.76% and 82.80% on the server.

### Reading a long class feed and the sample class

SM-44, SM-69, SM-80 and SM-89. Chromium on macOS, web export `6b9c29d`. For the long history, the browser lab supplied six synthetic pages of 40 class posts each, oldest first within each page. At 390 and 1,260 px, the browser fetched offsets 0, 40, 80, 120, 160 and 200 once each. On both layouts a reply to the oldest post returned to the top, focused the editor and retained the draft. The newest item appeared once. No message was sent. This exercises the running client with simulated pages. It measures neither provider latency nor live capacity.

The contrast check covered 64 views. Open the landing page, enter 4B, go offline and open all seven tabs. Repeat in light and dark mode for English at 1,366 and 320 px and Italian at 390 and 1,024 px. For each visible line containing letters, collect its text color, inherited opacity and rectangle. Hide the text fill for one frame and sample the painted background at 15%, 50% and 85% of the line where visible. Check the lowest contrast using the effective foreground. Disabled and hidden controls were excluded. The 1,404 line samples had minima of 5.259 to 1 in light mode and 6.563 to 1 in dark mode. On the isolated administrator path, 128 further lines on school creation, review and the final decision measured at least 6.07 to 1. Icons, keyboard order and screen readers need separate checks.

### Sign-out on a shared browser

SM-96. At `6b9c29d` both new cases in `app/scripts/ci/browser-app.test.js` timed out waiting for the local sign-out warning. The direct page showed only the Close action after losing its session. The account sheet also closed without the warning after a simulated connection failure. The underlying sign-out did disconnect the user. Reusing the same browser storage, the next student could neither view nor send the queued chat. Signing in as the first student delivered one message under the correct name.

The alert now belongs to the screen above the account-specific content. It uses the shared inline alert so it can outlive Account Overview without opening another sheet as the first one closes. The first hook test omitted its sync dependency. With the fixture's real sync adapter supplied, all 30 sign-in and managed hook checks passed, including a failed storage write, changes of account and confirmed revocation. TypeScript and ESLint passed. Repeat both end-to-end cases on the new export.

### A delayed iPhone icon change

SM-24, SM-63, SM-73, SM-97. In [run 53092095390](https://github.com/Xarber/school-manager/actions/runs/53092095390) at `6b9c29d`, the iPhone wrote 28 images and passed the keyboard and media probes. The JPEG conversion produced 260,478 bytes and playheads advanced by 142 and 116 ms. The script reported no system notice during its 20 s lookup. The controller then timed out waiting for the icon readback. Its last progress marker was “waiting for UIKit” and the failure snapshot showed the expected icon confirmation still open. The snapshot cannot tell us when the notice appeared or which accessibility container iOS provided. On iPad the JPEG was 164,152 bytes, playheads advanced by 105 and 115 ms and the icon check passed. The failed job cannot supply a complete gallery.

The simulator test now allows a minute and checks both application and system alerts and sheets. If the prompt has no such container, it requires the icon-change text naming School Manager and a single hittable OK button from the same source. This treats the expected prompt as part of the [Apple UI test flow](https://developer.apple.com/documentation/xctest/handling-ui-interruptions). It never taps the launcher action again. The controller still requires the value read back from UIKit. No production prompt or app icon logic changed.

Xcode 27.1 type-checked the probe on the external SDK. The 57 controller tests, five source tests and 23 appearance, account and return tests passed. Repeat the gallery on both simulators.

### Source checks at b5fd28a

SM-16, SM-60 and SM-96. [GitHub Actions 53097855578](https://github.com/Xarber/school-manager/actions/runs/53097855578) on 1 January 2027 completed both locked dependency installs, the integrity checks, 384 app tests and 147 API tests. Neither dependency audit reported a known vulnerability. The downloadable coverage files matched the run, revision and checksums. Recomputing the totals from their records against `b92291c` gave the following results.

| Changed logic | Lines | Branches |
| --- | --- | --- |
| App, 128 files | 4,035 of 4,367 (92.39%) | 4,499 of 5,133 (87.64%) |
| API, 90 files | 3,785 of 4,170 (90.76%) | 2,826 of 3,413 (82.80%) |
| Sign-out hook, included above | 13 of 13 | 7 of 7 |

The app-wide numbers cover the changed business logic selected in `scripts/coverage.cjs`. They do not measure screen rendering or interactions with device services.

### Sign-out, desktop and Android at b5fd28a

SM-19, SM-42, SM-63, SM-82 and SM-96. On 1 January 2027 the [web export](https://github.com/Xarber/school-manager/actions/runs/53098182866) passed 91 browser cases. Both regressions from `6b9c29d` passed. The warning stayed visible after a failed sign-out in Account Overview and after signing out offline in the account screen. A different student could not see the first student's pending chat. Reopening the original account delivered it once. The class and school archive tests also passed. All writes used disposable records.

The installed web app launched twice in standalone mode. Chromium on loopback measured 772 ms LCP, 88 ms INP, 0.0030 CLS and 1,247,436 bytes of compressed initial JavaScript. These numbers describe the lab, not a student's mobile network. The [desktop job](https://github.com/Xarber/school-manager/actions/runs/53098182876) passed both Rust tests. All 84 desktop, mobile web and desktop web captures were readable in the export and matched the run's image files.

On the Mac, a second isolated Chrome session exercised the same two sign-out paths against the exported files. The test explicitly selected the account language in Settings since a saved preference takes precedence over the browser locale. It checked the single alert, keyboard access, removal of the prior handle and its bounds within each viewport. The extra shared-browser check dismissed the local notice before reopening the account and confirmed exactly one message read by the teacher.

| View | Locale and appearance | Alert size in CSS pixels | Lowest contrast sampled across visible text |
| --- | --- | --- | --- |
| Offline, 320 × 568 | Italian, light | 288 × 92 | 16.83 |
| Offline, 1366 × 768 | English, dark | 708 × 46 | 14.55 |
| Overview request interrupted, 390 × 844 | Italian, dark | 358 × 92 | 7.77 |
| Overview request interrupted, 1194 × 690 | English, light | 490 × 46 | 5.41 |

All twelve sampled lines of the warning itself had contrast 21 to 1. Samples compare text colors with the rendered background under the same line. This does not cover every screen or replace a screen reader check.

The [Android 15 phone and tablet](https://github.com/Xarber/school-manager/actions/runs/53098182725) completed picker cancellation, retry, confirmation, rotation, return to foreground and launcher changes. The Italian Send action cleared the open keyboard by 21 and 16 pixels respectively. The school reply retained its mention while typing. The tests read native attachments, converted images and cleared temporary files. Audio and video advanced by 157 and 116 ms on the phone and 165 and 108 ms on the tablet. Both decoded the 128 × 72 frame. Each emulator produced 28 captures. The 56 decoded images matched their earlier versions in dimensions and pixels.

### Language on the first sign-in

SM-98, 1 January 2027. In an Italian Chrome profile the login buttons were Italian but the first account form after sign-in reopened in English. A new account inherited the old MongoDB default. The new appearance regression reproduced `en` in place of `system`, then found that an older client's theme-only save reset an explicit `it` to `en`.

Only the initial preference write for a new X-Center ID user changes. Existing private records win on retry. The legacy schema and sign-in exchange are unchanged. The partial-update path carries the saved language forward under the same owner and revision check. No language is inferred from identity, email or school.

All 31 appearance, migration, account and SDK tests and lint of the four edited files passed. The existing OTP scenario imported an explicit Italian preference and retained it on retry. The original published browser client kept its session and class after the isolated handoff. Using the `b5fd28a` export and the updated service locally, all four sign-out cases above passed again without touching Language first. Five more fresh browser contexts followed one disposable account from an Italian device to an English one, then selected Italian, English and System in turn. Each subsequent view respected the previous choice. No live account preferences changed.

### API rollback rehearsal at 54014c5

The only changed runtime modules in `server/` between `ec17c2a` and `54014c5` were `db/principals.js` and `db/routes/privateAccount.js`. An isolated loopback Express test loaded the two exact versions from Git, with the same test containers and storage helpers. It enrolled one synthetic account on each revision, selected Italian on the updated service, signed back into the previous one, rejected a stale update with HTTP 409, saved a theme there and reopened the new service. Both accounts kept the same user and record IDs, accent, theme and language with exactly two new revisions each. This checked the rollback against disposable records. The live service remained on [the current deployment](OPERATIONS.md#first-sign-in-language-at-54014c5).

### Apple guest checks with the stricter editor test

SM-76, SM-77, SM-92 and SM-95. On 1 January 2027 the [independent Apple run](https://github.com/Xarber/school-manager/actions/runs/53096725370) at `2ddb7ea` used Xcode 26.6. Both prebuilt tests started once and passed. The iPhone 17 finished in 285.679 seconds and the iPad A16 in 242.448 seconds. Both reopened the guest lesson, read the edited title, removed and restored work and found the new homework. This covers the pre-press change in `2f8126c`. Subsequent account changes affected sign-out. The offline guest editor did not change.

The [earlier launch failure](#apple-guest-launch-on-1-january-2027) remains recorded. It happened inside a started test. The controller limits recovery to a recognized failure before a case starts. Controller tests cover this guard, the hosted run covers the successful flow, and neither result identifies the cause of the earlier timeout.

### iPad container lookup before launch

SM-46, SM-63, SM-97 and SM-99. In [run 53098183206](https://github.com/Xarber/school-manager/actions/runs/53098183206) at `b5fd28a` the iPhone 17 on iOS 27.2 completed the system notice and UIKit readback in addition to the media and capture checks. The iPad A16 booted in 75.8 seconds and the installation command finished. The two attempts to locate the installed application timed out at 60 and 120 seconds. No iPad preview launched, so this run cannot supply both sets. The reason for the simulator delay is unknown.

A failing controller test reproduced both timeouts. The controller now allows one restart only on an initially shut down simulator it has just booted, before starting the app. It verifies the installed application and embedded JavaScript again before proceeding. The tests cover the original device ID, one install, no retry on a device already running, a stalled data directory, a changed app after reboot, repeated failure and preservation of the first failure if cleanup times out. All 59 controller tests and five source checks passed locally. The timeout paths use simulated commands. Check the real simulator receipts separately.

### Development gallery on 1 January 2027

SM-19, SM-24, SM-44, SM-60, SM-63, SM-73, SM-97 and SM-99. The [Apple simulator job](https://github.com/Xarber/school-manager/actions/runs/53103312162) completed both devices at `72a6056c05b88159e8602e2903be909642e4868a` on iOS 27.2. The screenshots use the same rendered app inputs as the [five other sets](#sign-out-desktop-and-android-at-b5fd28a) at `b5fd28a18558c75f17b70c9d748e475790f59f11`. The intervening commits affected the separate server, documentation, compliance evidence and the external test driver. There was no change to the client or vendor files.

| Capture | Run | Images | Changed images | Archive SHA-256 |
| --- | --- | ---: | ---: | --- |
| Desktop WebKit | [53098182876](https://github.com/Xarber/school-manager/actions/runs/53098182876) | 28 | 0 | `61d802679e99b889d485e895c0a9fa72d53685becdea86d21cceaec3d268e13a` |
| Desktop browser | [53098182866](https://github.com/Xarber/school-manager/actions/runs/53098182866) | 28 | 0 | `46e1a64255b084511b4fac4124440cd85256c356634bbd779a6b5f79446dc667` |
| Mobile browser | [53098182866](https://github.com/Xarber/school-manager/actions/runs/53098182866) | 28 | 0 | `f1b8958293939a53adc566f234c79897cdd164333afbb022ef41862801ebf7de` |
| Pixel 7 | [53098182725](https://github.com/Xarber/school-manager/actions/runs/53098182725) | 28 | 0 | `1ba07afa579c30c73165bdc54cb0f57009ff303069348bfd1c70fd98ecb35a5b` |
| Pixel Tablet | [53098182725](https://github.com/Xarber/school-manager/actions/runs/53098182725) | 28 | 0 | `0c2274626a160fd9851cb2a07060628e4c595c59902cacfd3c769a0e7aed9a73` |
| iPhone 17 | [53103312162](https://github.com/Xarber/school-manager/actions/runs/53103312162) | 28 | 28 | `8e43f6eb538a6749a405bf08c96f6fbe32d8d4cec18987ee63007650081c7a99` |
| iPad A16 | [53103312162](https://github.com/Xarber/school-manager/actions/runs/53103312162) | 28 | 28 | `7093f3fdb6bd0aa87727cc7f2a0f3da31591dcdd2476efaaac5956228343b0b9` |

Each set covers seven features in both languages and both appearances. All seven contact sheets were reviewed. The changed image count compares decoded pixels with the previous collection. The 56 Apple captures changed, and all 196 were regenerated with the same dimensions. The release check found zero stale and zero missing items. A separate comparison read each ZIP again, checked its digest, matched the 196 installed source PNGs byte for byte and verified each device, feature, theme, language, version and producing revision in the manifest.

The iPhone and iPad read and converted local pictures of 260,478 and 164,152 bytes respectively, then removed the temporary copies. Audio and video advanced by 130 and 114 ms on iPhone, 136 and 114 ms on iPad. Each decoded a 128 × 72 frame. Both `testConfirmAppearance` cases typed into the chat and school reply fields, checked the visible keyboard against Send and Post, tapped them and acknowledged the icon notice. The external runner read the selected icon back from UIKit. The tests passed in 35.596 and 43.765 seconds respectively. Neither simulator needed the new restart path. The timeout recovery itself is covered by [controller tests](#ipad-container-lookup-before-launch).

The [source workflow](https://github.com/Xarber/school-manager/actions/runs/53102976942) passed at `72a6056`. The app and server comparisons reported 92.39% and 90.76% changed lines and 87.62% and 82.80% changed branches. Packaged tours and physical-device behavior require separate checks.

### Shortcut catalogs in the Apple packages

SM-79 and SM-100. On 1 January the [306 build](https://github.com/Xarber/school-manager/actions/runs/53108737004) used `44d1281`. Its source checks and all 196 capture checks passed. The local Expo prebuild regenerated the native tree. That cleared the generated CocoaPods lock, which stopped the frozen install. The installer also reported two unknown identifiers in the app’s Resources phase. Both Xcode file references existed, but neither pointed through a build file to the target.

The new Expo template checks failed for fresh and previously generated projects. Both now pass, including after CocoaPods drops an invalid entry and after a second prebuild. All six assistant tests and focused lint passed. The Xcode project reader bundled with CocoaPods also resolved both resources in a disposable copy of the exact 306 project after repair. Xcode’s string catalog compiler produced English and Italian shortcut and title tables on the SSD.

The four intentionally incomplete package fixtures used to pass. All 13 native package tests now pass with missing and empty translations rejected. A full packaging repeat is required before delivery. The 306 checks remain diagnostic. The change only affects native resource linking and package inspection. It does not change any screenshot source or the web interface.

### Shortcut compatibility on iOS 16.4

SM-79, SM-100 and SM-101. The [306 simulator archive](https://github.com/Xarber/school-manager/actions/runs/53108737004/artifacts/18390276753) matched its digest. It contained seven intent metadata files and zero shortcut tables. In 307 all 158 installed Apple dependencies on the SSD matched the previous version inventory. The app target then included both catalogs. The Xcode 27.1 device archive failed during shortcut validation because the app supports iOS 16.4 and AppShortcuts.xcstrings requires iOS 17. The [queued 307 package run](https://github.com/Xarber/school-manager/actions/runs/53109340948) was canceled before it assigned any jobs. Its web export was independent.

The three new localization tests failed on 307. All seven assistant tests and focused lint passed with the two localized string tables. The CocoaPods project reader opened a copy of the exact 307 project after incremental conversion. Both configurations still target 16.4, both language groups reach their app files and the four tables passed `plutil -lint`. The plugin uses the same four Swift requests, protects existing translations, and detaches the generated catalogs from Resources without deleting their files. Recheck all names and phrases in the built app.

### Installation checks at 44d1281

In the [Pixel emulator](https://github.com/Xarber/school-manager/actions/runs/53108736822), the installed web app opened from the launcher and showed the guest agenda online and offline. Under [Safari](https://github.com/Xarber/school-manager/actions/runs/53108736929), iPad passed both offline launches. iPhone confirmed its offline files and opened the guest agenda, but XCTest lost the connection to Web.app while requesting a screen snapshot on the first offline launch. The failure image showed the Home Screen with the School icon. The image does not establish why Web.app closed. Repeat on a fresh isolated simulator with the server stopped. No started test is retried in place.

[The 91 browser checks](https://github.com/Xarber/school-manager/actions/runs/53108736637) passed. On the matching interface from `b5fd28a` in isolated Chrome on macOS, manual review of the two permanent removal screens and the class seat calendar found the complete visible action labels and typed name prompts. The two icon glyphs flagged for review corresponded to Previous month and Next month, each with a unique keyboard-focusable control. In both themes all 164 visible text samples passed their size-specific contrast requirement. The lowest ratio was 5.26 to 1. This covers the sampled screens only.

### Android 15 Recents on 1 January 2027

SM-46, SM-49 and SM-103. The [first hosted check](https://github.com/Xarber/school-manager/actions/runs/53108737004/job/164457919758) opened the guest agenda twice on the Pixel 7 emulator but stopped before comparing the preview pixels. On a new isolated Android 15 ARM64 emulator, the same saved APK (306, SHA-256 `4cfc4d9bb5239a3c45511265d6e2a2bf2fb95415c98b3192219b96831986bcc7`) reproduced the missing card. The default launcher labeled the parent task “School Manager” and gave its direct snapshot child an empty description. The initial visible preview ran from x 467 to 1080 on a 1080 px screen. Centering it revealed the full 734 px width.

The controller accepts the label on the snapshot or its direct launcher task. It rejects ambiguous, unrelated and mismatched cards. It compares the visible pixels even at an edge, then centers and checks the full image. Screens from other apps are never used as a fallback. The new controller fixture failed with the earlier selector. All 73 controller and package tests and nine lock tests now pass.

On the same offline Pixel, after resetting the disposable guest fixture, the test completed all three tour steps, reopened Home, checked the live and saved previews, returned to Home each time, changed one sample assignment and verified reset on exit. Both visits left the empty guest class intact. The Android 16 upgrade fixture was separate.

A separate pass deliberately scrolled the launcher back to the right edge after each switch. Both checks saw the 613 px visible section first and took a second reading of the centered card. All four pixel comparisons and both returns to Add subject passed. The emulator was then shut down.

### Development build 312

School Manager 1.1.0, development, `19012cd96d6c6798a22c0b7ed4e77674881968d1`. [Source checks](https://github.com/Xarber/school-manager/actions/runs/53112342241) passed with 386 app tests, 148 server tests and no findings from either dependency audit. Against `b92291c`, measured changed-line and changed-branch coverage was 92.39% and 87.64% for the app, 90.76% and 82.80% for the server. [Development packages](https://github.com/Xarber/school-manager/actions/runs/53112651265) use the same source revision with OTA disabled. This is a testing build.

#### Local unsigned IPA

SM-61, SM-79, SM-100 and SM-101. The physical-device archive compiled with Xcode 27.1 on the external SSD on 1 January 2027. The installer contains the arm64 iPhoneOS executable for `com.xarber.schoolmanager`, build 312, targeting iOS 16.4 or newer. The archive passed the ZIP integrity check. The app is unsigned and needs signing before installation. Its embedded JavaScript contained the 12 expected translated labels and six service markers. The bundle check found none of the four protected configuration values it looked for.

The local IPA and both downloaded Apple packages each contained all 56 matching Apple images, the four compiled intent identifiers and 16 exact English and Italian shortcut titles and phrases. The checks read the compiled resources, including the localized strings in both languages. These checks cover packaging. Running the actions by voice and running on a physical iPhone remain separate checks.

After verifying the hosted builds and local file, copied only `SchoolManager-1.1.0-testing-312-19012cd96d6c-ios-unsigned-local.ipa` to the existing iCloud Downloads/IPAs folder without replacing any files. The destination matched all 42,862,045 bytes and SHA-256 `20ee4bb500aaea0d4c0766c6f266e3c112e52f985b66f18ca891c67caa11707f`. At 08:43 UTC iCloud reported uploaded, with no error or conflict. Removed both temporary compiler links after verifying their identities and targets. The hosted IPA is a separate compilation.

#### Two open versions, offline submissions and accessibility

SM-51, SM-54, SM-62, SM-82 and SM-94. Downloaded the [hosted website archive](https://github.com/Xarber/school-manager/actions/runs/53112650905) to the SSD. Its SHA-256 was `b7ed16829d16384928ca531e4375393e906c31c804f72493c7b3a855d3f204a4`. The two-tab checks passed in both directions between `033503b` and `19012cd` using real exports and disposable data in Chrome on macOS. With the new class waiting locally, the earlier tab made zero class requests. After the update exactly one class was created. Saved a lesson, homework, notice and subject in four cached editors, reloading offline between saves. Reconnecting produced four successful additions. Both the teacher and member saw one of each.

Repeated the launcher, journal, chat album and school album checks on the downloaded client. All four passed, including returning to the editor, keyboard navigation at both ends, interrupted uploads and event edits. An extra check of Chrome’s accessibility tree first stopped because the stand-alone test had omitted a fixture constant. Loading the two jersey colors from the original test fixed the check. In a conversation with two photos and a document in between, the modal exposed a polite photo count out of two in both directions. Escape returned to the attachment count out of three. Moving past the document did not download it. Focus stayed in the modal while it was open.

Reviewed the items axe left for inspection in both appearances. The inconclusive control names were icon glyphs with action labels. With lettering hidden for a background sample, compared the computed foreground against up to three visible positions per text line. Minimum sampled ratios in light and dark were 6.07 and 6.56 on both launcher forms, 5.86 and 8.32 on the two-photo event, and 19.91 in both full-screen viewers. A separate check of the class and school deletion confirmations and seat calendar found no sampled ratio below 5.25. These results cover the tested text and fixtures. They do not measure screen reader speech, every possible user photo or all contrast combinations.

#### Hosted packages and offline startup

[All four jobs](https://github.com/Xarber/school-manager/actions/runs/53112651265) completed successfully on 1 January. Independently checked each downloaded archive against its Actions digest, then checked the enclosed file against its checksum and inspected the binary. The following hashes are for the enclosed files. A separate copy of the four files and a matching checksum list are on the development SSD.

| Format | Actions artifact | Bytes | File SHA-256 |
| --- | --- | ---: | --- |
| Unsigned IPA | 18391836941 | 40,077,074 | `01ab1d9aacb5b6f56c50056634c6f27c58158df25154bf1fbd0f70c1fd27091a` |
| Simulator app ZIP | 18391118181 | 42,724,233 | `c4f6d9b16b287a19189d8d5c32daf56d9590a7dcac96c442766714ab5b17deb9` |
| Universal test APK | 18391437796 | 256,348,315 | `a4d54271c7471598f909aa247976ec8ff5db652c1892a366c22a71acaa47e562` |
| Test AAB | 18391831611 | 190,219,603 | `2e3ef05af5c5eb8e2f707e86df5d6599fdbd09971ea393b3a924797d54d43003` |

Both Android packages contained arm64-v8a, armeabi-v7a, x86 and x86_64, minimum API 24. Both used the same **test** certificate. Its SHA1withRSA warning remains a release limitation. Neither is for a store or an upgrade of a production installation. Both matched all 56 decoded Android gallery images and contained the intended login return, font-size handling and four assistant functions, with the system binding permission on the service. All four files passed the translated label, endpoint and protected value checks described for the local IPA.

The [iPhone simulator](https://github.com/Xarber/school-manager/actions/runs/53112651265/job/164470068405) and [offline Android emulator](https://github.com/Xarber/school-manager/actions/runs/53112651265/job/164470068581) installed the saved packages, exercised the embedded tour including Back, entered the guest agenda, reopened it and checked the sample class without Metro. The Android emulator also checked both live and saved Recents covers. The hosted checks do not install the device IPA or the AAB.

#### Android 16 upgrade and privacy

SM-19, SM-49, SM-67, SM-79 and SM-104. On an isolated offline Pixel 7 emulator (API 36 ARM64, 1080 × 2400, 420 dpi, Apple M4 host graphics), installed the audited APK over 226 without clearing data. Android reported versionCode 312 and the installed base APK matched the downloaded SHA-256. The private homework and a lesson from 226 remained visible. Android registered the assistant service. Its `cmd app_function` returned “No shell command implementation.” Registration and packaging do not demonstrate Gemini invocation.

Opening Recents directly from Home and after leaving the app produced flat covers. Returning restored the same agenda. In a separate homework draft, the title field went from 126 px to 150 px at 175% text and back to 126 px without changing the text or process. The Save button scrolled fully above the system navigation. With an unsaved lesson, the title label and editor heights in pixels tracked 100% (54, 126), 175% (87, 150), 200% (95, 161), 115% (62, 126), 85% (46, 126) and 100% (54, 126). The process, title and editor remained active.

The ordinary flat-card assertion rejected the **live date picker** because Android drew two covered windows with a shadow. Kept the standard assertion intact. For a separate measurement, projected the foreground picker’s native panel bounds into the named launcher card. Compared the same 1,002,762 interior pixels before and after adding a line of notes and changing the provisional day from 1 to 21 January. All 434,367 inset picker pixels were opaque white. The 344,027 pixels outside the shadow were neutral grey within two levels of 102. Both captures had the identical SHA-256 `8e0046604f8733bbefbafe19dce1eede6a1602254b50538f7c6e4a71015c63f2` across the full measured area, including the shadow and edges.

Returning directly from Recents preserved the provisional date. The first check incorrectly expected an unconfirmed dialog to survive Home. The [picker lifecycle](../app/utils/androidDatePicker.ts) cancels it when Android backgrounds the activity. Both saved previews passed the flat-card test. On return the original date, title and notes remained. Reopening and cancelling the picker worked. Other Android versions, physical devices, split view and other manufacturers’ launchers are separate checks.

#### Installed web checks on 1 January 2027

SM-20, SM-102 and SM-105. [Android](https://github.com/Xarber/school-manager/actions/runs/53112650866) passed offline installation and reopening. In [the Apple run](https://github.com/Xarber/school-manager/actions/runs/53112651024), iPhone installed the site, confirmed the offline files and reopened the agenda both after normal backgrounding and after force quit with the server stopped. iPad completed installation and confirmed the offline files. The first offline check failed. The saved screen showed the complete Offline Class agenda with Add subject and Try a sample class, while XCTest exposed one window, two web views and no buttons. There is no evidence for the second iPad reopen in that run.

The controller now refocuses the same installation once only when the foreground window contains web views but has no buttons. It never restarts the server or reinstalls the app. It still requires Add subject and an absent tour on both opens. The new source regression failed before the change, then all 22 controller checks passed. The system toolchain could parse the Swift file but could not find a simulator SDK. With the SSD Xcode selected explicitly, the Swift file passed parsing and type checking against XCTest for the iOS simulator.

#### Guest work and timing on Android 16

SM-51, SM-69, SM-79 and UADS-QA-104. Build 312 on the same isolated Pixel 7 emulator as above. In the 4B demo, completed a homework, added Watercolour and a Brushwork lesson, entered Physics grades of 7.5, 8 and 9 and checked the 8.17 average. A target of 8.5 showed 9.5 for one more grade or 9 and 9 for two. Moved Waves and sound to a Thursday 10 am timetable slot. The calendar retained that selection. Checked a practice sheet, sent an isolated chat message and opened Spring concert. Closing and reopening reset the sample and left the pre-existing guest homework and lesson intact.

A first automated tap below the system bar returned to the launcher. Reopening kept the sample in place. Subsequent actions scrolled the button fully into view before tapping. Returning to the original day before checking its homework fixed a test assumption about the selected day. From the launcher, **Plan a session** saved Symmetry in the study journal and **Personal homework** opened an empty editor. Saving Angles returned to its list. Neither reopened an old draft. The emulator was stopped after measurement.

Measured Android frame statistics at default animation and text scales, with 226 first and then an in-place update to 312. The memory column is the highest sampled value. The median columns summarize per-run medians. The p95 column takes the slowest run.

| Build and activity | Runs | Frames | Late | Completion | Submit | Worst p95 | Memory |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 226 Settings | 6 | 388 | 13 | 16.97 ms | 2.04 ms | 20.85 ms | 125.98 MiB |
| 226 tab changes | 12 | 407 | 12 | 16.98 ms | 1.63 ms | 33.72 ms | 130.66 MiB |
| 226 cold starts | 3 | 134 | 15 | 34.77 ms | 17.85 ms | 54.63 ms | 150.32 MiB |
| 312 Settings | 6 | 412 | 13 | 16.97 ms | 2.19 ms | 20.14 ms | 127.08 MiB |
| 312 tab changes | 12 | 408 | 14 | 16.94 ms | 1.42 ms | 19.67 ms | 134.22 MiB |
| 312 cold starts | 3 | 109 | 11 | 18.31 ms | 1.70 ms | 92.40 ms | 150.64 MiB |

The three initial activity displays took 355, 423 and 400 ms on 226 and 445, 365 and 384 ms on 312. These measure Android initial display. They cannot establish time to usable content. The new tab sample missed 14 of 408 frames and the 16.94 ms median exceeded 16.7 ms. Keep the frame gate failed. The slowest cold-start tail also grew. Check physical GPU timing and process peak memory independently.

For a separate navigation check, the emulator stamped the tap and the first screenshot bytes using device uptime. A second series included a full temporary screenshot write. Both added a 10 ms timing allowance. Compared changed pixels in the top content area with the settled destination and checked the selected tab. These are upper bounds for seeing the destination in the sampled region. A file write can delay the reading considerably.

| Build and sampling method | Median | Slowest | Lowest match | Within 250 ms |
| --- | ---: | ---: | ---: | ---: |
| 226 first bytes | 140 ms | 170 ms | 100.00% | 12/12 |
| 226 file | 150 ms | 400 ms | 100.00% | 9/12 |
| 312 first bytes | 140 ms | 160 ms | 100.00% | 12/12 |
| 312 file | 150 ms | 170 ms | 100.00% | 12/12 |

### Email enrollment and membership badges

SM-05, SM-43, SM-106. Server `186befa`, app `044dd0d`, 1 January 2027. In isolated databases, 23 tests across `schools`, `expiry` and `erasure` passed. The first transfer implementation let a stale request identifier through and returned 404 when an address had been reserved without a roster entry. Both regression cases now pass. The tests cover old office clients, case folding, incorrect and reused proofs, parallel enrollment, independent approval, denial, expiry, self-review, school boundaries, interrupted writes, stale reviewer decisions and fresh verification after transfer. A disabled owner, school archival, suspension, a second scan or scanning your own badge all fail. An ordinary student can check another student's membership without receiving the email or access.

The published client login and class handoff test passed against the new API in isolated Chrome. All 23 school, badge-reader and release unit tests passed. TypeScript and focused lint checks passed. Rendered English and Italian messages at 320, 390 and 1100 px in Chrome, including a 100-character school name. The six cases showed a single code, stayed within the viewport and loaded no external resource. Checked the Italian phone layout visually. No live mail, administrator handover or school erasure was attempted. The new browser flows, deployment, physical cameras and actual email clients need separate evidence.

### Changing the tour from phone to desktop

SM-107, 1 January 2027. The [first run](https://github.com/Xarber/school-manager/actions/runs/53118831507) passed 91 of 92 tests including enrollment and transfer review. The only failure measured the introduction image immediately after resizing. A delayed swap on the saved build 312 export reproduced a 608 × 227 frame with a 0 × 0 image. The test had decoded the previous image. A separate run also saw an interrupted decode.

The test now waits for the expected phone or desktop asset. It decodes and measures the same element, retaining the original two-pixel tolerance, keyboard checks and short-window assertions. Isolated Chromium passed 48 cycles through the three sizes plus ten cycles with the desktop request delayed. All 28 sample and preview checks passed. The full hosted browser run must still pass before the website is used.

### Browser verification for school badges

The [72fc0f4 browser run](https://github.com/Xarber/school-manager/actions/runs/53120798017) passed all 92 tests including the resize regression, transfer approval, loss of a successful admission response, a retry after throttling and two student sessions reading an actual generated QR through a synthetic camera. Loopback measurements were 940 ms LCP, 40 ms INP, 0.00302 CLS and 1,249,067 bytes of compressed initial JavaScript.

On the downloaded export in Chrome 159, repeated admission, approval and the tour with optional guide capture enabled. All three passed. Inspected the three [guide images](DEVLOG.md#school-examples). An extra isolated check opened the badge at 390 × 844, navigated away, confirmed the screen no longer displayed the badge, then checked the issued code as another student. The result omitted the school email and the code. Checked the receipt in a 320 × 470 window, the Italian camera controls in dark mode at 320 × 568, an invalid manual entry and a return to the office and badge tabs. Scanner input edge contrast measured 4.33 in light mode and 8.05 in dark mode. This covers the input boundary only. No real mailbox, administrator decision or physical camera was used.

### Enrollment gallery refresh

SM-60 and SM-106, 1 January 2027. Imported 28 captures per target, in English and Italian and both appearances. Verified dimensions, source identity and individual PNG hashes against the seven archives. The browser set is from `72fc0f4eb46d78cd680796674e482e84f22cb2a2`. The other sets are from `9ac683475584bf733be51b29934600c660b62be9`. Only documentation and the browser test changed between the two runs. The Android phone and tablet jobs also passed the picker checks. The browser enrollment screens have separate [school examples](DEVLOG.md#school-examples).

| Device | Run | Changed PNGs | Archive SHA-256 |
| --- | --- | ---: | --- |
| Desktop web | [53120798017](https://github.com/Xarber/school-manager/actions/runs/53120798017) | 0 | `b957a0b224740e75f51cd7b411b93f3618527afbf57522c09f68b078c1963aee` |
| Mobile web | [53120798017](https://github.com/Xarber/school-manager/actions/runs/53120798017) | 0 | `2e0cbb25e6d8ec3f12505482ac88a2f0cf6a368110f2284000318145aeaf5ac6` |
| Desktop app | [53118831658](https://github.com/Xarber/school-manager/actions/runs/53118831658) | 0 | `ce22e68218c41b9603ac6076ee21dac990df91a20a55c5869f9ec0b5306224cb` |
| iPhone | [53118831487](https://github.com/Xarber/school-manager/actions/runs/53118831487) | 28 | `1a807e0b03aedad6f51f000a32a21c8c3cb0651d29a6411e17d2e75f8f3f84a6` |
| iPad | [53118831487](https://github.com/Xarber/school-manager/actions/runs/53118831487) | 28 | `1370b9f0fe20b2e16a66d449c71526496986aab62cfee9adfdb5dae2d5fd71f3` |
| Pixel phone | [53118831534](https://github.com/Xarber/school-manager/actions/runs/53118831534) | 0 | `aeea22b0254020e0e0f23c155cda84d4b507ad579921ba156416d8a9db564e89` |
| Pixel tablet | [53118831534](https://github.com/Xarber/school-manager/actions/runs/53118831534) | 0 | `edf17a780c435b8645854bea012c1f27f44d7d70189df8c556b195acc9521b3c` |

### Cold Safari transitions for build 321

SM-105 and SM-108. In the [Apple installation run](https://github.com/Xarber/school-manager/actions/runs/53123228475), the iPhone host failed to validate the manifest after boot. Safari had not opened. The iPad host served the same export successfully, opened the installed window, confirmed its offline files and reached Add subject. Its Home Screen capture shows the installed icon. The foreground-to-background assertion failed at line 110 before the offline tests. The original log recorded neither the socket error nor the final Web.app state, so the precise causes remain unknown.

The controller now reads the actual manifest before and after boot. A separate one-second TCP check can no longer prevent the HTTP request. It still checks that the original server is alive, validates the same manifest fields and requires shutdown. The Swift controller checks for both background and suspended states while waiting for Home, and reports both process states if that fails. An unexpected exit is a failure. The controller still requires both offline launches, without resetting or reinstalling the site.

Five affected tests failed before implementation. All 61 Python and 23 Node checks passed after the change. The simulator SDK on the SSD parsed and type checked the Swift controller. Two reads of the actual testing export and listener shutdown passed locally. Rerun the Apple job to assess installation and both offline launches. The [Android Chrome check](https://github.com/Xarber/school-manager/actions/runs/53123228776) and [native iPhone simulator](https://github.com/Xarber/school-manager/actions/runs/53123229951/job/164503322678) passed independently.

## Email-first Schools test plan

SM-109 and SM-110, 1 January 2027. The school, expiry and erasure suites passed 25 tests after the new directory cases failed on the old router. The tests cover exact domain discovery, private index and actual roster checks, removal, concurrent unknown-domain reports, authorization, stale decisions, suppression, registration and compatibility. The school client, packaging and preview group passed 46 tests. TypeScript, targeted lint, the workflow YAML parse and 63 Python tests passed. Swift parsed for an ARM64 simulator target. These results cover the source and controllers only.

The isolated web lab now exercises the email field, an unverified direct link, a private domain report, administrator review, cancellation and dismissal, the mobile membership list and existing school actions. The manual testing workflow mounts the same SchoolEntry component in its isolated iPhone, iPad and Android preview after the chat tests. The test enters an address ending in .example, submits with Return and opens a verified school. Inactive and never-enrolled rows must stay hidden. The Android controller also measures live text resizing. The two component captures per device are separate from onboarding. Download the `school-views` artifacts of the matching commit for visual review. They exclude check markers and include no real email, network transaction or account. Real mail delivery, in-person scanning and physical device checks still need the corresponding devices and accounts.

### School row accessibility and first device pass

[The first browser run](https://github.com/Xarber/school-manager/actions/runs/53128079805) passed 91 of 93 checks. The administrator inbox and the personal list both failed the same accessibility check. The explicit browser name inserted punctuation between the two displayed lines. An isolated Chrome check using the production SchoolList and React Native Web reproduced both failures, with and without a city. Using the visible text for the browser name eliminated both violations. Native labels retain the spoken pause. The complete web run still needs to pass.

[Pixel phone and tablet](https://github.com/Xarber/school-manager/actions/runs/53128080102) both submitted by keyboard, opened the correct school and restored text scaling. At 1.75×, the measured label and input heights rose from 54 and 126 pixels to 87 and 150 on the phone and from 41 and 96 to 67 and 112 on the tablet. All four heights returned to their original values. Reviewing the light and dark captures showed that the form occupied most of the first screen even after joining. The next revision puts verified schools first, shortens the disclosure and sets the missing-domain notice apart from ordinary instructions. Repeat both native runs before using the new screenshots.

### Return in the school email field

On 1 January 2027 the [iPhone and iPad run](https://github.com/Xarber/school-manager/actions/runs/53128079788) stopped before the unknown-domain message. The phone capture showed transposed text. The tablet displayed the expected address. The captures alone cannot establish the exact event order. Let the native field keep the caret and validate the keyboard's submitted value for both the address and the confirmation code. The regression test submits an address while React state lacks the last character. The simulator checks the complete value and enabled action before Return, then requires the warning and a working membership row. All 40 focused tests, TypeScript, lint and Swift parsing passed before repeating the simulator checks.

On the preceding revision `a8d0ef3`, [Android](https://github.com/Xarber/school-manager/actions/runs/53130459046) passed the field, text scaling, navigation and picker checks. [Web](https://github.com/Xarber/school-manager/actions/runs/53130459001) passed 93/93, including both label regressions. Chrome lab LCP 892 ms, INP 8 ms, CLS 0.003. The development alias `smtest53130459001r1` served the staged index and scripts at 11:37 UTC. A clean browser opened the sample class offline. Previous alias target `smtest53123228394r1` remains available for rollback. These checks do not send real mail or change membership.

### School keyboard retest on 60c97ba

The [source workflow](https://github.com/Xarber/school-manager/actions/runs/53133088737) passed on 1 January. Against `b92291c`, measured changed-line and changed-branch coverage was 92.4% and 87.69% for the app, 91.03% and 83.22% for the server. These figures cover the development branch, not just this form.

[Web](https://github.com/Xarber/school-manager/actions/runs/53133371713) passed 93/93. Chrome on loopback measured 604 ms LCP, 40 ms INP and 0.003 CLS. Initial compressed JavaScript was 1,250,189 bytes. All 84 desktop, mobile web and browser desktop previews matched. The [desktop job](https://github.com/Xarber/school-manager/actions/runs/53133371653) captured the Tauri set. [Android phone and tablet](https://github.com/Xarber/school-manager/actions/runs/53133371794) passed and produced 56 matching tour images. All four native Schools views, light and dark on each device, were byte-identical to the visually reviewed `a8d0ef3` captures. These tests use isolated records. [Deployment check](OPERATIONS.md#development-website-at-60c97ba).

GitHub could not assign a macOS runner to [the Apple job](https://github.com/Xarber/school-manager/actions/runs/53133371180) on its first attempt. No test ran on that attempt. [Attempt two](https://github.com/Xarber/school-manager/actions/runs/53133371180/attempts/2) at the same commit passed on iPhone and iPad simulators. Both entered the full address, used Return, displayed the missing-domain warning and opened the verified school. Checked the captured light and dark states visually on both devices. All 56 iOS tour images matched. The reimport checked all 196 digests and capture identities against the seven preview archives. The release screenshot check found zero stale or pending captures. No physical hardware was tested.

### Local device build 334

1 January 2027. [Source quality](https://github.com/Xarber/school-manager/actions/runs/53139369150) passed on `956ee29185bcde25ee24ecd7fdbac4a36875ac1b`. Versus `b92291c`, measured changed-line and branch coverage was 92.4% and 87.69% for the app, 91.03% and 83.22% for the API. All 196 previews passed the release screenshot check. The release history and data checks passed. This revision updates the preview provenance after [the keyboard tests](#school-keyboard-retest-on-60c97ba). The previously deployed website remains on `60c97ba`.

The SSD copy matched build 321 before updating 23 inputs. All 158 pods matched. Xcode archived for iPhoneOS on the SSD at 12:47:24 UTC. The packaged app is unsigned ARM64, minimum iOS 16.4, SDK 27.1, version 1.1.0, build 334, development channel, OTA disabled. The ZIP, package validator, embedded identity and all 56 Apple screenshots passed. Four checked server values were absent from the inspected bundle. This is a limited check. The local IPA requires signing before installation. It has not been installed on a physical device.

`SchoolManager-1.1.0-testing-334-956ee29185bc-ios-unsigned-local.ipa` is 42,876,159 bytes. SHA-256 `c58ec8e126106176f2d1ce1478077ccb38abfc6849cb8a4eac22a728b15889c5` matched before and after the exclusive copy to iCloud Downloads/IPAs. iCloud reported uploaded with no outstanding conflict. Removed the temporary compiler link after checking its identity. Build 321 was preserved. The hosted jobs have separate evidence and were not used for this copy.

### Development build 334

1 January 2027. Version 1.1.0, testing revision `956ee29185bcde25ee24ecd7fdbac4a36875ac1b`. [Source checks](https://github.com/Xarber/school-manager/actions/runs/53139369150) and [all four package jobs](https://github.com/Xarber/school-manager/actions/runs/53139688021) passed. Downloaded the four archives to the external drive. Each matched the workflow's outer digest, exact revision file, inner SHA-256 and ZIP integrity check.

| Package | Artifact | File SHA-256 |
| --- | --- | --- |
| iOS Simulator | [18402078772](https://github.com/Xarber/school-manager/actions/runs/53139688021) | `da717d700c20f0cc19e2efa28968c95ca1e6cee84cd40c8c7b3a2d0dd79ed51b` |
| Unsigned device IPA | [18401859951](https://github.com/Xarber/school-manager/actions/runs/53139688021) | `1440229b3e7d7548de3af9a05d9b69abbfd3331cc269fd1391fd5c176ac21790` |
| Android universal APK | [18402258345](https://github.com/Xarber/school-manager/actions/runs/53139688021) | `8874ce834ee0360a072f4f9d9567e89f364d374856d642dc8ab69321e5584a77` |
| Android App Bundle | [18403386121](https://github.com/Xarber/school-manager/actions/runs/53139688021) | `6c8ddb117b81688a24d84a4a2051bc43da926239f8345a2f5ea93926c5e511f0` |

- Local validation used `scripts/native_packages.py` against the embedded platform, build, revision, application ID and channel. Both Apple archives include ARM64, minimum iOS 16.4, disabled OTA and the two language tables. The unsigned device IPA has no application signature or provisioning profile. The iPhone simulator reopened the guest class from the standalone archive.
- APK and AAB target minimum API 24 and have all four architectures and the testing certificate. The certificate check warns about SHA1withRSA. These builds cannot establish release signing continuity. On the hosted Android emulator, first display took 2,544 and 2,220 ms. Task privacy covers, returning to the class, the sample reset, guest reopening and all three tour steps passed.
- Checked all 56 matching images per package. The Apple PNGs matched byte for byte. Android repackaged the PNGs, so the first byte comparison failed. Matching width, height and SHA-256 of decoded RGBA pixels covered all 56 in both Android formats. Checked 36 localized strings, 14 route and service markers and the absence of four known server values in the inspected data per package.
- [Browser](https://github.com/Xarber/school-manager/actions/runs/53139688073) passed 93/93. Chromium on loopback measured 932 ms LCP, 24 ms INP, 0.003 CLS and 1,250,291 bytes of initial compressed JavaScript. [Android Chrome](https://github.com/Xarber/school-manager/actions/runs/53139688035) opened the installed window online and offline from its launcher. [Safari on iPhone and iPad simulators](https://github.com/Xarber/school-manager/actions/runs/53139688121) installed the app and opened the offline agenda after backgrounding and after force quit with the server stopped.

The [local device IPA](#local-device-build-334) is a separate compilation. The hosted artifacts expire and are for testing. Physical devices, production signing, a real school mailbox and cross-account transfer remain separate checks.

### Visible calendar weeks

1 January 2027, SM-113 and SM-114. Compared the month code from `956ee29` with the shared date model. Node 24, Europe/Rome, Italian full dates, 14,400 synthetic lessons, homework and exams across 3,600 consecutive dates, four per day. March 2026 has six visible weeks. Two warm-ups, then eleven timed calls per implementation on the same Mac.

| Month preparation | Activity date reads | Formatted dates | Median |
| --- | ---: | ---: | ---: |
| Build 334 | 18,000 | 3,600 | 9.658 ms |
| Visible weeks | 195 | 42 | 0.175 ms |

All 42 dates matched on label, dot order and color. The benchmark measures date preparation only. Mobile drawing and interaction have separate budgets. `app/tests/month-grid.test.cjs` counts reads with 14,400 entries outside the window and three inside, including the first and last instants of the displayed weeks. The mounted test in `app/tests/activities.test.cjs` covers the two arrows, adjustable heading, gesture direction, large text, changing language, local selection and reuse of the formatted month. The 52 focused client checks passed. Device testing follows in the development jobs.

### Pixel comparison before the calendar update

SM-113, UADS-QA-104. 1 January 2027, 13:45–13:48 UTC. Android 16 ARM emulated Pixel 7, 60 Hz with Apple M4 host graphics, 1080 × 2400 pixels, system font scale 1.0, airplane mode. The same offline guest upgraded in place. The saved homework and study session remained visible. After a warm-up, each version opened Calendar, Profile, Registry and Home three times. Reset frame statistics before each transition and read them after settling. The swipe comparison used six alternating vertical gestures on the app's Settings list and the Android Settings list.

| Screen | Trials | Frames over deadline | Median of trial medians | Largest trial p95 | Peak sampled PSS |
| --- | ---: | ---: | ---: | ---: | ---: |
| 312 tabs | 12 | 14/384 | 16.965 ms | 17.47 ms | 129.04 MiB |
| 334 tabs | 12 | 13/384 | 16.95 ms | 17.40 ms | 128.93 MiB |
| 334 Settings | 6 | 13/384 | 17.01 ms | 20.60 ms | 141.74 MiB |
| Android Settings | 6 | 7/346 | 17.03 ms | 36.10 ms | 46.16 MiB |

For [334](https://github.com/Xarber/school-manager/actions/runs/53139688021), the tab sample reached command submission at a median 1.531 ms from intended vsync and at most 4.342 ms. GPU completion ranged from 16.747 to 17.734 ms. The second frame missed its deadline on each switch. One first frame missed as well. Durations above the 16.7 ms budget and misses of Android's per-frame deadline are different measures. Most deadlines spanned two intervals. See [FrameMetrics](https://developer.android.com/reference/android/view/FrameMetrics) for the distinction. The control also exceeded 16.7 ms. Physical rendering remains unmeasured.

At 175% text size the Calendar tab label clipped, the month grid kept its original type size and some activity names included icon glyphs in the accessible name. The temporary font change was undone before shutdown. The updated guest scripts check the Home shortcut, month controls and day selection. Keep the same performance targets on the next APK.

### Calendar and badge source checks

SM-113 to SM-115, 1 January 2027, 14:13 UTC. The calendar model, agenda labels, offline profile and badge entry are in `ddfe4fc`, `b44cdd5`, `4197a96` and `e557313`. The English and Italian draft notes in `aa9e5fe` retain the existing three highlights. Scope includes UADS-UI-018, UADS-QA-022, UADS-QA-023, UADS-QA-042 and the separate failed UADS-QA-104 budget.

- All 397 app tests passed on Node 24. Compared with `ab0e16c`, 20 of 20 instrumented changed lines and 18 of 18 branches ran in agenda, month and school data. This excludes view code. Used the repository coverage tool with its root and temporary output paths redirected for a separate SSD report. The regular CI check uses its configured release baseline.
- TypeScript and focused lint passed. The first client run was unable to write the generated alternate icon names under the read-only test setup. Scoped the retry to that one generated type, checked equal checksums before and after the suite and kept all temporary coverage files on the SSD.
- The release data check found 33 details. The source check covered 1,002 tracked paths and both lockfiles. The 8 manifest tests, 63 device tool tests, 13 package tool tests and 5 source checks passed. The initial screenshot check correctly marked 196 assets for recapture. These source results do not prove native taps, live email, camera use or delivery.

### Calendar boundaries and Pixel shortcuts on 1 January

SM-12, SM-79 and SM-113 to SM-116. [Source quality](https://github.com/Xarber/school-manager/actions/runs/53150201510) passed for `08de4c4003bf7c8bd2df297adc783c60008c6ff7`. Since `b92291c`, measured changed-line and changed-branch coverage was 92.45% and 87.71% for the app, 91.03% and 83.22% for the service.

**Dates.** Compared the local grid against independently generated civil dates for every month of 2024–2034 in Rome, London, New York, Santiago, Lord Howe Island, Kathmandu, Auckland, Casablanca, Tokyo, Honolulu and UTC. All 52,822 day cells in 1,452 grids matched, including eleven four-week and 297 six-week months. For each day, compared the sorted range and marker count with a full scan for entries at local midnight, 11:59 and 23:59, including the dates on either side of the month. These Node 24 checks exercise the shared model.

**Launcher.** On [testing APK 334](https://github.com/Xarber/school-manager/actions/runs/53139688021) with the offline guest, long-pressing the icon opened Search, Calendar and the unsaved homework and study forms. After stopping the app, Calendar opened into its own tab again. The package registers the assistant service. Invoking a shortcut from the launcher does not exercise Gemini. The emulator's calendar editor failed to load `EditEventActivity` again. The planner offered the calendar file and made no save claim. Bluetooth was the only handler. Cancelled its system prompt and returned to the same calendar. No file sent or event saved.

**Tap to content.** On the same offline Pixel 7 emulator at normal text size, warm Calendar, Profile, Registry and Home in sequence, then repeat three times. Start the guest clock before injecting a tap, sample the screen after 75 ms and record the time when Android writes the raw image header. Compare every seventeenth pixel from rows 140–1,399 against the settled view 800 ms later. This excludes the status and tab bars. Allow up to 15 levels of variation per RGB channel. All 12 samples on 334 matched, with no channels beyond tolerance and 12,666–30,612 channels changing between destinations. The upper bounds, including the sampling delay and capture overhead, ranged from 125.625 to 133.908 ms against the 250 ms navigation budget. Timing a full transfer to the host also counts copying the image. Keep the 16.7 ms frame and physical-device checks separate.

### Empty and overdue day headings

SM-117, UADS-UI-001. [The first export](https://github.com/Xarber/school-manager/actions/runs/53150649700) passed 91 of 93 checks at `08de4c4`. Two empty days after onboarding and one heading on the overdue screen failed the accessible name check. The label assembled separately from the visible content still failed after changing its punctuation. The development alias stayed on build 334.

On 1 January at 14:34 UTC, repeated the failure in Chrome with the real React Native Web components, a stand-in icon and the installed axe rules for button and label names. All six headings failed before the change. All passed after the browser used the rendered title, date and subtitle, with a visually hidden destination only when needed. The accessible tree had one calendar action per day in both English and Italian, for empty days, days with work in another section and regular days. The native control keeps its explicit label. The new mounted regression failed before the change and passed afterwards. The app suite passed 398/398, with TypeScript and focused lint clean. Repeat both journeys in the hosted export.

### Appearance check after the heading fix

SM-117 and SM-118. On 1 January 2027 the [second export](https://github.com/Xarber/school-manager/actions/runs/53152944016) passed 92/93 at `71ea664a7481d72c5975abed2e377e85e4cf3d82`. Both affected Home screens and the keyboard calendar passed. The remaining failure came from reading the first icon link as soon as the theme title appeared.

The same components and assets in the [build 334 web export](https://github.com/Xarber/school-manager/actions/runs/53139688073) reproduced the race. In the isolated browser lab a mutation observer saw the icon change 11–12 ms after the text in three trials and 48–49 ms after it in three trials with Chrome CPU throttling set to 4×. The sixth trial read the old icon immediately. All six subsequently decoded the intended 512 × 512 artwork.

The regression now waits for the selected theme’s link, checks that the first favicon is the intended one and decodes each image. The test still checks visibility, separate caches, persistence without connectivity and leaving an assigned theme. Three independent runs against the downloaded client passed, along with focused lint. No app behavior changed. The full hosted suite remains a separate gate.

### Native guest and membership checks on 1 January

SM-19, SM-23, SM-113 to SM-116. The [Android guest](https://github.com/Xarber/school-manager/actions/runs/53150649279) at `08de4c4` used Android 15, a Pixel 7 emulator with software graphics and an isolated offline class. Tapping the day on Home opened the right date. Paging the calendar and selecting the 15th worked. The subject, homework and lesson checks included deletion, an offline restart and recovery. The lesson editor kept its draft as the font scale changed to 1.75 and back to 1.0, with the input growing from 42 to 67 px before returning to 42 px.

| Guest screen | Initial display (ms) | Median frame (ms) | Missed deadlines | PSS (MiB) |
| --- | ---: | ---: | ---: | ---: |
| Home | 3491 | 111.07 | 47/50 | 151.65 |
| Restored subject | 1749 | 100.13 | 29/35 | 134.87 |
| Saved lesson | Already open | 86.26 | 96/105 | 147.71 |
| Reopened lesson | 1998 | 92.37 | 44/52 | 144.66 |

The first launch exceeded the 3,000 ms budget. Both subsequent launches met it. All four samples exceeded 16.7 ms per frame. The highest memory sample stayed below 350 MiB. Keep UADS-QA-104 open. The [separate Android 16 comparison](#pixel-comparison-before-the-calendar-update) uses different graphics and a warmed task.

The [Pixel phone and tablet run](https://github.com/Xarber/school-manager/actions/runs/53153404672) at `71ea664` preserved the school reply mention with the keyboard open, accepted the complete email on Return, opened a verified school from the unknown-domain screen and submitted the ungrouped test code. The preview advances to the picker only after the actual badge field submits all 24 characters. Picker cancellation, retry, date and time confirmation, rotation, foregrounding, icon switching, media playback and attachment cleanup passed on both. The school email label grew from 54 to 87 pixels on the phone and 41 to 67 on the tablet, then returned to its original size. The four light and dark Schools captures kept the verified row and the email instructions or domain warning legible.

The [Apple guest walkthrough](https://github.com/Xarber/school-manager/actions/runs/53150650140) passed on iPhone 17 and iPad (A16) at `08de4c4`. It opened Today from Home, moved between months, selected the 15th and went back. It also checked lesson creation, resuming, deletion, recovery and a saved edit after restarting without repeating the tour. Test case durations were 248.873 and 268.252 seconds respectively. Separately compared the native control properties through the test adapter before and after `71ea664`. The same title, date, detail and action reached the control for empty, highlighted and regular days across iOS and Android, both languages and three text sizes.

The [first Apple preview](https://github.com/Xarber/school-manager/actions/runs/53150649389) at `08de4c4` passed on iPhone 17 and iPad (A16) simulators with iOS 26.5. Its keyboard test submits the same code in six groups separated by spaces. The preview uses a fixed local value and a fictional address. It cannot deliver mail, validate an actual credential or perform a physical camera scan.

### Switching between schools at narrow widths

SM-106, SM-109 and SM-110. On 1 January 2027, Chrome ran a separate multi-school check against the [334 export](https://github.com/Xarber/school-manager/actions/runs/53139688073) in the isolated lab. Start with three fictional schools. Submit a school address with a capitalized domain, change the address without using the first code, then join the other two schools using Return. Reload the directory at 320 × 693 dark, 844 × 390 light and 1260 × 820 dark with reduced motion. In each case only the two verified memberships appeared. Both schools opened from that list. The abandoned challenge gave no access.

The accessibility scan found no violations and left color contrast for manual review. Compared the opaque computed foreground with the most frequent background pixel in each rendered label. In these samples that pixel covered over 60% of the label area. The long name, school domain, instructions and badge action measured at least 6.80:1. The warning measured 9.25:1 light and 12.49:1 dark. The input border against both sides measured at least 4.33:1 light and 8.05:1 dark. These samples cover those elements only.

The first contrast check expected a sixth domain warning and timed out. Three school requests plus two unknown-domain requests had already reached the per-person limit. Repeated from an empty lab and checked the response and accessible message. The two reports returned 200. The sixth submission returned 429 with the retry notice. Kept the five-request limit per 15 minutes intact. Repeated the whole sequence on the [newer export](https://github.com/Xarber/school-manager/actions/runs/53155199095) at `261cead` with identical access and contrast results.

### Paging and scrolling a month on the web

1 January 2027, SM-114, SM-115, SM-117 and SM-118. The [full web export](https://github.com/Xarber/school-manager/actions/runs/53155199095) for `261ceadbb390ae4404a7b84d49c647a69c7d6054` passed 93/93. This includes the corrected theme test, empty and overdue days, calendar keyboard movement, enrollment, transfer approval with a second proof, a fresh badge from one student scanned by another using a synthetic camera and rejection of the used code. The browser only passed the rendered QR image to that synthetic camera. In the manual-entry test the peer submitted the grouped value, saw the confirmation, then pasted the same value without spaces and got the expiry warning.

On loopback the initial compressed scripts measured 1,147,356 bytes, down 102,935 from [334](#development-build-334). LCP was 884 ms, INP 48 ms and CLS 0.003. These are individual lab observations. The [source checks](https://github.com/Xarber/school-manager/actions/runs/53154872668) recorded changed line/branch coverage of 92.45%/87.69% for the app and 91.03%/83.22% for the server against `b92291c`.

In Chrome 159 on the Mac, the same export opened 31 January 2028 at 390 × 844. Sent touch events in both directions. The next month included 29 February. Returning preserved 31 January through a change to 844 × 390. Repeated at 320 × 710 with 200% root text, in Italian with reduced motion and dark appearance, then in English with light appearance. The 448 px week scrolled both ways within 256 px and the month stayed put. The gesture did not select another date.

The automated scan left contrast and accessible names for review. Each of the 42 date buttons had a distinct name including its exact visible number. One button was tabbable and one day selected. The date numerals stayed on one line. The selected control measured 64 × 61.59 CSS px. With the same method as [the school list](#switching-between-schools-at-narrow-widths), selected text measured 6.56:1 in both appearances. The remaining samples for the heading, weekday, ordinary and adjacent dates and scrolling hint measured at least 6.15:1. VoiceOver and TalkBack speech were not assessed by this browser test.

### Sample booking and the bottom navigation bar

SM-74, SM-116 and SM-119. Chrome 159 on macOS passed all 93 checks against the downloaded `261cead` export, with 19 service worker requests for 179 cached files. The [12 examples](DEVLOG.md#browser-examples) matched in size, decoded pixels and SHA-256. A fresh browser also completed a sample homework item, added a practice subject, reloaded offline, booked an exam, entered the ordinary app and used the day controls with zero write requests.

Android 16, Pixel 7 emulator in airplane mode, [build 334](#development-build-334). Checked homework in 4B. The old calendar lacked a button named Next month. Continued by choosing 15 April directly. On selecting the time, the confirm button's center landed under Android Home. The tap backgrounded the app. After foregrounding and scrolling, confirmation moved the booking from 22 to 15 April. The old calendar announced the date twice and included “Selected” in its label, with the selected state false. Checked the matching lesson and exam, chat and school feed. Closing and reopening reset both homework and the booking.

Traced the bar overlap to `c17ced0`. That initial sample class route included the insets in the scrolling content. At 360 × 640, Chrome with 36 px above and 48 px below the safe area returned zero for both gaps after scrolling the selected time into view. A temporary spacing experiment confirmed the next tap could book the time from the inset viewport. The experiment is separate from checking the compiled app.

The sample now wraps the scrolling view in `SafeAreaView` from the installed react-native-safe-area-context 5.11.1. The [browser regression](../app/scripts/ci/browser-app.test.js) supplies both insets to Chromium, checks the scroll bounds partway down the page and confirms the new time by touch. The [Android](../scripts/android_guest.py) and [Apple](../scripts/GuestUITests.swift) guest walkthroughs use the app's buttons to tick off homework, reschedule to the 15th and verify the practice changes disappear on reopening.

Source checks for `e3e2c3d` and the new test drivers passed. The two sample suites passed 9 checks and the complete client suite passed 398. TypeScript, focused lint, the simulator Swift parser, 63 preview tool tests and the release history and data checks passed. Parsing the driver does not run the app.

### Joining together on school Wi-Fi

SM-120, UADS-SEC-043, UADS-QA-042. On 1 January 2027 the earlier code at `1bed818` returned 30 successes and two 429s in each of two runs with 32 different accounts on one loopback address. One run used a registered school and one an unlisted domain. With the new limits, all 32 earned access only after returning their own codes. All 32 in the second run got a warning, with one anonymous report and no mail. The real Express routes used simulated storage, an in-memory mailbox and separate account containers. No external delivery was attempted.

[Six regression checks](../server/db/schoolLimits.test.js) passed, including repeated requests, quarter-hour and hourly resets, network changes, the shared three-message limit for older and current clients, and admission at the 50,000-key limit. The complete server suite passed 166/166, ESLint passed and five feed load tests passed. The full inbox checks run again before deployment.

On the same Mac with Node 24.14.0, adding 1,024 new keys after 4,096 live ones in the general request limiter took a median 16.812 ms before and 0.121 ms after the change. Eleven alternating samples followed one warm-up per version. The limiter now stops at the first unexpired entry instead of inspecting all active counters. This measures the in-memory operation only.

### Reporting one missing domain together

SM-121, UADS-SEC-043, UADS-QA-042. On 1 January 2027, 32 fully overlapping calls to the anonymous report operation made 63 reads and 32 write attempts at `5708250`, storing one report. Repeating the same memory-only trial after sharing the pending operation made one read and one write. Requests for distinct domains or applications stayed separate. A failed write rejected every waiting caller, and retrying stored the report.

The loopback Express test with 2 ms of simulated storage latency used six reads and one write for the report. Some calls arrived after the first write had finished. It still returned the warning to all 32 callers. The known-school trial enrolled all 32. The eight [limit and report checks](../server/db/schoolLimits.test.js), 168 server tests, lint and five feed load tests passed. A separate local coverage run at `5708250` exercised all 39 changed statements and 34 branches in the limits and school route since `1bed818`.

Using the saved development export `956ee29` with its original tests and locale, Chrome passed first sign-in, account details and imported friends, unknown-domain reporting, admission with a peer badge and an administrator-approved transfer against the updated server. Mail, service records and identities were isolated.

### Browser screen edges and the sidebar

SM-119 and SM-122, UADS-QA-042. The [first hosted run](https://github.com/Xarber/school-manager/actions/runs/53159228011) passed 93/94 tests. The sample booking list still extended under both system bars. Chrome on the Mac resolved the CSS environment values to 36 and 48 px, then 37 and 49 px after an update, while the app reported zero in both positions. With a 52 px left inset and 36 px above, the sidebar logo also failed the bounds check. Expo Router's installed `build/SafeAreaProvider.js` supplied constant zeroes on web.

The new checks in [browser-app.test.js](../app/scripts/ci/browser-app.test.js) measure each edge of the scrolling area, change the available width and height around a selected tab, and keep the chat back and send buttons inside the screen before keyboard movement. TypeScript, focused lint and 398 app checks passed. Check the real export after this change and recapture the dependent views.

### Shared network compatibility and rollback

On 1 January 2027, SM-120 and SM-121 at `e26bac2` passed 168 server tests. The local comparison with the previous live API (`1bed818`) exercised 47/47 changed lines and 38/38 branches in the limits, enrollment route and directory. Against the longer `b92291c` range, the [hosted checks](https://github.com/Xarber/school-manager/actions/runs/53161241709) measured 91.11% lines and 83.46% branches for the server. These results cover different ranges.

The first compatibility harness registered a legacy database model twice and stopped before the test. Reusing the existing models let the two Express versions take turns on the same isolated service records. Both directions preserved email enrollment, older office requests, peer badges, independent transfer approval, limits on the same address and domain report dismissal. Four messages went to the fixture mailbox. No live mail or memberships changed. The five [older web-client scenarios](#reporting-one-missing-domain-together) passed separately. The [deployment and rollback reference](OPERATIONS.md#shared-classroom-email-at-e26bac2) records the public checks. No classroom load test ran against the shared service.

The same mail function also produced Italian and English HTML in an offline Chrome 159 window at 320, 390 and 940 px. Each view kept the six digits on one line, centered in the message, including the leading zeroes. The longest sample school name contained angle brackets and an ampersand. They appeared literally, the page fit the window and there were no requests to external hosts. Inspected both mobile layouts. This check covers the generated HTML only. Real inbox delivery, filtering and vendor-specific formatting are unverified.

### Browser retest at 5c44282

SM-114, SM-115, SM-119 and SM-122. On 1 January 2027 the [source checks](https://github.com/Xarber/school-manager/actions/runs/53161635127) passed. Changed lines and branches against `b92291c` measured 92.45% and 87.69% in the app, 91.11% and 83.46% in the server. The [web workflow](https://github.com/Xarber/school-manager/actions/runs/53161971079) passed 95/95 browser checks. The loopback Chromium sample measured 644 ms LCP, 32 ms INP, 0.003 CLS and 1,147,807 compressed initial JS bytes, down from 1,250,291 in build 334. These are individual lab observations.

On the Mac, Chrome 159 opened the exact export against disposable identities, mail and records. No institutional messages or real badge checks were involved.

- The guest opened the sealed web app offline, selected homework, a subject and an exam time, reset the sample and used both day shortcuts and the month controls. No write request left that session.
- The scrolling area matched the simulated screen edges in portrait (360 × 640), landscape (844 × 390) and tablet (1024 × 640). An initial extra test expected automatic scrolling on the tablet even though Confirm was already visible between y = 390 and y = 438 px, with the bottom edge at y = 616 px. Scrolling the actual list to its limit by 90 px, then tapping, passed. All three kept the whole control visible and confirmed the selected time.
- In English and Italian the 42-day month kept one keyboard stop and one selection while scrolling the enlarged calendar in both directions. The lowest measured contrast in the sampled labels was 6.15:1 and the selected date measured 6.56:1. Touch paging, rotation and the bottom navigation and sidebar checks passed.
- The same account abandoned one challenge, joined two schools, reopened the page and visited both. The third school stayed absent. Across widths 320, 844 and 1260 px, field edges measured at least 4.33:1. The lowest contrast sampled for the names, domain, instructions and badge action was 6.80:1. The missing school warning measured at least 9.25:1.
- The printed ticket fit in six groups and the QR stayed inside the safe area at 320 × 568 in dark mode (228 px square) and 844 × 390 in light mode (265 px square). Both times, a second browser used the visible pixels from memory as a synthetic camera stream, got the correct student and school and released the scanner. No ticket was saved. Physical optics and accessibility tools on real phones remain separate checks.

### Desktop class guide and two versions of chat

On 1 January 2027 Chrome 159.0.8154.113 on macOS passed all 95 cases locally against the [same export](https://github.com/Xarber/school-manager/actions/runs/53161971079) at `5c44282`. The loopback sample measured 480 ms LCP, 16 ms INP and zero CLS. Installation used 19 worker requests for 179 cached files. Manual review included all five school pictures, the phone and desktop guests, study notes, exam request, archive confirmation, posts and chat. Eleven images were unchanged. On the desktop guest 749 pixels differed around the selected section and homework count. A second capture gave the same new image. All 12 files now match the captured PNG digests.

To check the change from `956ee29`, point the isolated lab's web server at each real export in turn. Use a disposable student in two tabs and confirm the update in a third. Reload one chat on the new version, keep the other open and take both offline. Send one different message per tab. Reload the newer tab while offline and open the queue. Both drafts were visible and the teacher had none. Restoring the connection cleared both waiting lists and produced two successful send receipts, two distinct IDs and exactly the two expected messages. Switching the same exports in reverse passed too. The checked-in two-tab regression covers concurrent reconnects within a version. The cross-version exercise used the actual two archives and a temporary loopback proxy.

### Offline screen gallery

SM-123. The owner asked to see the changed UI during the 1 January checks. The local `binaries/SchoolManager-1.1.0-UI.html` combines seven previews per layout in both languages and both appearances (196), eight native school captures, twelve [browser examples](DEVLOG.md#browser-examples) and two [HTML email examples](#shared-network-compatibility-and-rollback). The gallery and individual examples are local deliverables, excluded from Git, the app and public distribution.

Each image is an original PNG. [Apple](https://github.com/Xarber/school-manager/actions/runs/53159361241) used `7e4d364`. [Android](https://github.com/Xarber/school-manager/actions/runs/53163100010), [web](https://github.com/Xarber/school-manager/actions/runs/53161971079) and [desktop WebKit](https://github.com/Xarber/school-manager/actions/runs/53161971190) used `5c44282`. The mail layout came from the server at `e26bac2`. Open a picture to see its source and pixel dimensions. Only prepared, fictional examples appear. The Apple screens used here predate the change to browser screen edges.

Chrome 159 opened the final file with networking disabled. All 196 combinations and both 16-picture selections decoded. No external requests or page errors occurred. Checked widths from 320 to 1520 px, dark and light gallery appearance, keyboard focus return after Escape, next image, fit and actual size. Saving the iPhone chat PNG returned identical bytes. This check covers the local viewer and included captures. The packaged screenshot checks in SM-116 use the final revision separately.

### Guest bookings after the scrolling fix

SM-114, SM-115 and SM-119. On 1 January 2027 the [Apple guest run](https://github.com/Xarber/school-manager/actions/runs/53159228061) at `7e4d364` exercised the full homework, exam booking and sample reset journey in [GuestUITests.swift](../scripts/GuestUITests.swift). It selected the 15th, chose a time, confirmed the change and reopened the class with a clean sample. The Home day shortcut, month paging, lesson creation, recovery, offline reopening and saved edit passed on iPhone 17 (311.759 seconds for the test case) and iPad A16 (363.595 seconds). The [separate captures](https://github.com/Xarber/school-manager/actions/runs/53159361241) passed the grouped badge entry, school keyboard and icon checks on both iOS 26.5 simulators.

[Android guest](https://github.com/Xarber/school-manager/actions/runs/53159228212) passed the same sample booking, homework and reset, day shortcut, month selection, subject removal and restoration, homework and lesson checks. On API 35 with software graphics, cold starts took 1811, 1626 and 1546 ms. Peak sampled PSS was 147.44 MiB. The four frame medians were 85.86, 67.17, 76.44 and 69.50 ms, with 179 missed deadlines in 249 samples. Keep UADS-QA-104 open. This environment differs from the host-accelerated Pixel.

The following app change at `5c44282` kept the native root View and added the browser inset provider. The [new Pixel phone and tablet previews](https://github.com/Xarber/school-manager/actions/runs/53163100010) passed the school field, badge submission, reply and chat keyboard checks. Label heights in pixels went from 54 to 87 and back on the phone and 41 to 67 and back on the tablet. Picker cancellation, retry, confirmation, rotation, foregrounding and launcher checks passed. The 28 PNGs per device matched the prior accepted captures at `7e4d364`. The school screenshots remained legible in both modes. Physical phones and camera optics remain untested.

### Seven layouts at 5c44282

SM-114 to SM-116, UADS-UI-105. On 1 January 2027 the [Apple](https://github.com/Xarber/school-manager/actions/runs/53163904977), [Pixel](https://github.com/Xarber/school-manager/actions/runs/53163100010), [web](https://github.com/Xarber/school-manager/actions/runs/53161971079) and [desktop WebKit](https://github.com/Xarber/school-manager/actions/runs/53161971190) archives passed at `5c44282689d39eb9fefc1128cc6a601dfe1a2d03`. Each device set includes seven features in both languages and both appearances.

The iPhone 17 and iPad A16 simulators on iOS 26.5 passed school entry, the grouped badge field and alternate icon selection and readback. The 56 Apple previews and four school screens matched the previously reviewed gallery images byte for byte. The two mobile browser theme sets and both desktop environments also matched their reviewed images.

Compared to build 334, 28 agenda, 24 calendar and 16 booking PNGs changed. The refreshed [manifest](../app/assets/images/screenshots.json) has 196 entries with no missing or stale files. All 196 matched their archives by content, SHA-256, source, dimensions, device, feature, theme, locale, app version and revision. No separate layout was substituted for a phone, tablet or browser. Physical devices were outside the capture matrix.

### Local device build 359

1 January 2027. [Source quality](https://github.com/Xarber/school-manager/actions/runs/53170928808) passed on `f2c1aa26f456748be322329ce301a0dee3509a83`. Against `b92291c`, measured changed-line and branch coverage was 92.45% and 87.71% for the app, 91.11% and 83.46% for the API. All 196 screenshot references passed with no stale files. The development changelog check found 33 user-facing changes, 494 commits and five earlier releases.

Xcode archived on the external SSD using iPhoneOS SDK 27.1. All 158 pods matched. Package checks confirmed the physical ARM64 target, iOS 16.4 minimum, version 1.1.0, build 359, development channel, expected revision, unsigned status, both languages, OTA disabled and the 56 Apple previews. The inspected JavaScript contained the 48 localized labels and 14 client markers. The four checked server values were absent.

`SchoolManager-1.1.0-testing-359-f2c1aa26f456-ios-unsigned-local.ipa` is 42,592,753 bytes. SHA-256 `48c81e0006a2cb2dba3a892147b677e51434a043a6ea577ad80fd197c915c342` matched before and after the exclusive copy into iCloud Downloads/IPAs. iCloud reported uploaded with no conflict at 17:24 UTC. Removed the temporary compiler link after verifying its destination and kept build 334. This local build is separate from the GitHub package. It needs signing and was not installed on a physical iPhone.

### Web client 359 and the previous version

SM-74, SM-80, SM-82, SM-86 and SM-114 to SM-123. 1 January 2027, `f2c1aa26f456748be322329ce301a0dee3509a83`. The [testing export](https://github.com/Xarber/school-manager/actions/runs/53171365618) passed 95/95 browser tests. In Chromium on loopback the mobile guest measured 592 ms LCP, 48 ms INP, 0.0030 CLS and 1,147,966 bytes of initial gzip-compressed JavaScript. The previous [334 lab sample](#development-build-334) measured 1,250,291 bytes. These samples do not predict performance on a specific phone or network.

- Downloaded the exact candidate from the workflow. All 84 desktop and web previews matched. The bundle check found the expected 48 localized labels and 14 service markers. Four checked server values were absent.
- With copies of 334 and 359 behind the same local origin, switched forward, then repeated in reverse. The lesson, unsaved draft and offline reload passed in both directions. Two tabs with one test session delivered their two distinct queued messages once each in both orders. All four scenarios used isolated fixtures.
- On the staged address and then [the active address](OPERATIONS.md#development-website-at-f2c1aa2), a clean Chrome 159 profile opened the sample class offline after loading the worker. Space marked an assignment done and selected an exam. The added subject disappeared on offline reload. Changed the booking to 15 April and checked that Calendar selected the same day. Sent a sample message, typed a draft and visited the feed. Posting a sample update retained the unsent chat draft. Grades and Study opened. The draft was absent from both local and session storage.
- Closed the sample and skipped the introduction. Checked both empty day headings, the date opened from Home, month paging and keyboard selection at 320 px. No page errors or outgoing writes were observed in either guest run. The signed-in class post, privacy and study-draft tests in the complete browser suite used an isolated API. They did not send anything to a live class.

### Signed-in upgrade from a cached directory

1 January 2027, SM-02, SM-84, SM-106, SM-109, SM-114 and SM-116. Both installed web checks at `f2c1aa2` passed. [Chrome on Android](https://github.com/Xarber/school-manager/actions/runs/53171365696) opened the stand-alone guest from the launcher with the server running and after shutdown. [Safari on iPhone and iPad simulators](https://github.com/Xarber/school-manager/actions/runs/53171365597) installed the site, then reopened it offline after backgrounding and after force quit.

The integrated browser had a signed-in copy with the old school name, city or domain search. In a separate tab with no edits, chose **Profile → Settings → Updates and history → Update and reload** and confirmed. The session, visible full name, username and loaded photo remained. **Schools** had My schools, an empty institutional email field, a disabled send button, Check a badge and an administrator link. Directory search and Create school were inside Manage schools. Home → Tomorrow opened 2 January and the selected cell, heading and URL all agreed. No verification email, badge, enrollment, post or account change was requested. No profile details or screenshots from that account were retained.

Both versions in that update displayed the default build number 2 even though their content differed. The development export provided the deployment ID and Git revision but omitted the workflow number. Track this discrepancy separately in SM-124.

### Testing web build labels

SM-124, UADS-REL-044. [The earlier web run](https://github.com/Xarber/school-manager/actions/runs/53171365618) had workflow number 360. The [signed-in upgrade](#signed-in-upgrade-from-a-cached-directory) identified the fallback 2. A new browser assertion against that unmodified export failed to find the expected Development build 361. Both the workflow check and build identity test failed before the change.

The corrected workflow sets the number before the final web export and keeps the separate delivery ID. The preview and packaging tests passed 31/31. A run numbered 360 returned 361 for both attempts in the configuration check. The tests also check the minimum, malformed inputs and an excessive number. All 399 app tests, TypeScript, targeted lint, YAML parsing and the shell syntax of the 23 run steps passed. The next export confirmed the visible number.

The [web preview](https://github.com/Xarber/school-manager/actions/runs/53175694992) passed 95/95 browser tests at `97b8ab0`. LCP 880 ms, INP 40 ms, CLS 0.0030, initial gzip JavaScript 1,148,063 bytes. Verified the downloaded package's 84 desktop and web images and the service markers, then read **1.1.0 · Build 363 · Development** in Settings offline. Both directions of the two-client upgrade and chat checks passed between the live `f2c1aa2` and the exported `97b8ab0`. The user-visible number and draft retention checks both passed. Held the alias at `f2c1aa2` after discovering the separate repeat-visit issue below.

### Returning from Home to the same date

1 January 2027, SM-125. In the 359 APK on Android 16, open Today from Home, swipe to the next month, choose the 15th, page back, then reopen Today from Home. January was visible but the list still said Monday, February 15. Android reported no selected day in the visible month. This also reproduced in a touch browser with both the 359 and 363 exports. The ordinary tab switch correctly kept February 15.

The mounted calendar took its initial selection only from the date. A second request for that date was indistinguishable from an ordinary tab switch. A short sequence number now identifies explicit Home visits. [Local route parameters](https://docs.expo.dev/router/reference/url-parameters/) carry the day and optional visit number. The screen keeps the data subscriptions while resetting the cursor and detail pane together. Existing date-only links still work.

The new heading test failed before the change. All 14 agenda view and activity tests passed afterwards, along with TypeScript and targeted lint. The repeat shortcut is now covered in the browser, iOS and Android guest suites. Run these against the corrected clients before closing SM-125.

### Empty and active post editors

1 January, SM-126. On an empty composer, the 363 browser export rendered an extra disabled Post button at 375 × 720. The new browser case failed as expected before the change. It checks both scopes, whitespace, the attachment menu, keeping the writing width and hiding the action after clearing a draft.

The field and attachment control now stay together as text changes. A short landscape keyboard still gets a single-row layout. A test input using React DOM's keyboard polyfill threw during a simulated key press. Passing the same native key shape as the component accepts fixed the test setup. The browser test still uses a real Tab key. All 45 composer, school and media unit tests, targeted lint and TypeScript passed. Check the corrected export on both screen widths, refresh the feed captures and repeat the native keyboard check.

### Class notices in Messages

On 1 January the previous development export at `97b8ab0` navigated from the class conversation to `/registry/comunications/all`. A second class did not offer the tab at all. The new reader reuses the Registry controls inside the selected room. Private messages keep their own draft across class tabs.

The focused school and managed hook run passed 33 tests, including role changes between two different classes, local class and sign-out. Type checking and focused lint passed. The browser regression opens a second class, checks the URL and active class, moves between the tabs, delivers a private response, checks the classmate and teacher views and creates and removes a separate fixture notice. Run it against the next testing export. All records belong to the isolated browser lab.

### Bottom composer in both feeds

On 1 January an isolated mobile browser on the previous `97b8ab0` export placed the school field 68 px from the top. Scrolling to a lower reply sent its top edge to −766 px. Both position regressions failed as expected. The field now lives below the list. The frame reports its available height independently of the list and the attachment panel scrolls within the remaining space.

The first focused run passed 56 school, composer, media and sample-class tests. Type checking caught that the installed list type accepts an absent header as `undefined`. Corrected it, then type checking and focused lint passed. The browser cases check both feeds at 375 px, editing, attachment menus, keyboard focus, a 125 px landscape viewport and a zoomed reply below the fold. Native checks use the isolated keyboard steps. Recheck all against the new clients before replacing the development website.

### Native feed and notice checks

The preview client mounts the production timeline in each mode and the student notice list with a fixed class, no online provider and no real submissions. The controller reads the empty field’s position, confirms Publish is absent, types into the draft and compares the button’s lower edge with the software keyboard. It also checks that the notice can open in the class and the draft is still there after changing tabs. Only the test target writes the extra captures. A missing, malformed or duplicate native capture fails collection.

On 1 January all 402 client tests and 64 device tooling tests passed. TypeScript, focused lint and both Apple UI test files passed static checks. The command-line toolchain could not find a simulator SDK, so the Swift check used the iOS Simulator SDK and XCTest frameworks inside Xcode on the external drive. The hosted runs exercise the actual controls.

### Development build 359

1 January 2027. Version 1.1.0, testing revision `f2c1aa26f456748be322329ce301a0dee3509a83`. All four [native jobs](https://github.com/Xarber/school-manager/actions/runs/53171365006) passed. The hosted archives and the files inside matched their recorded hashes. The local unsigned build has [separate provenance](#local-device-build-359).

| Package | Artifact | File SHA-256 |
| --- | --- | --- |
| Simulator app | [18415008766](https://github.com/Xarber/school-manager/actions/runs/53171365006/artifacts/18415008766) | `d80744a050783dc78ee7e9614fdbcc53207fe77da53050f541545e86b95d21ab` |
| Unsigned device IPA | [18414684514](https://github.com/Xarber/school-manager/actions/runs/53171365006/artifacts/18414684514) | `495e0a300df208423b578096e45f3beeea73ab25b3f10b0658bb0d2097d372d9` |
| Universal APK | [18414533551](https://github.com/Xarber/school-manager/actions/runs/53171365006/artifacts/18414533551) | `838e094457dd33b37647c39537c668afe971ed09cd16fb120881e1a138b91c87` |
| Android App Bundle | [18414754333](https://github.com/Xarber/school-manager/actions/runs/53171365006/artifacts/18414754333) | `5786138277a00a45bccc5cfbc15304b4a2157fa7af8c4814dc9b41fb0c5cb835` |

Both Apple packages target arm64 and iOS 16.4 or newer. The device package is unsigned. The universal APK and the AAB target Android API 24 and include arm64-v8a, armeabi-v7a, x86 and x86_64. The testing certificates match. Java warned about SHA1withRSA in the Android test certificate. Neither Android file is a release candidate. Each bundle contains the expected 56 screenshots, verified by decoded pixels where the Android packer rewrote the PNG. The 48 translated labels and 14 client markers matched and the four checked server values were absent.

The hosted iOS Simulator guest flow took 52.897 seconds. On the hosted Android emulator the tour and cold reopen reached first display in 1,926 and 1,842 ms. Their frame medians were 95.36 and 102.66 ms with 60/75 and 22/27 deadlines missed. The two PSS samples were 140.20 and 140.25 MiB. Keep these software-rendered measurements separate from the host GPU comparison.

### Pixel after the calendar update

On 1 January the original offline Android 16 ARM Pixel 7 emulator upgraded in place from 334 to 359. Launch took 424 ms and retained the guest’s homework and study work. At 175% text and 360 dp with 200% text the week could move to both Monday and Sunday. Portrait, landscape and tab changes passed. The 4B booking, date, close and reopen gestures now landed inside the app. A new [return to Today problem](#returning-from-home-to-the-same-date) was reproduced independently.

A personal exam, grade goal of 8.5 and homework details survived a force-stop. Only those test records were then removed. The isolated 4B grade target, practice sheet, class message, school post and return to a draft worked. Closing 4B cleared its changes.

The [comparison procedure](#pixel-comparison-before-the-calendar-update) used the same Apple M4 host graphics, 60 Hz and airplane mode. Each navigation trial included the entire transition. The twelve destination checks settled within the measured upper bounds of 126.37–132.912 ms. The median time to submit the frame was 1.467 ms with a 4.94 ms maximum. The GPU completion median was 16.949 ms.

| 359 on Pixel | Frames | Late | Median of trial medians | Worst trial p95 | Highest sampled PSS |
| --- | ---: | ---: | ---: | ---: | ---: |
| 12 tab switches | 384 | 14 | 16.955 ms | 17.56 ms | 140.88 MiB |
| Six Settings swipes | 381 | 13 | 16.995 ms | 20.21 ms | 142.29 MiB |
| Six Android Settings swipes | 337 | 8 | 17.000 ms | 35.57 ms | 46.17 MiB |

Two first frames and all twelve second frames were late on tab changes. The repeatable 16.7 ms target still fails on this emulator. No physical GPU, peak-memory or battery result is inferred.

### Posts and Notices on the development website

1 January 2027, SM-125–128. [Source checks](https://github.com/Xarber/school-manager/actions/runs/53181821707) and [98 browser cases](https://github.com/Xarber/school-manager/actions/runs/53182151289) passed at `a7949d474dbf8f0215430a7e562fd8d56f9f9d04`. The latter used the exported app, isolated accounts and test storage. The Chromium loopback sample measured LCP of 648 ms, INP of 48 ms and CLS of 0.0030. Initial JavaScript was 1,152,819 bytes compressed. These timings describe the lab run only.

- An empty school or class feed editor stays below the list. Spaces alone do not enable Post. Typing reveals the audience and action. Clearing the draft restores the original position. A reply reached by scrolling keeps the list in place, focuses the field and allows keyboard navigation to attachments and Post.
- With a simulated 125 px of visible height, the audience, draft and action remain above the keyboard in both rooms. This measures the browser viewport response. Native keyboard evidence is separate.
- A student opens Notices in a second class without changing the address or Home selection. A draft survives a trip to Posts and back. A classmate cannot read the response. A teacher sees it, then adds and removes a separate test notice. The independent Registry notice screen remains available.
- Opening Today from Home works again after picking another date in Calendar. Switching tabs normally keeps the chosen date.

The [desktop run](https://github.com/Xarber/school-manager/actions/runs/53182152118) and the two web sizes each returned 28 captures. Four chat and four feed captures changed per size. The 20 other PNGs in each group matched the previous set byte for byte.

### Narrow writing space

SM-129, 1 January. On the `a7949d4` export, a 320 × 576 viewport with 194 px visible above the keyboard exposed a shortcoming in the original visibility check. Measured inside the field, subtracting its left and right padding, there were 27 CSS px for an English draft. The longer Italian audience and action left zero usable pixels with the counter showing. The app retained the text. A 3,955-character draft in both feeds confirmed the problem.

The [updated regression](../app/scripts/ci/browser-app.test.js) needs at least 120 px for actual typing. It checks both feeds, the remaining count, the audience, focus and Post while the viewport changes. The composer measures its own room, including a split inbox. The short school header keeps its Back and Refresh controls. The focused DOM check covers a change in room width without changing the window or replacing the input.

In Chrome 159 on macOS, the first export also passed six light and six dark screen checks across class posts, school posts, two active composers and the private notice. In each theme the text scan measured 151 painted samples. The lowest observed contrast ratios were 5.44 in light mode and 6.45 in dark mode. The visible-name review flags were icon glyphs with corresponding named buttons, including Back, Refresh, attachment and post menus. This does not establish screen reader support on physical devices.

The Italian keyboard experiment initially checked an exact text match immediately after Ctrl-Enter. The text area itself matched. Waiting for the new article before inspecting the cleared field confirmed delivery in both rooms. Separate search, event, private response and tab checks passed. All submissions used isolated accounts.

The new compact layout passed TypeScript, focused lint, 36 focused tests and the 403-test app suite. The [first Android run](https://github.com/Xarber/school-manager/actions/runs/53182152322) exercised school and class typing and notice return on the phone and tablet. The new narrow layout needs fresh browser and device runs.

### Android guest calendar driver

SM-130, 1 January. The [guest workflow](https://github.com/Xarber/school-manager/actions/runs/53182151586) reached the second Today visit after sample homework, the exam and reset. The driver read a UI XML element with a string index and raised `TypeError: element indices must be integers`. That run provides no verdict on the repeated shortcut.

`check_agenda` now reads the date label using the element's attribute getter and locates it again in the new screen tree. The new controller test reproduced the exception, then passed with the correction. It accepts a fresh selected element and rejects a stale selection. All 65 controller tests passed with `python3 -B -m unittest test_device_previews` from `scripts/`. The device run remains separate.

### Two different audiences on one connection

SM-125–130, 1 January 2027. The [updated export](https://github.com/Xarber/school-manager/actions/runs/53185615255) at `ab2053eaecfd6630e22b45fdead67b15f8a0e2ce` passed 98 Chromium cases on Linux and the same 98 in Chrome 159 on macOS. The [quality run](https://github.com/Xarber/school-manager/actions/runs/53185214501) measured 92.46% changed lines and 87.69% changed branches in the client against `b92291c`. These numbers describe the wider branch. They do not measure platform controls.

- Paired tests kept a draft on screen through five widths. Whitespace left Post hidden. A composition key event sent nothing. Holding Enter on Post during a 350 ms delay sent one item in each room. In 26 Italian cases a 3,955-character draft kept 139–297 CSS px of writing width. At 320 × 195 the text had 139 px instead of zero. The label, input and submit button stayed in the simulated viewport. The insertion point remained at the end.
- For each theme, six views produced 151 text contrast samples. The minimum measured values were 5.44 in light mode and 6.45 in dark. The visible-name checks flagged private-use icon glyphs on labelled controls. These were checked separately. Neither the samples nor the automation establish physical screen reader coverage.
- Each room received 150 simulated posts in three batches. Typing 57 characters and refreshing kept the scroll offset within 3 px and retained the draft. The browser reported no long tasks during typing. Chrome rendered 51 school and 47 class articles at that point. This measures client rendering with intercepted responses.
- Opened a notice from the roster, queued a reply to a class post and a private reply to the teacher, then reconnected. A second student could see the post with its parent and no private answer. The teacher saw one private answer. The original chat was unchanged. Back closed the notice, then returned to the same roster. The combined regression passed separately against this export. The fixture uses disposable accounts and never posts to a real school.
- Replayed a two-tab conversation and an offline lesson with an unfinished draft between `f2c1aa2` and `ab2053e` in both directions. Each message arrived once. Both simulated camera checks decoded a rendered badge. The [Android guest](https://github.com/Xarber/school-manager/actions/runs/53185615334) passed the repeated Today visit after the XML driver fix. Both [Pixel sizes](https://github.com/Xarber/school-manager/actions/runs/53185615168) retained the class draft after opening a notice. The earlier [Apple run](https://github.com/Xarber/school-manager/actions/runs/53182151491) at `a7949d4` passed on iPhone and iPad simulators. Guest class changes after this point need their own run.

### The sample post field on a small phone

SM-131, 1 January. On the `ab2053e` web export the sample school editor started at y=950 in a 568 px window and at y=842 in an 852 px window. After filling it, the top of Post was still 4 px below the window. The desktop 1366 × 800 control case was visible. The new browser regression failed on the old placement before any scripted focus or scrolling.

The 4B tests use the in-memory session. They check separate drafts in chat and both feeds, the class quote, the selected notice, navigation back to the class, reset and absence of outgoing POST requests. The notice fixtures cannot start private answer synchronization. Separate device checks locate the empty editor before typing, read a notice and check the class draft again before opening School feed. The native drivers use the test-only phone or simulator installation.

The [browser run at aab8eb9](https://github.com/Xarber/school-manager/actions/runs/53189433514) passed all 100 scenarios. On that exact export the guest school field started at y=509, 793, 355 and 741 in 320 × 568, 393 × 852, 896 × 414 and 1366 × 800 windows. The bottom of **Post** stayed inside each window. Ten touch paths covered both rooms in five phone and tablet sizes, English and Italian, light and dark. Changing the simulated keyboard height and pan retained the selection and draft. With simulated zoom the editor could change height but its bottom edge stayed put. At normal scale the full height returned. Offline 4B navigation, writing, booking and closing the sample produced no write requests. These are isolated Chrome checks with sample data.

### Writing a private answer in landscape

SM-132, 1 January. On the `ab2053e` web export, scrolling a private answer into view left 26 px visible at 868 × 395 with 137 px above the keyboard and only 14 px at 896 × 414 with 125 px. At 320 × 568 the answer could disappear on keyboard resize until you scrolled manually. The new browser case timed out waiting for both edges of the focused answer on this older version.

`ClassNoticeRoom` keeps the tab strip and uses the same compact state as Posts. When the board resizes, `utils/revealEditor.ts` scrolls the focused field within its own notice board. A focused search in another pane and user-controlled browser zoom are left alone. The field keeps its identity and the reply still belongs to the selected class, notice and revision. See the [React Native 0.88 element API](https://reactnative.dev/docs/0.88/element-nodes) and [ScrollView](https://reactnative.dev/docs/0.88/scrollview).

The four unit cases use injected platform APIs and a DOM fixture, including an editor outside the board. The browser regression checks both edges with hit testing after the keyboard changes, the active class tab, the cursor range and reopening the answer. Actual on-device keyboard behavior needs separate evidence.

The native preview uses the same `NoticeBoard` scroll view and `NoticeAnswer` field. No account data or message delivery service is attached. After the keyboard appears it constrains the board to 70 logical units, the space left in the 125 px case after the tabs and inset. The device controller enters a local draft and checks that the active field is inside the board and above the keyboard. An Android regression rejects clipped accessibility bounds even when the element is still present. This deliberately tight fixture supplements the normal class and school views. It does not simulate sending a real answer or constitute a physical-device rotation check.

### Following an edit on the iPhone

SM-133, testing only. The [Intel Mac preview](https://github.com/Xarber/school-manager/actions/runs/53197509717/job/164736826989) at `83dc85e` produced 28 iPhone tour images and passed the photo, video and voice checks. The keyboard opened. After the controller sent four digits to the message field, line 36 of `scripts/IconUITests.swift` timed out waiting for **Draft ready**. The test stopped before it could exercise the post fields.

The isolated failure screenshot (artifact 18428745631) shows all four digits, the insertion point after the last digit, **Draft ready** and the software keyboard. The time of the label change is unknown. The same run passed on the iPad A16. The earlier guest test entered text one character at a time. We tried this approach in a separate model, then kept the original rapid input after reviewing the screen.

`checkDraft` now allows up to 30 seconds for the label, returning immediately when ready. It requires the complete native field value as well, including the school mention and the draft after reopening Posts. Missing, incomplete or reordered text still fails. Failure output contains field identity, length and two comparison results. No retry or submit can conceal an incorrect value. The existing log filter in `scripts/simulator_ui.py` retains three measurements from the isolated preview. They show the bottom of each Post button, the top of the keyboard and the private field’s height.

Both simulator test files passed Swift type checking for iOS 16.4 on the external drive. All 67 controller tests passed. A separate Swift exercise using synthetic field values and timing passed all 36 cases. It covered four drafts with immediate, delayed and missing confirmations plus absent, truncated, duplicated and reordered text. A separate log check retained all three geometry labels.

Repeat the hosted Apple preview on both sizes and check all five acknowledgements, including the return from a class notice. The retry changes only the simulator controller and these notes.

### Posted, replied and reconnected

1 January 2027, SM-125–132, `83dc85e3d4c076c940176b9027e10be911318eb0`. The [source checks](https://github.com/Xarber/school-manager/actions/runs/53191970884) and [browser preview](https://github.com/Xarber/school-manager/actions/runs/53192300743) passed. The hosted checks ran 101 browser cases and an offline installation check. The local runs below used the same exported application in Chrome 159 on macOS, with fictitious members and a separate school service. Nothing was posted to a real school.

**Private replies.** The regression now checks the top and bottom of the actual text area after a keyboard resize. At the six window sizes below the focused editor and selected text stayed visible without scrolling. In the 320 px case scrolling manually could recover the field on the old version.

| Window | Space above keyboard | Old visible height | New visible height |
| --- | ---: | ---: | ---: |
| 393 × 852 | 462 px | 96 px | 96 px |
| 320 × 568 | 240 px | 0 px | 96 px |
| 844 × 390 | 166 px | 55 px | 52 px |
| 868 × 395 | 137 px | 26 px | 52 px |
| 896 × 414 | 125 px | 14 px | 52 px |
| 820 × 1180 | 447 px | 96 px | 96 px |

In the three landscape cases the entire 52 px field fits below the tabs. The older 96 px box was only partly visible. The class list, chosen conversation and Home selection remained separate. The back arrow closed the individual notice before leaving the room.

**Posting and delivery.** A 3,955-character Italian draft retained the cursor, audience, text and publish control across 26 keyboard layouts. Actual space for text was 139–297 px. A composition event did not submit text. Holding the shortcut posted once. A queued class reply and a private answer reconnected to the correct readers without changing the two earlier chat messages. The teacher saw one private answer. Another student saw only the class reply. The draft stayed in its own notice after changing tabs and classes.

**4B.** The editor and **Post** button cleared the lower edge at 320 × 568, 393 × 852, 896 × 414 and 1366 × 800. The ten touch paths through both rooms retained the text selection while the visible viewport moved. The separate offline sample, onboarding, restored booking and Settings check made no write requests. Two tabs with `f2c1aa2` and `83dc85e` exchanged two test messages exactly once in either upgrade direction. Each direction kept the offline lesson and unfinished draft across a reload.

**Readability and load.** The two themes each had 151 measured text samples across six views. The lowest ratio was 5.44 in light mode and 6.45 in dark. The icon names were checked separately from readable labels. With 150 posts per room, a 57-character draft and refresh preserved the reading position within 3 px. Chrome rendered 51 school articles and 47 class articles at the sampled positions. Its observer recorded no long task while typing. The hosted startup sample recorded LCP 616 ms, INP 32 ms, CLS 0.00302 and 1,157,410 bytes of compressed entry JavaScript. The service worker made 19 requests for 179 cached files. These figures describe the isolated test environment.

**Joining a school.** At 320 and 844 px a student joined by email. A different student verified the rendered QR code using a simulated camera. Both streams closed. No live mailbox, physical camera or transfer between real X-Center ID accounts was used.

### Native posting and the short notice board

SM-126–132. The [Pixel phone and tablet](https://github.com/Xarber/school-manager/actions/runs/53192300284) and [iPhone and iPad](https://github.com/Xarber/school-manager/actions/runs/53207840729) previews used controlled school and class data. Both editors opened at the bottom with no publish button for an empty draft. The school reply retained the author’s handle during typing. On the iPhone the bottom edge of each Post button sat 56 pt above the keyboard. On the iPad the gap was 67 pt. The class test kept its draft through **Avvisi → Laboratorio → Post**. No class, school or private reply was sent.

| Device | Height of the private answer | Visible board |
| --- | ---: | ---: |
| Pixel phone emulator | 137 px | 184 px |
| Pixel tablet emulator | 104 px | 140 px |
| iPhone simulator | 50 pt | 70 pt |
| iPad simulator | 50 pt | 70 pt |

Both edges of each field were inside the board above the keyboard. The Android controller also checked the unclipped height. The Apple controller used the field and scroll view frames. The board test uses the same answer control and scroll view as a signed-in class, with 70 logical units left for the board. The 20 school captures from these four devices include the full rooms before the isolated typing tests.

The [Android guest](https://github.com/Xarber/school-manager/actions/runs/53192300422) and [iPhone and iPad guest](https://github.com/Xarber/school-manager/actions/runs/53192300717) runs exercised the sample class without an account. Both Apple tests returned to the draft after opening a notice, then exercised the school field and reopened a saved offline lesson. On Android the 16 sp text grew from 42 to 67 px at a 1.75 font scale. The test restored the default and reopened a saved offline lesson after a cold start. This is separate from the resettable 4B sample and from the performance comparison on the SSD.

Source `83dc85e3d4c076c940176b9027e10be911318eb0`. The Apple preview used `224c8eb9bdf0953ee98a97ae1596c995cd9cd1ed`. The [older iPad run](https://github.com/Xarber/school-manager/actions/runs/53189452259) timed out before it produced the final iPad manifest. We excluded it. GitHub could not assign a Mac to the [first Apple capture request](https://github.com/Xarber/school-manager/actions/runs/53192486106) or the [retry](https://github.com/Xarber/school-manager/actions/runs/53195663569). On the [Intel Mac](#following-an-edit-on-the-iphone) the iPhone test missed the draft confirmation. The repeated preview required both the exact field and the label. Only the successful preview archives listed above supplied device images. These are emulators and simulators. Physical keyboards, assistive technologies and real account delivery on a phone still require separate testing.

The seven tour archives supplied 28 captures per device category in both languages and both themes. Of the 196 checked files, the 56 chat and feed images changed. The 140 browser, desktop and Android captures came from `83dc85e`. Only the Apple test controller and notes changed before the final two sets at `224c8eb`. The app and assets were identical between those revisions. Each imported file matched its archive entry, hash, dimensions and source, with zero stale or pending entries. The standalone review gallery included 247 unique captures, 30 on the Posts page. The offline checks exercised keyboard controls, layout and PNG downloads without requests to a remote server.

### Development build 390

2027-01-01 UTC. Testing 1.1.0 at `f156d9150a9c7f956e7766b394e2cd815cb0a33d`. The [four native jobs](https://github.com/Xarber/school-manager/actions/runs/53212921592) used the same application revision and the reviewed tour. The downloaded archives matched GitHub’s integrity records. The checksums below refer to the extracted packages.

| Package | Artifact | Bytes | File SHA-256 |
| --- | --- | ---: | --- |
| Simulator app | [18431572383](https://github.com/Xarber/school-manager/actions/runs/53212921592/artifacts/18431572383) | 42,486,943 | `a99bbaf2cb419108029da2377592b0c991852c05a33f975b81dc5e4c5f842bf2` |
| Unsigned device IPA | [18431767194](https://github.com/Xarber/school-manager/actions/runs/53212921592/artifacts/18431767194) | 39,840,187 | `1b5c9acf1c9523b83672d3abe0bb0d61979b5c6f363c008d4db1c98b9b707ab1` |
| Android universal APK | [18432605782](https://github.com/Xarber/school-manager/actions/runs/53212921592/artifacts/18432605782) | 255,929,019 | `e475527a734b97383a8b35eeb12ec0e8044897e240397460bf5f25008cb3bb22` |
| Android App Bundle | [18432500640](https://github.com/Xarber/school-manager/actions/runs/53212921592/artifacts/18432500640) | 190,033,703 | `65ea2f4a6c11723b8545cdaa74d23393c82a5d4ecbe04c956053d1b2d6fc3b07` |

The hosted iPhone Simulator launched the embedded app and the Android emulator reopened the guest class. The local inspectors verified the device and simulator formats, arm64, Android’s four architectures and the test signature on both Android files. A separate comparison decoded all 56 Android images. Both Apple archives contained the matching Apple captures. The Android test key is unsuitable for a release. The iPhone IPA needs signing before installation.

### Local device build 390

The local iPhone and iPad build used the same revision, version and build number on the external SSD. The 158 locked CocoaPods entries matched. The device IPA contains the standalone JavaScript, the current 56 Apple screenshots and both languages. It is unsigned and needs signing for installation. The local archive and hosted archive have separate hashes.

iCloud Drive confirmed upload at 2027-01-01T23:08:51.000Z UTC with no reported conflict. The file in **Downloads → IPAs** contains 42,625,156 bytes. Its SHA-256 is `711c877d3d8606d188b2481778126c7be333c419e0c79f94bcf8de19bfccdb90`. The previous IPA remains available. Cloud status records the local provider’s acknowledgement and does not establish a download on another device.

### Web build 393

[Testing web run 53212921940](https://github.com/Xarber/school-manager/actions/runs/53212921940) passed 101 browser cases at `f156d91` on 1 January. Largest Contentful Paint took 712 ms. Layout shift was 0.0031 or less and interaction latency was 48 ms. The initial compressed JavaScript was 1,157,611 bytes. The offline shell used 19 requests for 179 files.

Eleven additional cases exercised the delivered website locally with isolated accounts. These covered old account linking, grade review, school email, badges and transfer. Two upgrade cases and two rollback cases kept work and drafts. The staged site and [development site](OPERATIONS.md#development-website-at-f156d91) displayed build 393 in Settings. A fresh 390 × 844 phone browser opened the sample, quoted a post, switched into class Notices and back, and kept class, school and chat drafts separate. The editor ended at 831 px. The isolated sample could change homework, grades and bookings while offline, then reset, without a write to the real service.

[Android installation](https://github.com/Xarber/school-manager/actions/runs/53212921624) passed from Chrome, including offline launch. [Apple installation](https://github.com/Xarber/school-manager/actions/runs/53212921634) passed on iPad. On iPhone the Safari Start Page remained on screen after initial setup, exposing three web views. The driver previously retried only when there were none. SM-138 allows a single retry from Safari's own Start Page, keeping the assertion on the real landing page and the full installation sequence.

### Pixel after the posting update

On 1 January at 23:42 UTC the Android 16 ARM emulator on Apple M4 host graphics upgraded the isolated test install from 359 to 390. A cold start took 508 ms. Twelve destination checks reached the right tab in 169–222 ms. The highest sampled PSS across tab and app settings trials was 146.57 MiB. The budget is 350 MiB. This sampling does not measure continuous peaks.

| Frame completion | Median of trial medians | Missed Android deadlines |
| --- | ---: | ---: |
| 359, twelve tab changes | 16.955 ms | 14 of 384 |
| 390, twelve tab changes | 17.075 ms | 7 of 376 |
| 390, six Settings swipes | 17.080 ms | 15 of 382 |
| Android Settings, six swipes | 17.040 ms | 10 of 334 |

The 16.7 ms target was missed. The project owner approved this emulator timing exception for 1.1.0 at 23:46 UTC. Only this measurement is waived. Recheck on Android hardware when available. Hardware smoothness and battery use remain unknown. Both the failed measurement and the original budget are retained.

### Production transition from 1.0.5

The previous production export wrote an empty ID under the local class key. Replaying a first visit in an isolated browser produced a missing-work error on the new Home screen. The regression case failed before `f9719a1`. Eight focused tests cover the previous class, concurrent readers and creation. No real records were modified.

The existing Expo-managed Android certificate matched the package registration and passed a local sign and verify check. The new GitHub environment allows only beta and master. The release inspector checks the public pin separately. The public 1.0.5 APK was signed with the Expo debug key. A 359 to 390 upgrade uses the same test key and does not prove that the older APK can be replaced by the production build. [Signing procedure](RELEASES.md#candidate-and-release-evidence).

For `fcecaeb`, 412 client tests, lint, type checking, 67 preview-controller cases, 13 package-inspector tests, Swift parsing and both release-note ranges passed locally. The first client run blocked Expo from rewriting a generated icon type. The repeat allowed just that file and confirmed its digest was unchanged. These source checks precede the hosted release tests.

### Rollback and recovery before 1.1.0

On 2 January 2027, [the browser candidate](https://github.com/Xarber/school-manager/actions/runs/53219325297) at `5919982` passed 102 hosted browser tests. In a separate, isolated Chrome profile, the retained production export of 1.0.5 created an offline account and selected Offline Class. The candidate waited for the old page to close before activating. It retained the profile and corrected the empty class ID. With the network off, the class accepted Geometry and a lesson. Both survived a reload.

After reconnecting, the same browser switched back to the saved 1.0.5 worker and Home screen. The class, subject and lesson records matched the saved values. Returning to 1.1.0 restored the same lesson, even after another offline reload. Both switches used a local copy of each export. No production alias or real account was changed.

On the Android 16 emulator, the 359 to 390 upgrade also retained the test classroom. Six scrolls in each ten-post feed kept the composer within one pixel of its original position. Class Notices and 175% text preserved the draft. Landscape text entry used Android’s full-screen editor and returned the draft on Done. These checks cover the test packages on an emulator. The signed release uses a different installation.

[Source validation](https://github.com/Xarber/school-manager/actions/runs/53219010768) for `5919982` passed 412 client tests and 168 API tests. Changed-line and changed-branch coverage against `b92291c` was 92.5% and 87.81% on the client and 91.11% and 83.46% on the server. Both dependency audits reported zero findings.

A separate cold-start check closed Chrome after the installed window confirmed its offline files, stopped the local HTTP server and verified that it could no longer answer. Three independent browser processes reused the same isolated profile. On every launch the service worker supplied the entry document. A subject created offline on the first launch was still present on the second and third. This is Chrome evidence only.

### First device attempts on 2 January

- [Android preview, attempt 1](https://github.com/Xarber/school-manager/actions/runs/53219325280/attempts/1). Phone passed. On the tablet the class draft survived opening Notices. After the Post tap the test expected the private answer field. The failure image showed the launcher and the crash log was empty. The cause was undetermined.
- [Safari, attempt 1](https://github.com/Xarber/school-manager/actions/runs/53219325213/attempts/1). Both installations confirmed offline files in the Home Screen window. After shutdown of the preview server, the iPhone showed a connection error on its first cold start. On iPad the Start Page retry worked and both offline launches passed.
- [Guest on Android](https://github.com/Xarber/school-manager/actions/runs/53219325373). The standalone guest completed the introduction, subject, lesson and time-picker flows. Deletion, restoration and cold reopen passed.

The failed runs retained their original evidence. Repeat the two failed jobs on fresh devices at the same revision. Neither result qualifies for the Android frame-time exception.

### Release previews at 5919982

All eight hosted checks completed on 2 January 2027, before packaging.

| Check | Result |
| --- | --- |
| [Chrome](https://github.com/Xarber/school-manager/actions/runs/53219325297) and [desktop WebKit](https://github.com/Xarber/school-manager/actions/runs/53219325395) | 102 browser cases and the desktop preview passed. |
| [Android phone and tablet](https://github.com/Xarber/school-manager/actions/runs/53219325280/attempts/2) | Both bottom editors, private replies, school verification controls and picker lifecycle passed. The tablet kept the 104 px answer field inside the 140 px board. |
| [iPhone and iPad simulators](https://github.com/Xarber/school-manager/actions/runs/53219325293) | Both previews passed, including the keyboard and appearance checks. |
| [Apple guest](https://github.com/Xarber/school-manager/actions/runs/53219325308) and [Android guest](https://github.com/Xarber/school-manager/actions/runs/53219325373) | The saved lesson reopened on both Apple simulators and the Android phone emulator. |
| [Apple installation](https://github.com/Xarber/school-manager/actions/runs/53219325213/attempts/2) and [Android installation](https://github.com/Xarber/school-manager/actions/runs/53219325439) | Chrome and Safari installed the exported site. Both Apple devices reopened the agenda after backgrounding and after force quit with no server. |

Neither failure from the first attempts recurred in the clean runs. The causes are still unknown. No check was removed or relaxed. A physical phone or tablet was not used.

All seven archives had 28 captures. The imported PNGs, dimensions and hashes matched their source files. The 196 images had no pixel differences from the existing set. `b3fdea4` records the new capture times and revision. Reviewed 20 additional Apple and Android screenshots of the bottom composers, inline Notices and school membership in both appearances. Both release ranges validated 34 user-facing changes against the last stable build at `8b87564`.
