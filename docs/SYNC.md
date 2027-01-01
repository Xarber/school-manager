# Offline changes and recovery

The local class and its subjects, lessons and homework always use the local store. No guest class is silently assigned to an X-Center ID account. For managed accounts the app distinguishes downloaded copies, local drafts and confirmed server revisions.

1. The caller reads the record and its revision. An edit writes the minimal update payload to the owner's queue before attempting delivery. A saved mutation ID and base revision make retries safe.
2. On foreground, reconnect or an available native background task, `app/data/sync.ts` resolves the current session. A pending item is sent only to its original server under the matching account. The queue contains no credentials.
3. `app/data/outbox.ts` serializes changes. When the user edits again during an upload, the later edit retains the returned base revision. A dropped response can be retried with the same mutation ID. A competing remote change requires explicit resolution.
4. Open Settings and the X-Center ID management sheet to inspect pending changes. Review both copies before choosing one. Drafts that can no longer be delivered stay available for review. A former user's queue is never replayed under the next account.
5. Sync choices for settings, personal plans and study notes are separate from class membership. A pause keeps an existing remote copy. Membership changes, invitations, moderation and permanent removal require a live connection.

Cache cleanup excludes offline classes, personal records and unfinished edits. Sign-out clears downloaded class copies but leaves account-scoped drafts. Older outboxes without reliable owner binding are stripped of credentials and kept for recovery. They require review before import. AsyncStorage is local application storage, not a vault for credentials. Device security and browser profile isolation still matter. Background task scheduling depends on the operating system.

## Opening an offline class from 1.0.5

The old app stored the offline class under the correct local key but left its
`_id` empty. Home then treated the class as unavailable. Both a direct class link
and a normal launch now use `openLocalClass` in `app/data/localClass.ts`.
It reads the device record under the same lock as subject creation. For a
recognizable legacy class it fills only the blank identifier with `oflclsid`.
The teacher, notes, subjects, timetable and edit revision stay intact. The
operation never visits a shared class or sends local work to an account.
Missing storage creates a new class. Invalid JSON and unfamiliar records stay
in place for recovery.

## Planner and study

The account container holds private records in `personal-planner` and `personal-study`. A record uses a UUID, type, title, notes, class and subject references, UTC instant, completion and removal flags, plus optional duration, progress and target. Only homework, exams and goals are accepted for the planner. Study records are sessions, summaries and exercises. None of these can issue grades. The lists include removal markers so an older device can catch up. A missing response cannot delete local entries.

The client reads only the current owner and server namespace. Guest plans and items belonging to the offline class stay on the device. Managed changes are visible from the durable queue before upload. A pending change wins over cached or newly downloaded data until acknowledged or explicitly resolved. The upload compares its base revision. Download processing checks the entire response, skips dirty or newer records and uses the same local serialization queue as outgoing changes. When a switch is off, the server refuses new reads and writes for that category. An intervening pause keeps the unsent entry. Switching on resumes delivery with conflict checks. A settings draft overlays only preferences and homework completion, so fresh provider names, roles and class membership can still arrive.

Home, Registry, Calendar and local search share `app/data/agenda.ts`. School dates are grouped by device-local day. A booked time takes precedence over a general exam date. Personal items remain identifiable and separate from shared content. An offline assignment's completion flag is stored on that assignment and never enters managed account settings.

## Session changes and restricted lessons

Sign out from Profile or from Account Overview in Settings. If the device is offline or the server cannot confirm revocation, the local session still ends. Check connected apps in X-Center ID when online. An unfinished message stays tied to the original account. Another student signing in on the same browser cannot send it. Signing back in as its owner allows delivery to resume.

The shared `useSignOut` hook keeps the warning at screen level. `Page` deliberately replaces its contents when the account changes, so a warning inside the old account controls would disappear. Only the result and local session version are needed to display the warning. A new session invalidates it. The storage and revocation path remains in `app/utils/endSession.ts`.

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

### An older tab is still open

The update prompt reloads one window at a time. An older window can still deliver edits to existing records. It must leave the creation of a new class, subject, lesson, homework assignment or notice to a client that knows how to submit it. Reopen or refresh the updated app while online to send pending work.

Both versions use the same per-account queue and storage locks. Cached edits end in the server and owner suffix. New submissions use the full queue key followed by `:submission:` and their retry UUID. This keeps them out of the older client's edit selection. On read, a preview entry with the previous format is normalized only when both the owner and UUID match. The next ordinary queue write persists that form. Review flags and files stay in place.

## Interrupted class creation

The class and classwork editors give each submission a retry ID. Ordinary classes, subjects, lessons, homework and notices retain this ID and their fields on the device after a connection loss. Wait for the saved confirmation before closing the editor. The server checks the same account, role, class, subject and validated content. It resumes missing links without adding a second assignment or sending duplicate class announcements. A successful replay refreshes the directory once for the batch. Restricted assignments and schedule creation still require connectivity. The separate offline class stays local.

