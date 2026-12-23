# First visit and offline class

The web root shows the product landing page to first-time visitors. Opening the app records the visit and starts the optional tour if needed. Returning visitors go to Home. On web, Settings → About School Manager can reopen the landing page. Native starts at the tour or Home. Settings can replay the tour without changing its completion flag. Existing users retain the old first-launch preference.

The offline class can store subjects, lessons, exams with a fixed date, and homework on the current device. It uses dedicated local IDs and does not send account-free records to a server. Shared classes still require a valid session and role. Reconnecting and replaying changes to shared classes is a separate open item.

## Release surfaces

The landing page resolves compatible downloads from GitHub Releases. The PWA install action uses the browser prompt or iOS instructions. The service worker caches public shell assets and never caches API requests, credentials or other origins. A waiting worker is activated only after the user chooses Reload from Home.

Settings provides a local release archive and version-specific notes. The currently bundled entry is reconstructed from the published v1.0.5 release. The version footer reveals developer notes after three taps. Existing native build and distribution workflows remain in place. Complete release manifest generation and verified beta/desktop assets remain open.

## Screenshot evidence

The iPhone tour reuses docs/screenshots/single/ip16p_homework.png from the repository's existing documented captures. This is a historical iPhone capture. Its capture date, exact source revision and physical versus simulator provenance are not recorded. It illustrates the existing homework list, not the new guest creation UI. Release-candidate iPhone, iPad, Android and web screenshots still need capture under UADS §37. No platform category is represented with an image from another category.

## Android picker verification

Lesson and homework subject selectors now use regular rows on Android. The common date/time wrapper validates the input, blocks overlapping dialogs and handles dismissal or asynchronous native errors. Reproduce on a connected Android build by opening and dismissing both dialogs, rapidly tapping their triggers, selecting a subject, and creating a lesson or homework. No Android device was available for that verification.

## Scheduled oral exams and restricted work

Class teachers can open the class in Profile and expand Priority students to maintain the private class list. They can also edit it while creating an exam. The same audience field on homework, ordinary lessons and exams offers the whole class, current priority roster or a manual selection. An offline class has no shared student roster.

Choose a subject and an oral exam with booking in the lesson editor. The first four weeks of the school timetable supply candidate dates at the start of each matching period, including multiple periods per day. Adjust the inclusive dates, review selections and set a per-slot capacity. Missing periods allow a manual date. Times use the teacher's device-local school day and are saved as UTC instants. The preview excludes duplicates and past slots. Confirm the school time zone on the device before publishing. Changing the timetable never rewrites reservations. Use Manage bookings in an existing exam to add future periods.

Booking rules are collapsed by default. Opening starts immediately by default, with a three-hour head start for priority students when present. Teachers can change the timing or turn off timed booking. An exclusive assignment never opens to the wider class. Choosing a time and confirming it moves a student's existing seat atomically. Teachers can pause or hide a scheduled exam, adjust exclusions and assign seats inside individual rows. Notification preferences are stored with the booking rules. Delivery requires the separate notification service.

## Calendar and reminders

In Calendar select a day and expand **Add to device calendar** or **Download calendar event**. The displayed time uses the student's actual booking. An unbooked scheduled exam is skipped. A matching period supplies the end time, a study session can use its recorded duration, and other events show a suggested 30-minute duration. The device editor receives the title and dates. The browser exports one private iCalendar event. These are one-time copies. Recheck a changed booking before sharing or relying on a copy. Notes, student names and class membership are never added as separate fields.

The Expo 58 system form in `expo-calendar/legacy` avoids enumerating calendars. The installed iOS module checks permissions for the editor on iOS 16, so that target requests access only after the user selects an event. Android and iOS 17+ open the editor directly. If a form cannot open, the .ics option still works. Android may return without a save confirmation. The UI only confirms an explicit save.

Hold the installed icon to reach personal homework, calendar, study sessions or local search where supported. The manifest and native shortcut identifiers share the destinations tested in `app/tests/activities.test.cjs`. Native actions wait until startup and login flows have finished. Notification taps only open the register. A payload cannot supply an arbitrary navigation destination.

**Settings → Class reminders** describes generic notifications. Consent is optional per signed-in session. Permission is requested only on activation. Web Push requires HTTPS, a working service worker, compatible browser, server VAPID configuration and, on iOS, Home Screen installation. Native alerts require a configured native build and Expo/APNs or FCM delivery credentials. See API.md for the server flag and secret names. The client never prints registration tokens or adds them to the shared profile.

## Developer Options

Tap the Settings version three times in quick succession to reveal Developer Options. Leaving Profile or keeping the app inactive for 30 seconds closes all developer pages, including direct routes. This is a local discovery mechanism. Operator changes require the separate server controls described in [HOSTING.md](HOSTING.md).

The diagnostic export contains the build, generic platform and connectivity information, pending and conflict counts, and up to 50 API event summaries since activation. The client records only allowlisted categories, timestamps, HTTP status, action and elapsed time. It discards these events on closing the developer session. Full URLs, account details, record bodies, tokens, exception strings and query parameters are excluded.

The developer changelog shows commit titles and descriptions or a short module list, with copyable identifiers. Search and paging prevent long histories from filling the initial view. Technical routes check the same temporary state as the Settings entry.
