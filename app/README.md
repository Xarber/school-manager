# School Manager client

Start with the [offline walkthrough](../README.md#plan-a-week-without-an-account) or [developer index](../docs/INDEX.md). This directory holds the Expo application for iOS, Android and web and the Tauri desktop shell.

## Work on the app

From this directory use Node 24, run `npm ci`, then `npm run web`. Installation verifies the local patches for the installed picker and model bridges. Keep the adjacent `vendor/` directory from the same commit. A guest can plan a week without signing in.

For a separate backend, set the public deployment origin and registered public client ID as described in [hosting](../docs/HOSTING.md). A production export otherwise uses the configured School Manager API. Do not copy the API's environment file into the app. Use the [isolated browser tests](../docs/TESTING.md) to exercise account paths with synthetic records.

- `npm run typecheck`, `npm run lint` and `npm test` check the client without building it. `npm run test:coverage` measures changed business logic.
- `npm run export:web` prepares the service worker and installable shell in `dist/`. `npm run preview` serves only that export on loopback. `npm run test:web` uses that directory unless `SCHOOL_EXPORT` selects another export.
- `npm run android` and `npm run ios` use local native tools. The launcher, installed updates and model bridges need native builds. `npm run desktop` uses Tauri's configured web build.
- The [release guide](../docs/RELEASES.md) describes the candidate and publishing checks. See [first visit and capture](../docs/EXPERIENCE.md) before updating the onboarding images.

## Find a change

Start at `app/_layout.tsx` for providers and `app/index.tsx` for the first visit. The route named `ai` is the Search tab. New shared classroom editors belong in `components/`, route parameters in `app/modal/` and platform adapters alongside the shared interface. Edit both files in `locales/`. Keep authorization and visibility checks in the [service](../docs/API.md) as well as the UI.
