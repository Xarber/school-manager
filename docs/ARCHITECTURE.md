# School Manager architecture

## Client

Expo Router loads the shared providers from `app/app/_layout.tsx`. The index route manages first use. Home, registry, calendar, study, profile and their supporting routes live under `app/app/(tabs)`. Modal forms use the same contexts as their destination pages. `app/components` provides dashboard controls, the official account overview and reusable forms. The platform and appearance contexts live under `app/constants`.

The app adopts a single deployment from `app/data/db.ts`. API requests pass through `app/utils/apiFetch.ts`. Web credentials consist of an HttpOnly cookie and a tab marker. Native sessions are in SecureStore. Only the default server may adopt a pre-overhaul session. See [X-Center ID](XCENTER_ID.md) for proof binding, legacy migration and the private data boundary.

`app/data/datamanager.ts` defines the record shapes and keys. Shared contexts read the selected class. `linkedRecords.tsx` gathers only the references of the current owner. An offline class has a separate local ID and never enters a remote roster. Guest data survives login and logout. On signed-in devices the owner and server select the cache namespace. A server rejection for lost membership removes the downloaded copy. See [sync](SYNC.md) for drafts and recovery.

## Service

`server/index.js` constructs the Express application and configures origin checks, request identifiers, health probes and routes. The optional MongoDB connection retains earlier account proofs and supplies records for a restartable import. Managed sessions resolve through `db/providerSessions.js` and the official server SDK. Provider credentials and service keys remain server-side.

`db/principals.js` separates the immutable login identity from mutable profile fields. `db/records.js` provides versioned record operations. Authorization uses the current roster, teacher assignments or school membership at request time. Private data resides in the authenticated user's container. Shared classes, membership, exchanges and collaborative data use private service records. The API returns purpose-specific views. [API](API.md) describes the route groups.

## Delivery

The established GitHub workflows build on the existing release and development branches. The overhaul integrates through testing. Building, publishing and deploying are independent steps. The UADS queue records their evidence and prerequisites.
