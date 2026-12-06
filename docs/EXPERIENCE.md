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
