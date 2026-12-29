# School Manager architecture

## Client

Expo Router loads the shared providers from `app/app/_layout.tsx`. The index route manages first use. Home, registry, calendar, study, profile and their supporting routes live under `app/app/(tabs)`. Modal forms use the same contexts as their destination pages. `app/components` provides dashboard controls, the official account overview and reusable forms. The platform and appearance contexts live under `app/constants`.

The app adopts a single deployment from `app/data/db.ts`. API requests pass through `app/utils/apiFetch.ts`. Web credentials consist of an HttpOnly cookie and a tab marker. Native sessions are in SecureStore. Only the default server may adopt a pre-overhaul session. See [X-Center ID](XCENTER_ID.md) for proof binding, legacy migration and the private data boundary.

`app/data/datamanager.ts` defines the record shapes and keys. Shared contexts read the selected class on demand. `app/data/recordDemand.tsx` requests each screen’s dependencies at first focus, shares the loaders and releases them on unmount or a change of account, class or requested list. A retained editor keeps its draft under a sheet. A background tab has to regain focus before it can load a new class. Profile reads its own class directory, Registry requests subjects and homework adds just the assignment list. Lessons request their seating data. Personal entries are scoped to the account and remain independent of the selected class. `linkedRecords.tsx` gathers only the references of the current owner. An offline class has a separate local ID and never enters a remote roster. Guest data survives login and logout. On signed-in devices the owner and server select the cache namespace. A server rejection for lost membership removes the downloaded copy. See [sync](SYNC.md) for drafts and recovery.

## Extension points

Version 1 of the built-in action registry lives in `app/data/shortcuts.ts`. A `FeatureManifest` has a unique owner, API version, permissions and named actions. Only reviewed first-party modules are linked at build time. Add a route, label key and icon to the host before declaring a launcher action. The two public web manifests have to match the native destinations in the same order. Notification entry is restricted to the register. A notification never supplies an executable route.

`DeviceShortcuts.native.tsx` subscribes to platform events and releases listeners on unmount or account change. Its browser counterpart checks that the active service worker sent the message. The host checks the app lock and current route before navigation. An inactive feature is removed from the registry and cannot resolve an earlier event. Tests exercise version mismatch, duplicate owners, capability separation, disabled actions and unknown IDs.

The registry carries no school data or credentials. Screens remain Expo Router modules. A future section or menu contribution should provide named descriptors to host components, with a specific permission per surface. An adapter for any new data source must use the existing server, account, revision and role checks. A future installable extension would also need a sandbox, explicit consent and revocation, per-owner storage and resource limits. There is no runtime code loading or privileged extension variant in either distribution.

## Service

`server/index.js` constructs the Express application and configures origin checks, request identifiers, health probes and routes. The optional MongoDB connection retains earlier account proofs and supplies records for a restartable import. Managed sessions resolve through `db/providerSessions.js` and the official server SDK. Provider credentials and service keys remain server-side.

`db/principals.js` separates the immutable login identity from mutable profile fields. `db/records.js` provides versioned record operations. Authorization uses the current roster, teacher assignments or school membership at request time. Private data resides in the authenticated user's container. Shared classes, membership, exchanges and collaborative data use private service records. The API returns purpose-specific views. [API](API.md) describes the route groups.

## Delivery

The established GitHub workflows build on the existing release and development branches. The overhaul integrates through testing. Building, publishing and deploying are independent steps. The UADS queue records their evidence and prerequisites.

## Project map

Inventory refreshed on the overhaul branch at `aa5c6e8`. Paths are relative to the repository root.

| Area | Entry points and boundaries |
| --- | --- |
| First visit | `app/app/index.tsx`, `app/components/Introduction.tsx`, `app/data/firstVisit.ts` and the web-only landing component handle entry and replay. Native platforms skip the website. |
| Classes | Profile class routes and `app/app/(tabs)/registry/subjects.tsx` use `app/components/ClassPage.tsx` for the same roster, subject and recovery rules. `app/app/modal`, `app/data/localClass.ts` and `app/data/classTrash.ts` handle editors and offline changes. Server handlers in `server/db/routes/classes` recheck class access. |
| Agenda | `app/data/agenda.ts`, `examSlots.ts`, `examSeats.ts` and `personal.ts` supply home, calendar, registry and private plans. `useAgenda` rebuilds the ordered list on data changes or when the clock crosses an exam start. Highlights, date filters and overdue counts use wall time independently. Booking capacity and priority are enforced by the service. |
| People | `app/components/XCenterAccount.tsx`, `app/utils/useManagedProfile.ts` and Profile routes integrate the account, messages, school, family and operator screens. See [identity](XCENTER_ID.md) and [authorization](SECURITY.md). |
| Study | The Search tab (`ai`), `app/data/search.ts`, `study.ts`, `worksheet.ts` and platform utilities implement [local study](STUDY.md). |
| Platforms | `app/plugins`, `app/app.config.js`, `app/app.json`, `app/src-tauri`, `app/public` and `app/scripts/ci/web-shell.js` cover mobile configuration, desktop, browser installation and offline delivery. |
| Backend | `server/db` supplies identity, storage, migration, policy, push and expiry workers. `server/scripts` includes the server-identity and legacy-inventory commands. `vendor` contains pinned SDK source archives referenced by the two npm locks. |
| Quality and delivery | `app/tests`, `server/db/*.test.js`, `app/scripts/ci`, `scripts`, `config` and `.github/workflows` cover source checks, browser fixtures, candidate metadata, package validation and delivery. |

The map covers the maintained entry points and integrations. It is not a line-by-line audit. Refer to [test evidence](TESTING.md) for the distinction between source, isolated runtime, device and deployed behavior.
