# Offline changes and recovery

The local class and its subjects, lessons and homework always use the local store. No guest class is silently assigned to an X-Center ID account. For managed accounts the app distinguishes downloaded copies, local drafts and confirmed server revisions.

1. The caller reads the record and its revision. An edit writes the minimal update payload to the owner's queue before attempting delivery. A saved mutation ID and base revision make retries safe.
2. On foreground, reconnect or an available native background task, `app/data/sync.ts` resolves the current session. A pending item is sent only to its original server under the matching account. The queue contains no credentials.
3. `app/data/outbox.ts` serializes changes. When the user edits again during an upload, the later edit retains the returned base revision. A dropped response can be retried with the same mutation ID. A competing remote change requires explicit resolution.
4. Open Settings and the X-Center ID management sheet to inspect pending changes. Review both copies before choosing one. Drafts that can no longer be delivered stay available for review. A former user's queue is never replayed under the next account.
5. Sync choices for settings, personal plans and study notes are separate from class membership. A pause keeps an existing remote copy. Class operations that cannot be replayed safely, including membership, booking and new shared records, require connectivity.

Cache cleanup excludes offline classes, personal records and unfinished edits. Sign-out clears downloaded class copies but leaves account-scoped drafts. Older outboxes without reliable owner binding are stripped of credentials and kept for recovery. They require review before import. AsyncStorage is local application storage, not a vault for credentials. Device security and browser profile isolation still matter. Background task scheduling depends on the operating system.

## Planner and study

The account container holds private records in `personal-planner` and `personal-study`. A record uses a UUID, type, title, notes, class and subject references, UTC instant, completion and removal flags, plus optional duration, progress and target. Only homework, exams and goals are accepted for the planner. Study records are sessions, summaries and exercises. None of these can issue grades. The lists include removal markers so an older device can catch up. A missing response cannot delete local entries.

The client reads only the current owner and server namespace. Guest plans and items belonging to the offline class stay on the device. Managed changes are visible from the durable queue before upload. A pending change wins over cached or newly downloaded data until acknowledged or explicitly resolved. The upload compares its base revision. Download processing checks the entire response, skips dirty or newer records and uses the same local serialization queue as outgoing changes. When a switch is off, the server refuses new reads and writes for that category. An intervening pause keeps the unsent entry. Switching on resumes delivery with conflict checks. A settings draft overlays only preferences and homework completion, so fresh provider names, roles and class membership can still arrive.

Home, Registry, Calendar and local search share `app/data/agenda.ts`. School dates are grouped by device-local day. A booked time takes precedence over a general exam date. Personal items remain identifiable and separate from shared content. An offline assignment's completion flag is stored on that assignment and never enters managed account settings.

## Session changes and restricted lessons

The account store advances an in-memory version when a sign-in, renewal or sign-out is committed. Record callbacks compare their original version before saving or clearing records. Writes that change the session also compare the expected current token inside the serialized account operation. A late submission from a previous student cannot enqueue edits under a new owner. Local classroom records remain device-specific.

On disconnect the record hooks invalidate outstanding reads and reload from the permitted local cache. A record marked `onlineOnly` never enters the ordinary edit queue or device cache. Scheduled lessons and their booking lists finish loading before the agenda reports that it is ready. Missing times contribute to its incomplete-data notice. Private queue delivery requires a literal enabled switch for the specific category.

The foreground worker rechecks mounted online-only records once a minute while active. Returning to the agenda, list, calendar or a detail view also requests a check. Concurrent views share one pass with at most four simultaneous reads. A connection problem hides the affected record and allows a later retry. A denied read also refreshes the parent references. If the record returns under the same ID, the new link starts without the old title. These checks supplement server authorization on every read and change. They cannot withdraw a copy someone already saw.

### Removing a shared record

A confirmed removal or departure expires the exact account-scoped cached copy and signals mounted readers to drop their results and ignore responses still in flight. The parent index refreshes normally. Restoring an entry reloads the record and its parent. A failed operation leaves the local copy intact. The synced edit queue has a different storage key, so outstanding edits remain available for review if access later changes. Offline classes use their own serialized local recovery flow.

### Interrupted private updates

Private planner and study records are complete snapshots. A retry of the latest mutation returns the already accepted fields with the original revision. The client also understands earlier servers that returned just a revision and uses the queued body for that receipt. An equivalent full snapshot repairs a cached receipt left by an interrupted older client. Cleared optional values stay cleared.

An open editor accepts a new receipt for an identical pending item. A change to the subject, target, progress, duration or any other editable field forces a review instead. Pending rows distinguish waiting for a connection from conflicts that need attention in Settings → Manage account & data. The review shows both copies, preserves the draft until a confirmed decision and uses the official sheet's light or dark appearance.

## Two windows on one device

`app/data/storageTransactions.ts` queues local class changes, pending account changes and network replay separately. Browsers supporting [Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API) serialize these operations across tabs of the same origin. A delayed upload does not hold a local write lock. Each replay rereads the queue after obtaining its turn and checks the signed-in account on either side of delivery. The lock names contain no account, token or record identifier. Native clients and browsers without this capability still serialize operations in the current runtime. On an older browser without Web Locks, avoid editing offline in several windows simultaneously.

The web adapter for AsyncStorage 2.2 uses localStorage. [Storage events](https://developer.mozilla.org/en-US/docs/Web/API/Window/storage_event) prompt the other tabs to read updated class links, personal entries and pending work. They do not carry a trusted update or cause remote writes. Personal views filter keys by the active server and owner. An open editor retains its original values for comparison. An earlier editor cannot silently replace a new queued draft even when the remote revision is unchanged.

A change ID identifies a particular unsent draft. The local `_pendingId` is excluded from personal upload bodies and shared write projections. Recording the queue precedes updating the downloaded copy. An interrupted cache write can be recovered from the queue. A successful response with only a revision uses the submitted editable fields and the existing shared context. Fresh server responses remain authoritative for membership and account roles.

## Interrupted class creation

The class and classwork editors keep one submission ID in memory until a save succeeds. If the connection drops, retry from the same form without changing the fields. The server checks the same account, role, class, subject and validated content. It resumes missing links without adding a second assignment, moving existing bookings or sending duplicate class announcements. Closing the editor loses this retry context. Check the directory or register before starting another copy. Changing the form or successfully submitting it starts a separate operation. Offline class creation stays local.

### Loading a busy class

The focused screen requests the record types it needs through `recordDemand.tsx`. Lists share four first-read slots in `recordReads.ts`, before session lookup and network access. Opening one item, changing it or checking an existing online-only grant does not wait behind that list. Offline class reads stay local. `sync.ts` separately limits foreground permission checks to four workers.

Each mounted reader owns its cancellation signal. Removing a reference, switching accounts, refreshing, editing or unmounting cancels its pending read. Generation checks still discard late replies from transports which cannot cancel. The stored owner must match the linked list before a request can leave. Responses delivered in the same turn share a single copy of the map in `linkedRecords.tsx`. An ID removed and later added gets a new identity, so a delayed result for the old grant cannot fill the new row. The displayed order follows the parent, including integer-like IDs.
