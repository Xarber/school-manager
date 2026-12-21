# Offline changes and recovery

The local class and its subjects, lessons and homework always use the local store. No guest class is silently assigned to an X-Center ID account. For managed accounts the app distinguishes downloaded copies, local drafts and confirmed server revisions.

1. The caller reads the record and its revision. An edit writes the minimal update payload to the owner's queue before attempting delivery. A saved mutation ID and base revision make retries safe.
2. On foreground, reconnect or an available native background task, `app/data/sync.ts` resolves the current session. A pending item is sent only to its original server under the matching account. The queue contains no credentials.
3. `app/data/outbox.ts` serializes changes. When the user edits again during an upload, the later edit retains the returned base revision. A dropped response can be retried with the same mutation ID. A competing remote change requires explicit resolution.
4. Open Settings and the X-Center ID management sheet to inspect pending changes. Review both copies before choosing one. Drafts that can no longer be delivered stay available for review. A former user's queue is never replayed under the next account.
5. Sync choices for settings, personal plans and study notes are separate from class membership. A pause keeps an existing remote copy. Class operations that cannot be replayed safely, including membership, booking and new shared records, require connectivity.

Cache cleanup excludes offline classes, personal records and unfinished edits. Sign-out clears downloaded class copies but leaves account-scoped drafts. Older outboxes without reliable owner binding are stripped of credentials and kept for recovery. They require review before import. AsyncStorage is local application storage, not a vault for credentials. Device security and browser profile isolation still matter. Background task scheduling depends on the operating system.