## Exam seat requests

Students can request, change or cancel a seat from the saved copy of an ordinary timetable. The exam screen distinguishes cached availability and the last confirmed booking from a pending request. It never gives a student a seat based on local availability. When the request is pending, check or cancel it here or in Account Overview.

The queue contains only the lesson ID, the exam and schedule revisions, the chosen time and any previous time. No student list or priority information is sent from a saved copy. An older API without the student request flag, an edited lesson, a teacher roster or a restricted audience cannot enable these controls offline. Reconnect for the latest schedule. The server may reject a changed timetable even if the preferred slot still appears free. Review and choose again instead of silently moving a seat.

## Notice replies

A student can respond to a downloaded notice while offline. The queue retains only the notice ID, its displayed revision, the student's own answer and the delivery ID. The full set of replies is still online-only. A later edit to the notice or an answer already recorded elsewhere stops delivery. Check the current version and cancel the outstanding attempt before responding again. A cancellation never changes an answer already received.

## Pending messages and attachments

Pressing Send in an open conversation queues the author's work if the service cannot confirm delivery. This covers direct and class messages, class posts and their reply references, school posts, announcements and events. Unsubmitted drafts live in the current screen. The inbox never downloads a message archive for offline use. Live checks still govern friendship, class membership, access to the school, moderation and staff privileges.

Expand **Waiting to send** to inspect the text, event, file names and descriptions. Try again with the original ID or cancel future attempts. A lost response can mean a message is already visible to readers. Cancelling a retry cannot withdraw a delivered post. Account Overview collects pending items across rooms. An explicit rejection stays available for review without repeated automatic attempts.

The queue binds an ordered list of file descriptions to the account, server and submission ID. Native clients use the installed [Expo 58 File API](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/) to copy attachments into app documents. Browser clients snapshot the bytes and wait for the [IndexedDB transaction to commit](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction/complete_event) before clearing the editor. Temporary picker paths and object URLs are never replayed. A small journal in `data/submissionFiles.ts` tracks interrupted copies and cleanup. Acknowledgment or cancellation removes the queue item before deleting only its private copies. If interrupted, the same owner's next sync reclaims them. The original picker files stay untouched.

Keep the app's local storage until the receipt arrives. Uninstalling or clearing site data can remove the only copy. If storage is full or unavailable the editor stays open. An incomplete album cannot fall back to sending only the text. The API validates the contents and current limits again on delivery.

## Class resources and school forms

The author can save a link from an offline class library. An already open editor keeps its destination and the selected subject or file across a connection loss. Uploads require a previously confirmed library limit in that editor. Nothing grants access to an unopened school or its document list offline.

The same queue stores link fields, a revision for an edited class link and one private attachment copy for a file. Its delivery ID travels as `_mutation` on both attempts. The library shows pending items separately from published documents. Cancel removes the outbound copy. It cannot retract a document already received. A fresh request rechecks access, and a newer link revision requires review instead of being overwritten.

## Loading a busy class

The focused screen requests the record types it needs through `recordDemand.tsx`. Lists share four first-read slots in `recordReads.ts`, before session lookup and network access. Opening one item, changing it or checking an existing online-only grant does not wait behind that list. Offline class reads stay local. `sync.ts` separately limits foreground permission checks to four workers.

Each mounted reader owns its cancellation signal. Removing a reference, switching accounts, refreshing, editing or unmounting cancels its pending read. Generation checks still discard late replies from transports which cannot cancel. The stored owner must match the linked list before a request can leave. Responses delivered in the same turn share a single copy of the map in `linkedRecords.tsx`. An ID removed and later added gets a new identity, so a delayed result for the old grant cannot fill the new row. The displayed order follows the parent, including integer-like IDs.

## Outgoing register changes

On a previously opened class a teacher can confirm a grade or attendance changes without a connection. The app stores the author's selected entries, references, grading scale and revision in the same account queue. It never uses these temporary values for a student's average, study recommendations or family report. The teacher sees a pending entry until the service returns its own receipt. From the register or Account Overview, cancel delivery to remove the draft. A queued correction to a particular grade or date must finish or be canceled before another correction to it.

If the teacher has already started marking a day, losing the connection preserves those edits against the day they saw. A new offline sheet is for empty cells only. When the register changes, check the current marks before entering replacements. A withdrawal still requires a connection. The queue does not add a saved copy of another person's report.

## Calendar publications

Both the school feed and the calendar editor can save a publication on connection loss. The calendar remembers the open school's header only while its events or documents are open. It doesn't persist the school directory. A refusal clears the previous header. New events use an author-specific retry key and edited events require the version displayed to the author. A delayed request cannot bring back a removed event. The feed and calendar continue to share one record.
