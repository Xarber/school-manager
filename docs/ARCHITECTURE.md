# Architecture (overhaul baseline)

The Expo Router screens live in `app/app`: home, registry, calendar, AI, profile, welcome and modal routes. Common controls live in `app/components`, shared styles/themes and network/app-lock providers in `app/constants`. `app/data/datamanager.ts` contains the shared models, local cache and API operations; context providers consume these routines. `app/data/sync.ts` has a background-task scaffold but no completed sync algorithm. The private data and remote records need account-isolated storage.

The Express app uses a MongoDB/Mongoose data model and route groups in `server/db`: account/user/session, classes, subjects, lessons, homework, communications, materials, scheduled items, grades, invitations, upload and debug. The previous account design uses email OTP, passkey verification, a signed product JWT and session persistence. Shared class data has member references to internal UserInfo IDs. Preserve these stable associations in migration. School and additional data models exist but functionality is not established by the model alone.

The target X-Center architecture keeps a confidential web registration in the API, binds identity to issuer and subject, stores user-owned records under the user's app container, and stores shared records and files under the app's verified service database. The transition requires explicit legacy account ownership verification and reconciliation before any source data is removed. See [the integration plan](XCENTER_ID.md).

GitHub workflows under `.github/workflows` currently run builds on several existing branches. Existing release behavior is preserved pending explicit migration approval.
