# School Manager client

Start with the [offline walkthrough](../README.md#plan-a-week-without-an-account) or [developer index](../docs/INDEX.md). This directory holds the Expo application for iOS, Android and web and the Tauri desktop shell.

To try the interface without installing anything, open the [interactive sample class](https://schoolmanager--development.expo.app/sample-class). It starts with a fictional school week. Closing the sample discards the edits. To keep work on this device, use the Offline Class instead.

## Work on the app

From this directory use Node 24, run `npm ci`, then `npm run web`. Installation verifies the local patches for the installed picker and model bridges. Keep the adjacent `vendor/` directory from the same commit. A guest can plan a week without signing in.

For a separate backend, set the public deployment origin and registered public client ID as described in [hosting](../docs/HOSTING.md). A production export otherwise uses the configured School Manager API. Do not copy the API's environment file into the app. Use the [isolated browser tests](../docs/TESTING.md) to exercise account paths with synthetic records.

- `npm run typecheck`, `npm run lint` and `npm test` check the client without building it. `npm run test:coverage` measures changed business logic.
- `npm run export:web` prepares the service worker and installable shell in `dist/`. `npm run preview` serves only that export on loopback. `npm run test:web` uses that directory unless `SCHOOL_EXPORT` selects another export.
- `npm run android` and `npm run ios` use local native tools. The launcher, installed updates and model bridges need native builds. `npm run desktop` uses Tauri's configured web build.
- The [release guide](../docs/RELEASES.md) describes the candidate and publishing checks. See [first visit and capture](../docs/EXPERIENCE.md) before updating the onboarding images.

## Find a change

Start at `app/_layout.tsx` for providers and `app/index.tsx` for the first visit. The route named `ai` is the Search tab. New shared classroom editors belong in `components/`, route parameters in `app/modal/` and platform adapters alongside the shared interface. Edit both files in `locales/`. Keep authorization and visibility checks in the [service](../docs/API.md) as well as the UI.

## Try a school with multiple roles

Use `npm run preview:school` in this directory with Node 24, Chrome, both packages installed and a reviewed web export at `.expo/preview`. Open the [local school](http://127.0.0.1:4174/). Each role opens a separate disposable Chrome window. The address `https://school.test` is available only in these windows. Use fictional data. Keep your real sign-in and private school work in the separate [paired preview](../docs/XCENTER_ID.md#pairing-a-preview-on-this-mac).

- **Student** opens the Evergreen Academy feed. Choose Conversations for Group 4 or Import friends to message the other student.
- **Teacher** opens an event. Try Documents and forms, then the gallery visit PDF. The class also has a timetable, priority homework and an oral exam.
- **New student** needs an institutional address. Enter `second@school.example` and open the sample inbox on the launcher. No external email is sent.
- **School office** can issue a single-use badge. Enter its displayed code in the new student's window within a minute. Scanning is optional.

Choose Reset sample school to close these windows and discard the in-memory school. Closing a window and opening that role again keeps the school until reset or shutdown. The sample issuer, registration and inbox exist only in the local test process. This preview proves no real provider grant, email delivery or device-camera behavior.
