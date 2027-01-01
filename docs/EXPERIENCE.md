# First visit and offline class

The web root shows the product landing page to first-time visitors. Opening the app records the visit and starts the optional tour if needed. Browsers can defer local storage writes during a forced restart. The app also commits a completion receipt to the local IndexedDB database `schoolmanager.visit` before leaving each step. The two keys record entry and the release seen upon dismissal. They contain no account, class or session data. Existing preferences still work, and unavailable or blocked databases cannot keep a visitor on the tour. Returning visitors go to Home. On web, Settings → About School Manager can reopen the landing page. Native starts at the tour or Home. Settings can replay the tour without changing its completion flag. Existing users retain the old first-launch preference.

The offline class can store subjects, lessons, exams with a fixed date, and homework on the current device. It uses dedicated local IDs and does not send account-free records to a server. Shared classes require a valid session and role.

When you edit a downloaded class, subject, lesson, homework assignment or notice, School Manager can [save the change for later](SYNC.md) if the record supports offline editing. It retries under the same account and server when the connection returns. If another person changed the same record, compare the two copies in **Settings → Manage account & data**. Creating a shared record, changing class membership, reserving an exam seat and opening restricted work require a connection.

## Try a sample class

On a computer, the current section stays highlighted in the list on the left. Tab moves between controls. Space marks homework complete or picks a time. Choosing a time still requires a separate confirmation to move your reservation. These keys follow the [checkbox](https://www.w3.org/WAI/ARIA/apg/patterns/checkbox/) and [radio](https://www.w3.org/WAI/ARIA/apg/patterns/radio/) conventions. In grouped choices such as accent colors, use arrow keys to select the next option.

Open [class 4B](https://schoolmanager--development.expo.app/sample-class) from the web landing page, an empty Offline Class on Home or Settings beside Replay introduction. Visitors can try the class before onboarding. Opening it does not mark the introduction complete. Use the menu below the agenda on phones and beside it on wider screens. Change a time under Scheduled exams and return to Calendar to see the reservation. A full slot stays unavailable.

In **Class chat**, start a reply in **Posts** and open the physics notice. Back closes the notice. Tap **Posts** to finish the reply. Try **School feed** to see how a school-wide reply starts with a mention. The two example notices are informational. Only a teacher’s real request for an answer opens the private response form.

The 4B page puts its [safe area](https://docs.expo.dev/versions/v58.0.0/sdk/safe-area-context/) around the planner. In a conversation, `ChatViewport` handles the bottom edge and keyboard. Only the history scrolls past the editor. On larger screens the menu has its own scroll area. Horizontal insets also count toward the space needed for a sidebar. See [the small phone check](TESTING.md#sample-booking-and-the-bottom-navigation-bar) and [Android’s guidance on system bars](https://developer.android.com/develop/ui/views/layout/edge-to-edge).

The route `app/app/sample-class.tsx` owns the entire demo session. The reducer in `app/data/sampleClass.ts` starts with the same fictional week as the screenshot renderer. It reuses the timetable, seat allocator, calendar, grade calculator, chat and feed components. Posts, replies, bookings and homework changes stay in memory. There is no attachment picker, recipient directory, upload callback, notification, account write or sync queue. Closing the route, refreshing it or confirming Reset sample class discards those changes. The service worker can reopen the route using the cached app shell.

The demo has a different purpose from the [local school lab](../app/README.md#try-a-school-with-multiple-roles), which exercises permissions with several test identities. To save your own work without an account, close the sample, enter the app and add a subject on Home.

## Release surfaces

The landing page resolves compatible downloads from GitHub Releases. The PWA install action uses the browser prompt or iOS instructions. When you first open the installed copy, stay connected until the line below **Open web app** says **Ready offline without an account**. You can enter immediately. If preparation is still underway, a short reminder appears on Home until the files are ready. The service worker caches public shell assets and never caches API requests, credentials or other origins. A waiting worker is activated only after the user chooses Reload from Home.

The current window listens for a [controller change](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/controllerchange_event) and checks again on page restoration. It asks only the controlling worker whether every required public URL is present in its own versioned cache. The worker replies with a boolean over a private message port. This check transfers no account data, makes no download and does not activate a waiting update. A missing file, unavailable worker, closed port or timeout leaves the app usable without claiming offline support. An older worker can serve the page without understanding this check. Offline readiness describes the public app files at the time of the check. It cannot guarantee that the OS will retain them indefinitely or that shared work can be edited offline.

Settings provides a local release archive and version-specific notes. Development builds show the reviewed draft separately from the published v1.0.5 entry and earlier reconstructed records. A returning user gets up to three highlights on Home. Skipped releases can contribute a highlight. Dismissal or opening full notes records the release identity. The version footer reveals developer notes after three taps. See [RELEASES.md](RELEASES.md) for channel, package and delivery validation.

## Screenshot evidence

The three-step tour introduces adding a subject, planning a week and booking an exam. The current locale, appearance, platform and device class determine the matching image. When a capture is missing, a labelled live preview shows the same isolated components. No iPhone image is used to illustrate a different target. The original, unversioned iPhone image remains in the historical documentation only.

In Settings, tap the version three times and open Developer Options → Render screenshots. Enable **Sample data**. This mode is confined to that screen. Turning it off, leaving Profile or expiring the developer session removes the preview. Components render the same agenda, calendar, slot selection, messages, school feed, grades or worksheet as normal screens. The chat preview uses the same header, group bubbles and composer as Messages. The school feed preview reuses the post composer and rows. Both text fields are read-only. Their inputs are deterministic fixtures from `app/data/samples.ts` with local sample IDs, no live record lookups, no action handlers and no sync. The preview has no application chrome and does not render real conversations. Choose a theme, screen and capture group. Export one PNG or the archive. Native capture uses the device running the app. A desktop web browser can preview a narrow layout.

In `app`, run `npm run screenshots -- --import <archive.zip>` with an archive from an identified build. The importer validates dimensions, the enumerated filenames, capture method, release, revision and size limits before replacing a target. Review the PNGs. The manual `pwa` check on `testing` supplies `webMobile.zip` and `webDesktop.zip` without a local build. When a local web export is available, point `SCHOOL_PREVIEW` at a loopback HTTP server, optionally set `CHROME_PATH`, and run `npm run capture:web`. This opens fresh Chromium contexts in English and Italian, light and dark, on mobile and desktop viewports and checks the visible Developer Options revision. It uses no existing browser profile or external endpoints. Browser mobile emulation is web evidence only.

The manifest lives at `app/assets/images/screenshots.json`. The importer writes explicit image loaders in `app/data/captureIndex.ts`. A direct [React Native Platform.select](https://docs.expo.dev/guides/tree-shaking/) lets Expo keep only Apple, Android or web assets for the matching bundle. Tauri shares the web renderer. Its desktop images ship with the executable and stay out of the browser's offline cache. The frame resolves just the picture it needs. Run `npm run screenshots -- --index` after a generator change and check with `npm run screenshots`. The additional `-- --release` flag fails on missing variants, changed rendered dependencies or a mismatched release. An ancestor revision is retained only when the rendered dependencies match. A release still needs a visual comparison of each capture with the actual current feature.

## Android text size

On narrow screens the Home row places time above the activity name and keeps multi-line titles readable. The class picker is the class name. Both day headings open the matching calendar date. Each activity has a single spoken label without icon characters.

The Android bottom bar shows all labels when there is room, then only the selected label. At less than 270 layout units after text scaling even the active label can be truncated. Here the bar keeps the icons, the title above the page and the full accessibility label on every tab. iOS retains its system tab treatment.

Changing the system text size can recreate the Android activity while a student is typing. The Expo plugin `withAndroidFontScale` adds `fontScale` to the main activity’s existing configuration flags. React Native 0.88.2 forwards the configuration through `ReactHostImpl.onConfigurationChanged` and `ReactSurfaceImpl`. With unchanged window bounds, Fabric can reuse the previous line heights. On a live change, the activity sends one `schoolManagerTextSize` event with [Android’s size conversions](https://developer.android.com/about/versions/14/features#non-linear-font-scaling) and [line measurements](https://developer.android.com/reference/android/graphics/Paint.FontMetricsInt). `Typography.android.tsx` applies those values to mounted labels and editors. The measured sizes already include the preference, so these controls [skip a second scaling pass](https://reactnative.dev/docs/0.88/text#allowfontscaling). The editor keeps its selection and reserves space for the text and padding. Launch, iOS and web use the original React Native sizing. Review the live adjustment when upgrading React Native. The [runtime check](TESTING.md#android-editor-measurements-on-30-december-2026) measures text and verifies draft retention separately. This does not save unfinished forms to disk. Process termination and a system text size change are separate cases.

## Android picker verification

Lesson and homework subject selectors now use regular rows on Android. The common date/time wrapper validates the input, blocks overlapping dialogs and handles dismissal or asynchronous native errors. Reproduce on a connected Android build by opening and dismissing both dialogs, rapidly tapping their triggers, selecting a subject, and creating a lesson or homework. No Android device was available for that verification.

## Scheduled oral exams and restricted work

Class teachers can open the class in Profile and expand Priority students to maintain the private class list. They can also edit it while creating an exam. The same audience field on homework, ordinary lessons and exams offers the whole class, current priority roster or a manual selection. An offline class has no shared student roster.

Choose a subject and an oral exam with booking in the lesson editor. The first four weeks of the school timetable supply candidate dates at the start of each matching period, including multiple periods per day. Adjust the inclusive dates, review selections and set a per-slot capacity. Missing periods require an explicit choice of a manual time or a different range. Select all dates or clear them before choosing individual periods. Times use the teacher's device-local school day and are saved as UTC instants. The preview excludes duplicates and past slots. Confirm the school time zone on the device before publishing. Changing the timetable never rewrites reservations. Use Manage bookings in an existing exam to add future periods.

Booking rules are collapsed by default. Opening starts immediately by default, with a three-hour head start for priority students when present. Teachers can change the timing or turn off timed booking. An exclusive assignment never opens to the wider class. Choosing a time and confirming it moves a student's existing seat atomically. Teachers can pause or hide a scheduled exam, adjust exclusions and assign seats inside individual rows. Each slot has a capacity editor that respects existing reservations. A priority change must be saved or cancelled before publishing work. Notification preferences are stored with the booking rules. Delivery requires the separate notification service.

For class-wide changes, open **Manage bookings → Manage seats**. Teachers can preview a draw into empty seats, swap two students even when both times are full, move a group to a different period or clear one or all upcoming times. The draw fills the earliest free places first. It skips students who are already seated, excluded, outside the selected audience or still waiting for general access. A paused or hidden exam has no candidates. Draw again to replace the preview or leave the menu to discard it. Review the affected names or times and confirm. If someone booked during the review, reopen the latest list.

**Copy booking list** previews the exam title, dates and counts. Only select **Include student names** when the destination is private. The choice resets when you leave this action.

The register has a **Scheduled oral exams** filter. Students can select **Filters → Activity → My bookings** to see just their own reservations, including earlier appointments. On Home an eligible student can open a subject with a free future slot. If the first date is past or full, the agenda looks ahead for an available time. Only confirmation creates a reservation. The class list never exposes which students have priority. Teachers see each date in the calendar and one row per exam in the register. A release of a seat or a priority change can affect what others see after their next refresh. When a saved exam opens offline its own timetable shows the connection state. A pending request stays separate from a confirmed seat until the server answers. The main agenda still reports missing class items.

## Assistant actions

The development app offers four destinations. Calendar and Search open the corresponding screen. Homework and Study open a personal draft. Review the date and press Save yourself. Assistants cannot create a shared assignment, message a school or read the contents of the planner.

The iOS build uses `AppShortcuts.strings` for spoken phrases and `Localizable.strings` for action names. This preserves [iOS 16 shortcut support](https://developer.apple.com/videos/play/wwdc2023/10102/). The Expo plugin groups English and Italian translations under one build entry per table. An incremental prebuild detaches the old catalogs from the app target, leaves the earlier files on disk and stops if a new translation file has local edits. Package validation requires four nonempty compiled tables at the app root so a framework’s translations cannot satisfy the check.

On iPhone and iPad, the [App Shortcuts](https://developer.apple.com/documentation/appintents/appshortcutsprovider) appear in Shortcuts and Siri. Try “Show my calendar in School Manager” or “Aggiungi i compiti in School Manager”. The shortcuts request device authentication and wait for any School Manager lock. The app reads a timestamp and an action name from Settings on launch and when the setting changes. It clears the request on receipt and ignores stale requests after two minutes.

Android exposes [AppFunctions](https://developer.android.com/ai/appfunctions) on compatible devices. Each function returns an immutable action targeting this app. The user can open it in the foreground. An assistant with platform permission can discover the actions. Gemini discovery also requires Connected Apps enrollment and approval. The development build alone cannot enable that access.

The Expo plugin `app/plugins/withSchoolAssistants.js` adds the Swift source and both localized tables to the app target. Android uses Jetpack AppFunctions 1.0.0 and Expo's KSP version. KSP generates the [service and schema](https://developer.android.com/ai/appfunctions/add-appfunctions). The plugin writes the [application metadata](https://developer.android.com/reference/kotlin/androidx/appfunctions/metadata/AppFunctionAppMetadata) under `res/xml` and the description under `values` and `values-it`. The four IDs use the same allowlist as the launcher in `app/data/shortcuts.ts`. Preserve the existing app identifier, check the installed quick actions adapter before changing it, and rebuild for native changes.

## Calendar and reminders

The app and the website share the month in `app/components/useMonthMarks.ts`. `calendarDays` takes the calendar's sorted activities, searches for the first Monday and the end of the last Sunday, and groups just those weeks. Keep the extra days on either side of the month. They are selectable. Labels include the date and activity types or the booking status. Assignment titles stay in the day view. The platform supplies selection state separately.

On a phone, use either arrow, swipe across the dates or adjust the month heading with a screen reader. When large text needs more room, scrolling moves across the week and the arrows still change month. The week starts on Monday in both languages. The native grid uses [scalable text](https://reactnative.dev/docs/0.88/text), [press controls](https://reactnative.dev/docs/0.88/pressable) and a [horizontal gesture](https://reactnative.dev/docs/0.88/panresponder). It replaces the fixed-size day labels in `react-native-calendars` 1.1314.0.

In the browser use the arrow keys to move, Home or End to jump within a week, and Page Up or Page Down to move a month. Hold Shift with Page Up or Page Down to move a year. Enter and Space choose the focused date. Month arrows on the exam screen show the first date in the new month that has a session, when available. Moving through dates never makes a reservation.

In Calendar select a day and expand **Add to device calendar** or **Download calendar event**. The displayed time uses the student's actual booking. An unbooked scheduled exam is skipped. A matching period supplies the end time, a study session can use its recorded duration, and other events show a suggested 30-minute duration. The device editor receives the title and dates. The browser exports one private iCalendar event. These are one-time copies. Recheck a changed booking before sharing or relying on a copy. Notes, student names and class membership are never added as separate fields.

The Expo 58 system form in `expo-calendar/legacy` avoids enumerating calendars. The installed iOS module checks permissions for the editor on iOS 16, so that target requests access only after the user selects an event. Android and iOS 17+ open the editor directly. If a form cannot open, the .ics option still works. Android may return without a save confirmation. The UI only confirms an explicit save.

Hold the installed icon to reach personal homework, calendar, study sessions or local search where supported. The manifest and native shortcut identifiers share the destinations tested in `app/tests/activities.test.cjs`. Native actions wait until startup and login flows have finished. Notification taps only open the register. A payload cannot supply an arbitrary navigation destination.

**Settings → Class reminders** describes generic notifications. Consent is optional per signed-in session. Permission is requested only on activation. Web Push requires HTTPS, a working service worker, compatible browser, server VAPID configuration and, on iOS, Home Screen installation. Native alerts require a configured native build and Expo/APNs or FCM delivery credentials. See API.md for the server flag and secret names. The client never prints registration tokens or adds them to the shared profile.

## Developer Options

Tap the Settings version three times in quick succession to reveal Developer Options. Leaving Profile or keeping the app inactive for 30 seconds closes all developer pages, including direct routes. If a nested tool is open when access expires, the Profile stack returns to the preceding public settings page. A direct tool link without a public settings parent returns to Settings. This is a local discovery mechanism. Operator changes require the separate server controls described in [HOSTING.md](HOSTING.md).

The diagnostic export contains the build, generic platform and connectivity information, pending and conflict counts, and up to 50 API event summaries since activation. The client records only allowlisted categories, timestamps, HTTP status, action and elapsed time. It discards these events on closing the developer session. Full URLs, account details, record bodies, tokens, exception strings and query parameters are excluded.

The developer changelog shows commit titles and descriptions or a short module list, with copyable identifiers. Search and paging prevent long histories from filling the initial view. Technical routes check the same temporary state as the Settings entry.

## Appearance and language

Open **Profile → Settings → Language** to follow the device or choose Italian or English. New accounts follow the device on first sign-in. Choosing a specific language carries that choice to other devices when preference sync is on. Linking an old account keeps its language.

The desktop sidebar has an **Appearance** shortcut below the main tabs. It opens the same settings as Profile → Settings → Appearance. Press Enter to open it from the keyboard. Narrow windows and phones keep the bottom tabs and the existing Profile route.

In Settings → Appearance choose System, Light, Dark or App Gradient. Open Accent color for presets and a six-digit RGB color. Links and filled buttons use separate contrast adjustments. System, Light and Dark also support a subtle tint. Restore system appearance clears the tint and custom accent. Accent, tint, language and theme follow the same offline and private preference synchronization policy.

**Saved themes** keeps up to twelve named combinations of an ordinary base theme, applied accent and background tint. Choose a saved theme to preview its colors, apply it or confirm removal. Removing the saved entry leaves the current appearance alone. The offline class stores these choices locally. Managed accounts use the private preference sync policy. Servers predating saved themes offer the original color controls. Managed and hidden appearances cannot be captured or selected as saved combinations.

The original 30-point upper-left corner is active only on the focused Appearance screen. It activates the oral-exams artwork and opens a dialog with the Settings version entry. The three-tap gesture and temporary access rules still apply. Selecting a regular theme hides the extra entry again.

Managed appearances are separate from choices and are absent from ordinary selectors, previews, changelogs and diagnostics. A locked assignment has no color, reset or corner controls. The other assignment allows an immediate exit to any ordinary theme. A pending exit is specific to the current account and grant, survives a restart and retries on profile refresh even with preference sync paused. An old saved palette never confers access. See [the administrative contract](API.md#administrator-theme-assignments).

The active appearance selects the [original matching artwork](BRANDING.md) automatically. There is no independent icon picker. Settings reports a failed native change without losing the user's preference.

## Previous routes and dialogs

Old welcome links open the current tour, X-Center ID entry, local profile or notification settings. Bookmarked grade and material forms lead to the register and class library, where the normal role checks apply. The shared-class form accepts an optional description of up to 500 characters. A student opening a saved class creation link is offered the teacher request page. Enrollment and class creation stay separate.

Global alerts use a native modal, a scrollable panel and a short fade respecting Reduced Motion. An explicit choice remains required for confirmations. Informational dialogs can be dismissed from the backdrop, through the system back action or the visible Close button. A foreground action can show another alert without having it dismissed by the previous handler.

## Finding your class and its work

Home and Registry share one Add menu. For a class with no subjects the first action is Add subject. A managed teacher can start a booked oral exam from the menu. A student can add personal homework and exams. Local classes support timetable periods, subjects, homework, lessons and ordinary exams. A shared seat reservation needs a roster on the server. [Search](STUDY.md) can prefill a day from the subject timetable. The assignment editor updates the suggestion if the author picks a different subject. A manually edited time stays put.

Profile shows the current identity and a searchable class directory. Open a class to switch to it, manage subjects or, as a teacher, manage invitations and priority eligibility. Member lists are collapsed. Settings groups account controls, preferences and the introduction. Existing School Manager users can start migration there or from the login screen. Legacy security management remains available only during an active legacy session.

At 1060 × 500 or larger after text scaling, web navigation uses a 232-pixel side column. Its links size to the column and the logo returns to the web introduction. The desktop shell keeps the logo static. On smaller screens the same destinations remain in bottom tabs. Timetable navigation supports swiping between days on phones and a week summary next to the selected day at larger widths. Select a period to edit it or add a new one. The editor suggests the next free hour, checks class identity, and leaves the original record unchanged if the interval changed during editing.

Teacher announcements open from Registry → Noticeboard. Creating a notice requires a title, message and active class. Choose whether to request a written reply or a decision. A student must explicitly send a response. The board keeps a searchable summary for offline reading. Opening replies performs a fresh permission check. Long option lists use search and an accessible selection row. Collapsing a study form preserves the current draft while the screen remains open.

## Routing and layout

Only `app/app/index.tsx` owns the root. Expo Router drops the tab group from public URLs, so a second index directly under that group would compete with first-visit routing. The tab destinations start at `/home`, `/calendar`, `/registry`, `/profile` and `/ai`. An unknown route has a localized way back to Home. A directly opened editor can cancel even when there is no previous history entry.

One background sits under the navigation tree. Each tab uses the shared `SchoolStack` with reduced-motion support. Editors and account screens use opaque sheets for legibility. Native tab materials are confined to navigation controls.

On Android the visible stack toolbar handles the status bar and display cutout. The phone conversation has its own header and applies the top inset while the stack header is hidden. Native tabs handle the lower edge. At normal text size the five labels fit from 380 points across. Narrower screens and larger font scales use the selected label and keep an accessible name on every tab. iOS retains its original top wrapper. Check [Expo's platform notes](https://docs.expo.dev/router/advanced/native-tabs/#safe-area-handling) and the installed react-native-screens header when changing inset ownership.

## Reusing school times

The period editor offers available times from another day of the same timetable. Choose additional weekdays under **Also add to other days** to save one period to several days at once. A conflict names the day and stops the entire change before storage. Editing or removing an existing period only affects that occurrence in the weekly pattern.

An ordinary lesson, exam or homework starts with the next matching subject period over four weeks. Open the date row to choose any of the suggested periods or enter a custom time. A manually selected date survives a subject change. Without matching hours the editor shows the usual date and time fields. Booked exams still start with all matching periods and a separate review of which to offer.

## Editing classwork

Open the homework or lesson and select **Edit**. A teacher or the owner of an offline class can change the title, description and ordinary date. A booked exam keeps its dates in Manage bookings. A local edit keeps completion and attachments, and an older form cannot replace a more recent edit. Shared edits require the current record revision.

The timetable can reuse a period on several weekdays. The ordinary assignment editor suggests the subject's first upcoming period and allows a different period or a manual date. Suggestions stay fixed while the user is typing.

### Deleting and recovering work

Open a class in Profile to delete it as a teacher or leave it as a member. In **Registry → Subjects**, teachers and offline users can press the trash icon beside a subject or open its editor. The confirmation names the subject and explains where to undo the change. The row stays in place if the subject has linked work or timetable periods. An active search stays editable when the list shrinks. For lessons, exams and assignments, open the detail page and choose Edit. Notices have a teacher-only delete action in their detail view. A second press confirms the named item and the consequences. Scheduled exams require teachers to clear seats and then remove booking dates under Manage bookings before deleting. Issued grades, timetable references and nonempty subjects are protected.

Expand **Deleted items** inside a class or its subject list to recover work. Restore a deleted subject before its contents. For a shared class use Profile → Manage or join classes → Deleted classes. Administrator holds stay with administration. Removing the offline class creates an empty one on the same device. The device keeps its previous roots in the local class record and the original subject and work IDs remain intact. Returning to a previous class also saves any work in the replacement. No local recovery data is uploaded. All offline parent changes, including timetable edits, use the same serialized writer. A failed storage write leaves the previous root intact.

Leaving or deleting a selected class returns the profile to the first remaining class or to no selection. A deliberately selected offline class stays selected. This check also applies while settings sync is paused or a previous selection is waiting to upload. A pending form must be reopened after the local subject list changes. Writes to deleted assignments are blocked until they are restored. An outstanding reservation on a legacy class-wide exam prevents departure just like one under a subject.

### Browser navigation and selection

At 1060 × 500 effective pixels or larger, the web client places the five destinations in a sidebar. It starts at 232 px and grows with the labels up to 272 px for browsers that enlarge text independently of the window. Smaller windows use the bottom bar. The same router retains the active tab and its stack. Web tabs outside the foreground are hidden from keyboard and accessibility navigation. Links from the agenda, planner, search and class details use [Expo Router's anchor option](https://docs.expo.dev/router/basics/navigation/) to retain the destination list on first entry. This matters when opening a nested lesson before visiting Registry.

Empty days are direct calendar links. The first empty class reserves the main action for adding a subject. Later actions are under **Add a lesson, homework or exam**. The student's exam confirmation appears at the selected time, so it remains close to the chosen date even in a long list. On the web the shared selection rows expose both checked and expanded states. A selected palette and a message's timestamp have accessible names.

### Loading and account panels

Shared loading indicators use `app/components/Loading.tsx` to announce a translated loading state. The sync and device controls embedded in X-Center ID follow the host sheet's system appearance, including when School Manager itself has a different theme. The scoped color provider does not write a preference or affect the launcher.

### Hosted device checks

The booking example includes a reserved seat. Archive creation and import check the blue outline below the phone calendar or next to a wide calendar. An empty or half-painted details panel fails the check even if the date grid is readable. Historical images are checked for integrity, listed as stale and excluded from release approval. A human review still checks the text and layout.

The manual testing workflow uses the same sample components and image capture code as Developer Options. Its separate entry point (`app/scripts/ci/device-preview.tsx`) mounts no account, sync, message, reminder or backend providers. In a disposable checkout, `prepare-capture.js` disables updates, substitutes this entry point and limits it to the selected platform. The preview refuses physical phones. The disposable preview is marked test-only. Android Gradle enables debugging in that copy, using the template's debug key, so the runner can read the preview's own PNGs with run-as. The script refuses any other signing configuration. Nothing in the regular app imports the runner or picker probe.

After the last capture the mobile test client mounts the actual chat field, then the school timeline. `SchoolFeed` supplies the account and foreground clock in the app. The test passes a fixed clock, sample posts and an in-memory submit callback to `SchoolTimeline`. On each platform the controller checks a keyboard send, an editable @mention and a reply. It checks the bottom position of the empty field in both feeds, types a class draft with the keyboard open, reads an inline notice and returns to the intact draft. The inspection artifact for each phone and tablet contains the school timeline, class posts, open notice and two directory appearances. These screens use the real controls and isolated data. No test message or school identifier reaches a service.

The result for each device is a ZIP of the 28 feature, locale and appearance combinations. `device-results.js` checks the device, source, release, revision, dimensions, CRC, foreground and unique image fingerprints before writing the ZIP. `scripts/ci/screenshots.js` rechecks image data and the source revision before importing an archive. Only exact revisions or ancestors with unchanged rendering dependencies qualify. A successful import does not replace visual review. Metro selects `ChatViewport.web.tsx` in both the browser and Tauri. A change to `ChatViewport.tsx` requires new Apple and Android checks. The browser and Tauri can retain their images only while their separately resolved adapter and shared components match. Test package selection with `node --test tests/device-previews.test.cjs` from `app`.

The tour exposes the product logo and each translated screenshot label as accessible images on iOS, Android and web. The tour keeps the image at its source ratio by sizing its frame before rendering. React Native Web 0.21.4 otherwise retains the PNG height and inserts a large gap on smaller displays. The web reading area accepts keyboard scrolling, and Back and Continue stay visible in landscape unless the remaining height would leave less than a few lines to read. At those sizes the controls move into the scroll area. The two components displaying the captures, `Introduction.tsx` and `ScreenshotFrame.tsx`, do not appear in the rendered samples. Changes confined to those components require layout checks. Changes inside the capture still require new images.

### Web image descriptions

React Native Web 0.21.4 renders one image as a wrapper and a native image. `app/scripts/patch-web-images.js` checks the two installed entry points at installation. When a role is supplied, the wrapper keeps the description and its child image is decorative. Otherwise the native image owns the description. This covers the official Account Overview avatar without changing the SDK. Check that the open dialog and each introduction step announce one image each after updating React Native Web.

### Creating a shared class

From **Profile → Manage or join classes**, approved teachers can create a class. Opening the directory rechecks an online account's role. Creation opens a sheet in the Profile stack at `/profile/class/create`. On success the new class replaces the form, so Back returns to the list with the existing classes intact. The original `/modal/class/create` address redirects into the same flow and anchors Profile for Back and Cancel. Joining a class continues to use the invitation sheet.

### Installed desktop window

When the browser selects the [window-controls-overlay display mode](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/display_override), the web shell reserves the title bar height above the controls. Both the landing page and Settings use the same installed-mode query, so neither should ask for another installation. The hosted check records the actual mode, checks a distinct installed window, and tests a second launch offline. A Chrome profile that opens an install in a tab can use [Open as window](https://chromedevtools.github.io/devtools-protocol/tot/PWA/#method-changeAppUserSettings) in the disposable test profile only. The product never changes a user's browser preference.

### Plan a school week

From Registry → Schedule, choose **Plan the week**. Add a standard period and tick the days it applies to, or copy just the time ranges and weekdays of the current timetable. Use **Back to week** to discard only the current period edit. The header's Cancel closes the whole planner. You can save the template before assigning any subjects. Pick a subject and day, then tap free periods to assign them. Tap again to undo, or expand the pending list to undo choices on other days. Use **Save week** to apply all changes together.

To change an already scheduled class, open that period in Schedule. This preserves subject combinations and avoids moving existing lessons when you change the template. The same screen works offline for a personal class. Shared timetables are editable by the class teachers when the server supports weekly templates. Each scheduled exam keeps its own reservations and times.

### Navigating a month

The agenda and exam calendar share Monday-first weeks, local dates and markers. On web and desktop there is one keyboard stop in the grid. The arrow keys move one day or one week, Home and End reach Monday and Sunday, Page Up and Page Down move by a month and Shift moves by a year with those keys. Enter and Space select the focused day. The month buttons and horizontal swipe also work on touch screens. With larger text on narrow screens, horizontal swipes reveal later weekdays. Use the buttons to switch months. A date announces its type of work or availability without exposing assignment titles. The native calendar keeps its system touch behavior and uses the same markings.

### Exam seat calendar

Open a scheduled exam from Registry or the calendar. The month opens at your reservation or the first open time. Its time and seats appear immediately. Choosing a different day fades in the new details unless Reduce Motion is on. Marked days have exam times, with the selected day's availability shown below or alongside the calendar. Use Previous date and Next date to skip to an exam day, including across months. A free place is a blank outlined card. A single blank card with “No seat limit” represents unlimited places.

Choose a time and confirm to reserve or move your own seat. Changing the displayed day clears the unconfirmed choice. Students see their own place and anonymous occupied cards. Teachers see the names they are allowed to manage and expand a time to change capacity or move an individual. Rules and group operations remain under Manage bookings.

## Class profiles and conversation

Open a class in Profile and expand Teachers or Students. Group membership establishes the role shown. A card contains only the member's name and available username. The teacher group also shows the subjects assigned to each teacher. Subject details are requested only while that section is open. Search appears for longer lists. **Class conversation** opens the shared room. The application resolves a room link against the signed-in directory, and the API checks membership again on read and send. A missing class cannot open a room. Direct messages remain limited to confirmed friends.

The active class's `ClassmateDataContext` resolves the teacher of a lesson, senders and replies from the current roster, including string references. An embedded display label can still identify a historical reply whose author left. The directory uses the specific loaded class even when it is inactive. Neither surface requests a global or public profile. Email, family details, application roles and priority information are outside the roster projection.

### Messages

Open **Profile → Messages** and use **Search chats** to find friends, classes and schools together. Voice controls can use the same visible prompt. The text field also supplies the search scope as a hint. **Import friends** reads X-Center ID friends for this visit. A friend without a linked account cannot receive a message. The inbox shows a short excerpt and time for rooms opened on this screen. New activity moves a room up the list. We do not guess at delivery or unread status. Leaving Messages hides excerpts. Your unfinished drafts stay in memory while this screen is mounted. A draft belongs to just one room and takes precedence over its excerpt.

On a phone, choose a row to enter its conversation and use the back arrow to return to the same search. Wide windows with at least 820 points after text scaling show the list beside the conversation. Class and school links go straight to their own room. The back arrow there reopens the original class roster or school section. The header refreshes just that room. Tap a message's time and ellipsis to see removal when available, then confirm. Consecutive posts by one author within five minutes share a group until the day or author changes.

The text field grows for longer messages. Only the conversation adjusts around a mobile browser keyboard, leaving pinch zoom to the browser. The native layout measures the area below the stack and keeps the editor above the keyboard. It accounts for the lower safe area and any resize the Android window has already applied. On iOS the empty editor uses its placeholder as its accessible name. The same label stays available while typing. The web and Tauri clients use their own viewport adapter. Enter adds a line. On the web, Control or Command with Enter sends the message. There is also a labeled send arrow. A message can wait on this device for a connection. If it cannot be queued or sent, the editor keeps the draft.

Polling compares the incoming page against an index tied to the current immutable list. Unchanged rows keep their identity, including verified attachments. A change to removal rights, content or metadata replaces the row even at the same revision. A full event snapshot can also withdraw an event. Ordinary pages cannot remove unrelated history. The index is held weakly and has no separate persistent storage.

The chat and feed use the same `ChatAttachments` and `AttachmentPages`. Only the active attachment in a visible row gets a preview. The full-screen `PhotoViewer` reuses that photo and loads at most one other picture at a time. A photo's original attachment index stays intact when the viewer skips documents, audio or video. Swipe, use the arrows or press Left and Right on a keyboard. Close or Escape returns to the original attachment. Files need an explicit save. Each save rechecks access with the server.

React Native Web adds a scroll snap wrapper for each page. A full-screen page takes the wrapper's full height, leaving room for the safe area, controls and caption. Press Tab after Close photo to focus the album. The region announces the position of the current photo. Arrow keys move between pictures. Inline documents still use their own content height. When the window resizes, the viewer keeps the selected picture until the page widths and scroll area agree again. This prevents a temporary scroll position from overriding a keyboard or button choice. The browser checks sample an actual pixel from each solid-color test photo, including after a change of orientation.

`useAttachmentPreview` verifies length and digest before creating the temporary copy. Changing pages or leaving the active room aborts its request and releases the copy, including a late file creation. The original photo remains while its inline row is active. The viewer has no persistent album cache.

### Class posts

Select your class in **Messages**. Use **Chat** for the conversation and **Posts** for a class update with replies. Switching tabs keeps the two drafts separate. Use **Notices** to read teacher notices without leaving this class. Tap a title to open or close it. Back closes the open notice first. An unsent message stays in this screen when you change tabs. Only the teachers of this class can read your response. Replies under Posts are visible to the class.

A post can include a photo or album. The class roster controls access. A teacher can remove a post. Replies refer to their parent by ID, so a teacher removing the parent also removes the quoted text. If a parent disappears before a reply is sent, the service refuses it and the author can review the draft.

In either feed, the writing field stays at the bottom while the posts scroll above it. Tap the field or **+**. The audience appears as you compose. On a narrow phone with a tall keyboard, the audience and character count move just above the field. The cursor stays in the same editor when you rotate the phone. **Post** appears with text, an attachment or an event. A photo can stand alone. On a keyboard use Ctrl-Enter or Command-Enter, or Tab through the attachment button to **Post**. To start a reply with photos, choose **Reply** and press **Add** before typing. The attachment button stays in place when the empty field loses focus. Add a description to each picture in order. **Waiting to send** opens the local copies for this conversation. While offline you can cancel a copy. After reconnecting, an unconfirmed delivery can also be retried with the same message ID.

### School feed

**All posts** follows publication time. Choose **Announcements** for official notices or **Events** to plan ahead. Events start with today and the next dates in order. **Past events** starts with the most recent. The date boundary follows your device’s local calendar. These filters appear only when relevant posts are available. Publishing returns to All posts. Removing an event also removes its preview the next time the inbox receives the school calendar.

Open **Profile → Schools**, select the school and choose **School feed**. The same timeline opens from **Messages**. Only verified members of that school can see it. Posts run newest first, with the author's recorded handle and a short timestamp. The web version exposes each post as an article with a [time element](https://www.w3.org/TR/html-aria/#el-time). Its full localized date and time are available to screen readers without repeating the short label. Native readers keep the full text label. Open the ellipsis to see the full date and time or copy the text. Authors and school moderators can also remove a post after confirmation. A removed post no longer shows the author or body.

Type in **What’s happening?** and select **Post**. The field keeps that accessible name while you type. The hint and the audience reminder identify who can see your post. **Reply** focuses the field with an editable @mention, keeps existing text and leaves you at the same place in the feed. Type a response, then press Tab to reach **Post**. On native, dragging the list dismisses the keyboard. In a short window the audience, editor and Post button share a row. The attachment and event controls scroll above the field. When the keyboard leaves less than 180 points for a class feed, the class tabs stay visible and the title returns after dismissal. Everyone in the school can see the published response. It is an ordinary post without separate reply threads, engagement counts or private notifications. To write privately to a friend, open their direct conversation.

The existing school conversation, permissions, retry keys and draft isolation also apply to this view. `SchoolFeed` uses the real account's own cached username only for the editor initials. `SchoolPost` draws each author from the message itself. No additional profile lookup or contact import is necessary.

### Removing an archived school or class

In **Profile → Administration**, first archive the school or class. You can still restore it at this point. Choose **Review permanent removal** to check what will be lost. Type its exact name and choose **Delete permanently**. Cancelling the final question goes back to the review. Cancelling the review clears the name and brings back **Restore**.

**Confirming starts an irreversible removal.** Leaving the screen stops further requests. A batch that is already running can finish. Reopen the directory and select **Continue deletion** if work remains. Classroom and school records are separate from personal copies, backups and the original migration source. See [the removal procedure](API.md#permanent-removal-of-an-archived-entry).

## Apple Handoff on provisioned builds

The normal unsigned build, Expo Go, Android, Tauri and browser versions have no Handoff setting. A provisioned standalone iOS app can opt in from Settings → Apple Handoff. The preference belongs to this device and starts off. Handoff suggests the current section on another Apple device. It does not copy an editor, account, selected date or lesson. The destination applies its own login, app lock and class selection.

`components/AppleHandoff.ios.tsx` uses Expo Router 58.1.2's Head component with a generic title and Spotlight disabled. The router includes the full link in the activity. Only the exact sections in `constants/handoff.json` qualify, with no search parameters or fragments. The fixed lesson-list segment is the only permitted dynamic parameter. Individual records, chats, profiles, sign-in, editors, links to a custom server and the locked app must never advertise an activity. The toggle is hidden when the build lacks the required configuration.

### Today, tomorrow and overdue work

The Home cards show up to three available exam invitations and the three most recent overdue assignments. A time beside **Next option** is a suggestion until the student books it. A highlighted task has a single row on Home, even if it is due today. Open the full calendar day to see every item, including all of a teacher's scheduled exam periods. The register starts with today and future dates, then shows earlier items from newest to oldest.

### Web screen edges

The web app is exported as a single page. Expo Router 58.1.2 initializes its web safe area with fixed zeroes for streaming hydration. School Manager uses the [Expo SDK 58 safe area provider](https://docs.expo.dev/versions/v58.0.0/sdk/safe-area-context/) on the mounted web frame in `app/app/_layout.tsx`. This lets the booking screen, tab bar, chat and other consumers measure the browser's real display cutouts on rotation. Native apps keep the router's provider. Revisit this arrangement if streaming is enabled or the router starts measuring web insets.

The web sidebar needs 1060 × 500 usable pixels at normal text size. It reserves safe space around the whole column, including the logo and appearance button. Its embedded tabs already sit inside that space. The bottom tab layout uses the navigation library's insets.
