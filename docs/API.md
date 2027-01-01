# School Manager API

Use the single configured HTTPS origin. Responses are private and non-cacheable. The default method is JSON POST. A successful response includes `success`. API failures use HTTP status and a safe `error` message. A session rejected with `SESSION_EXPIRED` must be removed from active use. Transport failures preserve local drafts.

## Identity and storage

See [X-Center ID](XCENTER_ID.md) for credential, legacy migration and environment setup. The mounted account endpoints are in `server/db/routes/xcenter.js` and `privateAccount.js`. The latter runs exclusively for managed accounts. GET profile, avatar and friends through `/api/account/xcenter/`. The profile comes from a fresh UserInfo response, the photo is fetched through the authenticated SDK, and a friend without an app-specific subject cannot be messaged.

Use `/api/account/get` to retrieve stable user and class references. Send the previous `_revision` with settings and shared snapshot edits. Use a fresh `_mutation` UUID for each new offline edit and reuse it for a retry. A stale revision yields HTTP 409. GET and POST `/api/account/sync` control settings, planner and study separately. Private entries use `/api/personal/list`, `get` and `update`. The caller cannot select a different owner. A removed entry is a tombstone so other devices can observe the removal.

After `GET /api/account/callback`, use the original proof with `POST /api/account/xcenter/pickup`. Only a clean `access_denied` response is reported as `CANCELLED`. An issuer rejecting the app returns `SIGNIN_UNAVAILABLE` (503), and a profile missing required fields or a verified email returns `PROFILE_REQUIRED` (400). Other failed exchanges return `SIGNIN_FAILED` (400). A failure issues no session. Use a fresh request after resolving the cause. Older apps fall back to their general sign-in error.

## Registry and conversations

Opening class Posts uses the same bounded request queue as class chat and the school feed. For concurrent reads the service can share a waiting page for one specific timeline and cursor. Posts and chat have different collections. Individual messages, private conversations, credentials and membership decisions remain separate. A write invalidates waiting groups, and a later read never joins a request already sent.

Both generations of the account endpoint filter class bookmarks against the current roster. A moved class disappears when archived or when the member leaves. An active selection that disappears falls back to another visible class, or to an empty selection. The offline selection stays intact. During the parallel rollout, the old app keeps its original classes that have no managed copy. A provider failure interrupts the lookup, so an unavailable roster cannot be mistaken for an unmigrated class. The response never rewrites the saved bookmarks.

The existing classes, subjects, homework, lessons, communications and materials API names are retained. The API checks the current class, subject and referenced item before access. `classes/scheduled` validates exam assignments, eligible students, date limits and seat capacity. Grade writes and attendance updates in `classes/register.js` require a teacher on the roster. A student may fetch only their own results. Invitations reserve a seat with an atomic revision check. Teachers must already be approved to redeem staff invitations.

`/api/chat/messages` and `send` take a kind and target. Direct threads need a current X-Center friend and a School Manager account on the same registration. Class and school threads require active membership. Use the same message UUID for retries. Paging cursors come from the provider. The service can read authorized shared content. This is not end-to-end encrypted messaging.

## School enrollment and administration

1. A designated application administrator registers a school with its exact institutional domain at `schools/create`. `GET schools?view=mine` lists the caller's verified, active memberships. Only application administrators can use `?view=office` to manage schools and review domain reports.
2. Send `{email}` to `schools/email` when the user submits the address. The exact normalized domain selects the school. A missing school returns `{missing:true, domain}` and records one anonymous report without sending mail. An existing membership returns `{schoolId, joined:true}`. Otherwise the response includes `{schoolId, expiresIn:300}`. Supplying `{schoolId, email}` still works for resends and older clients. The API mails a six-digit code with English or Italian HTML and plain text. Submit `{schoolId, email, otp}` once to `schools/enroll`. Five attempts, five minutes, and the same school, account and address are required. The personal X-Center ID email alone cannot enroll a member. On success `{joined:true, id}` gives access to events, posts and documents. The client checks its own directory entry after a lost response. A verified but unfinished request can resume for ten minutes with `{schoolId, email, resume:true}`.
3. If another account holds the address, successful email verification returns `{joined:false, review:true}`. An independent school or application administrator can open `schools/transfers` with `{schoolId}` and decide through `schools/transfer` with `{schoolId, id, requestId, revision, approve}`. Only the stored applicant can receive the address. Declining preserves the original member. Approval ends the former membership and binds the address to the applicant, who must verify a new email code before admission. An interrupted approval remains visible with `approved:true`. Retry it with the latest revision. No staff rights or personal records move.
4. To present a badge, a current member sends `{schoolId}` to `schools/badge`. It returns an opaque code, a PNG data URL in `qr` and `expiresIn:60`. Another signed-in user sends `{code}` to `schools/check-badge` to see the member’s name, surname, username, school name and domain, and `checkedAt` in epoch milliseconds. The server checks the current account and membership again and consumes the code once. A check grants no access.
5. Existing versions keep `schools/verify-email`, `schools/verification-code` and `schools/join` for office-assisted enrollment. They use the same address ownership rules and cannot issue or accept personal badges in place of office codes.
6. App administrators can appoint a verified school member. School administrators can manage membership and publish events and documents. Removing staff rights precedes suspending that member. School feed and document reads always require membership. The service retains a keyed challenge and sealed delivery address during verification, an address digest for uniqueness and a roster reference. The readable verified address belongs in the member's private container.

Both forms of `schools/email` share [account, mailbox and school network limits](SECURITY.md#verification-on-school-wi-fi). A 429 means the request was refused. Wait for `Retry-After` when supplied and never retry a mail request automatically.

The resources API accepts exactly one of `schoolId` and `classid`. Links must use HTTP(S) without embedded credentials. Set `RESOURCE_UPLOADS=true` to enable managed documents separately. When unset, it inherits the older `ALLOW_UPLOADS` switch. The server advertises both flags separately and limits each upload to `UPLOAD_LIMIT` MiB, capped at 25. Accept one PDF, PNG or JPEG with a matching signature and filename. This check does not scan for malware. Downloads are attachments. List responses hide provider file IDs. Removal checks the original revision and retains a private deletion marker until byte deletion succeeds. Managed submissions keep a minimal removal receipt to prevent replay.

`management/teacher` records a pending request, with no change in permissions before administrator approval. `management/directory` and `management/action` cover accounts, requests, schools, classes and voluntary feedback. Searches expose only administrative metadata, request reasons and submitted feedback. Disabling an account invalidates previous sessions. Class and school removal is reversible archival. No production deletion or retention purge is performed.

## Family

The student creates a ten-minute family invitation. An adult uses a separate X-Center login and redeems the code with `family/request`. Both sides can inspect `family/list`. Only the student can approve a nonempty selection of their current classes. Either party can revoke. `family/report` rechecks the grant and roster, then returns only the named student's grades and attendance for the selected classes. Family membership never authenticates the adult as the student. The application cannot determine legal guardianship from a code. Institutional procedures must confirm the relationship where required.

`GET /api/account/xcenter/connection` reports `accountTotals` only as a Boolean. A missing field means no totals. `GET /api/account/overview` returns the current user’s storage used, capacity and linked application count only with the separately granted `account_overview` scope. Otherwise it returns 403 before contacting the account administration API. It never accepts a target user. X-Center start accepts only an allowed web login route or the fixed Android return link. Browser requests declare the web client and an approved Origin. A same-origin GET or HEAD without Origin requires browser Fetch Metadata and the exact configured HTTPS host. A pickup with `checkOnly: true` and the matching verifier returns readiness without consuming the grant. Browser authentication also checks the tab marker and session cookie.

## Class materials and the resource library

`classes/materials/get` accepts a class, subject or material ID. A class returns a flat list of class and subject links without duplicates. A subject returns only its own links. A material ID returns one item. The original database resolves ownership through these two parent types. Homework, private responses and lesson attachments never grant access to the class library. A material link needs an HTTP or HTTPS address without embedded credentials.

Set `summary: true` on `resources/list` to receive only IDs, titles, descriptions, subject references and dates. Supply `resourceId` to select one result. These options check the same current access and removal state as normal pages. A search phrase never has to leave a device.

A class `resources/list` response with `classMaterials` enables the subject picker and register-backed links. Teachers use `classes/materials/add` with `type: "link"`, an optional `subjectid` and a submission UUID. Edits use `classes/materials/update` with the original material ID and revision. A title can be up to 100 characters on X-Center ID. The original database retains its 50-character limit. The subject belongs to the original parent and cannot be changed by an edit.

`server/db/materialLinks.js` resolves new index entries and previously migrated snapshots against current class membership, the live parent and the material itself. A page may be empty and still have a continuation cursor. Treat the displayed revision on a recoverable link as the material revision. Removing it in either interface moves it to the teacher’s Deleted items. Restoring it uses the usual register operation. Older standalone links, school documents and file uploads retain their existing handling. An older API without the feature flag keeps the original class link editor.

## Messaging and documents in the application

Profile → Messages loads class and joined school choices. The separate Import Friends action asks X-Center ID for the current friend list. The client keeps names in memory and does not upload contacts. Direct messages require a current friend with an active School Manager account on every read and write. Class feeds check the roster. School feeds check active membership even for app administrators. Each request to `chat/messages`, `chat/send` or `chat/remove` supplies the channel kind and target. Messages carry a client-generated retry ID. Removal requires the current revision and the sender or a moderator of that group. The resulting record keeps only a timestamp. Losing access clears the visible thread when a read or write is denied.

Service records are ordered by key. Each response sorts within a page, so the first page can miss new replies. The client follows up to three pages when opening or manually refreshing a conversation. After an ordinary successful read the focused room waits 15 seconds, reads one more page and eventually cycles back to the start. Long histories can take several ticks. Moving to the background aborts the read and clears the timer. Returning normally rechecks membership and reloads the first pages before showing media. The user can load more manually. The client merges by identifier and revision and sorts by timestamp, preserving removal markers. A failed send retains its draft and retry ID until edited. This is server-mediated messaging, without an end-to-end encryption claim.

`data/chatRefresh.ts` schedules a single retry after a transient failure. The first delay is 30 seconds for ordinary connection failures or 60 seconds for HTTP 429 and 503. Repeated failures double the delay up to 120 seconds. Ordinary retries add less than five seconds of random delay. The room preserves a pending cooldown during suspension. A manual refresh can try sooner. A rejected membership or session stops polling until a deliberate retry. No send, upload or removal is replayed by this timer.

If a class or school read finds the shared waiting list full, the API can include `slowPolling: true` for two minutes on successful pages and on its own `503 STORAGE_BUSY` responses. A room with a page waits two minutes before its next automatic check. A refused reader still waiting for the first page spreads the retry across a 50-second window after the usual delay. This leaves time for new arrivals before earlier readers return. The next ordinary success restores normal timing. Direct conversations, manual refreshes, writes and older clients keep their existing behavior. Earlier servers simply omit the field.

Profile → Schools includes email enrollment, a member badge with a countdown, QR scanning with manual fallback, administrator transfer review, events and a shared library. The camera permission is requested only when scanning. Files are selected through the system picker, checked against the advertised limit and downloaded through the authenticated API. The client checks length and digest before exporting. Web uses a Blob download and native uses the system share sheet. Retained copies in external applications are outside the sync service.

## Register and roles

In Profile a student can request teacher access with a description of their school role. Only an administrator can decide the request. An approved teacher can join several classes by invitation. Each class can have several teachers and a subject can reference a subset of that class's current teachers. The teacher list describes who teaches each subject. The class teaching team manages the register together. A subject association alone never grants class access.

Registry → Grades offers teachers the current roster. Class teachers publish, correct and withdraw student results. A new result can refer to an assignment or eligible exam in the same subject. The server validates numeric scores against the subject scale. Published scores retain their original maximum after a scale change. The client submits a stable operation ID on retry and the original revision on correction. Withdrawal archives the shared record and the student's next read replaces the personal copy with a withdrawal marker. Older grade records with no known maximum remain readable.

Students can view their own results and filter by subject. The grade goal is an estimate assuming equal weights. Normalize each known score by its maximum, then subtract that total from the target fraction multiplied by the number of results after the proposed assessments. Express the difference on the current subject scale. Divide by two for two equal grades, or subtract a proposed first grade to find the required second one. Round the minimum up to a hundredth. Negative requirements become zero and impossible requirements are marked out of reach. No projected grade is written to the register.

Registry → Attendance uses a local calendar day. A teacher explicitly selects present, late, absent or excused. Untouched rows remain unchanged. The API checks the daily revision, current roster and staff role. Concurrent changes require a fresh read. Students see only their own history. Student report caches are account, host and class specific and marked with the time of the last successful read. Staff and family reports are held only while viewed and require a connection. Local classes never issue grades.

Profile → Family access lets a student generate a ten-minute code and approve individual classes. A separate account enters the code to request access. Refresh after either step to see the other party's response. No automated verification of age or legal status is performed. Profile → Feedback and ideas accepts problem reports, requests and comments from managed accounts. The body and category are visible to administrators. Do not include student records.

## Scheduled exams

The managed student view includes `requestRevision` only for an ordinary exam eligible for offline requests. The value is the current lesson revision. `classes/scheduled/request` accepts the same choice as `update` with that `lessonRevision`, the schedule's `_revision` and a UUID `_mutation`. The current state can confirm an earlier successful choice without another write. A change to a seat requires matching versions and a fresh membership, booking window and capacity check inside the same reservation queue as live requests. A valid response echoes the UUID as `receipt`. Teachers and restricted exams require a live workflow. Earlier clients continue to use `update`.

An exam can be visible to the entire class or to a named subset. Eligibility is checked server-side when listing, reading and booking. Students never receive the list of recipients or other students' names in a booking. A schedule with no slots is a valid starting state. Teachers add dated slots, choose capacity, review and assign eligible students, remove empty slots and open or close self-service booking. Class teachers see the roster.

A student's `classes/scheduled/update` takes the lesson ID and a future date. Moving between slots requires the previous date, cancellation requires that date and a null destination. The server checks the existing booking, lock, time, capacity and exclusions before atomically replacing the schedule. A move to a full slot leaves the first seat reserved. Retried requests cannot cancel a different booking. The UI refreshes after a conflict.

The X-Center ID route groups simultaneous student changes by lesson in `server/db/examBookings.js`. It processes arrivals in order and includes at most one choice per student in a conditional save. Each response shows only the caller's booking and anonymous occupancy counts. A competing write restarts the decisions on the latest schedule, up to four attempts. A lost receipt requires a fresh read. Repeating an already applied choice leaves the revision alone.

The queue is local to one running API instance. It admits two outstanding requests per student, 64 waiting per lesson and 256 active students per instance. It checks for expired sessions, disconnected callers and a 15-second deadline before applying each choice. Busy callers get HTTP 429. These limits do not cancel a write already sent to storage or establish global ordering across instances.

## Text from class and school documents

POST `/api/resources/text` with the same `classid` or `schoolId`, resource `id` and numeric `revision` shown by the library. It requires current membership and a readable PDF in that container. The server verifies the byte count and SHA-256 digest before parsing. The response includes `text`, the number of `pages` read and a `truncated` indicator. No text is persisted. Reopen changed documents (409). A scan without an embedded text layer, an encrypted file or malformed content may return 422. There is no OCR or URL fetching here.

The PDF worker reads at most 40 pages or 20,000 characters, has an empty environment, disables evaluation and fetches no document addresses. Two concurrent extractions per process, six requests per minute per user, a ten-second parser limit and a bounded V8 heap constrain work. A worker isolates parser failures but shares process privileges and native memory. Keep the parser updated and apply host resource limits. Only the user's device runs study models.

## Priority membership and booking windows

Only class teachers can POST to `classes/priority/get` with `classid`. Its response contains student member IDs and the class revision. Send the complete `students` selection, `classid` and `_revision` to `classes/priority/update`. A stale roster returns 409. A priority flag describes access only, never a diagnosis. No flag is present on a student profile.

Lessons, exams and homework accept one of `priorityOnly: true`, a nonempty `audience` of current students, or the whole class. A hidden assignment is unavailable to students. A priority-only assignment with an empty current cohort stays private. Changing priority may revoke access but never erases an existing seat or a historical grade.

`classes/scheduled/add` accepts a nullable `campaign` with a UTC `opensAt`, priority window, advance notice and two reminder intervals in minutes and a coordinator notification preference. Omitting it on edits preserves existing settings. Sending null clears the window without cancelling seats. A manual lock stops booking regardless of time. The server checks current access, the opening instant, outstanding priority students, exclusions and the deadline on every attempt. Once the last priority reservation releases the window, cancellation does not close it. A teacher sees the phase and aggregate progress. Each other participant receives only their own eligibility, next transition and anonymous occupancy. Notifications do not control access.

## Optional notifications

GET `/api/notifications` returns the delivery capability, public VAPID key when configured, and the calling session's subscription state. POST `/api/notifications/subscribe` accepts a locale (en or it) and an address of type expo (token) or web (endpoint and keys). POST `/api/notifications/unsubscribe` revokes the calling session's address. All require a current managed product session. Registration cannot set the owner or the session ID. No read API returns the underlying device address.

The worker starts only in the server entry point when SCHOOL_PUSH_ENABLED is true. Set EXPO_ACCESS_TOKEN on the backend if Expo push security is enabled. Web Push additionally needs WEB_PUSH_SUBJECT, WEB_PUSH_PUBLIC_KEY and WEB_PUSH_PRIVATE_KEY from the deployment's VAPID configuration. No keys are generated during startup. The default off state prevents accidental delivery by local tests. A running server polls once per minute without overlapping work. Turn off the flag and restart only this API to stop dispatch. Delivery and booking are independent.

`db/bookingNotices.js` determines notices from the same clock, membership and seat policy as the booking API. Pre-notice, waiting, access, recurring reminders and optional coordinator milestones use short generic text. Current authorization is checked again immediately before dispatch. A hidden or locked campaign, unavailable seat, completed reservation or expired event suppresses student reminders. The class work feed covers published assignments, ordinary lessons and announcements. Class data persists if enqueue fails. A failed queue operation is logged without its content.

`GET /api/account/xcenter/connection` returns the authenticated session's `status` as `active` or `email_reauthorization_required`. Protected requests during the latter state return 403 with `REAUTHORIZE`. Reconnect through the normal start endpoint using the current session and `reauthorize: true`. This is mutually exclusive with legacy migration. Definitive session expiry returns 401 with `SESSION_EXPIRED`. Retry transient service failures later.

Class invitations are previewed online before joining. The server accepts the three groups of four hexadecimal digits used by this branch and four groups from the legacy generator. Original expiry, usage and role checks apply to both. The issuer must still teach the class. Joining an existing class must not consume another reservation. The creator can revoke the code without removing people who already joined. Previewing a typed code keeps it in the current screen instead of adding it to browser history.

`resources/file` and `resources/link` accept an optional client-generated operation UUID. Reuse it for a retry of the same selection. The API scopes each operation to the signed-in principal and destination. X-Center file transfers persist the SDK upload ID, a content digest and a one-day expiry in private service records. Retry in the open editor to resume the service transfer from its acknowledged offset. The initial device-to-API form is resent. Changing files starts a new operation. The API checks stored size and SHA-256 through the SDK metadata call and rechecks edit rights before publishing. The transfer ID and backend file ID are never exposed to the client.

### Optional host management

The anonymous GET `/.well-known/school-manager?nonce=<64 lower-case hex characters>` returns a JSON message string and detached Ed25519 signature encoded as hex. The [server guide](HOSTING.md) covers pinning and lifecycle. A configured operator receives `operator: true` in GET `/api/management/teacher`. GET `/api/hosting/status` exposes identity, public code, policy, revision, change time, uptime and capability flags. POST `/api/hosting/policy` requires the observed revision and all three Boolean fields under policy, `pauseEnrollment`, `pauseUploads` and `pausePublishing`. An obsolete edit returns 409. Blocked writes return 503 with code MAINTENANCE. Both endpoints require administrator role and operator allowlisting.

### Private developer ideas

GET `/api/ideas` returns the provider account's records with revision numbers. POST `/api/ideas/save` accepts a validated idea and revision (zero for a new ID). POST `/api/ideas/remove` accepts the ID and observed revision. All three use the current user's container. There is no administrative or cross-account lookup. See [Ideas](IDEAS.md).

### Timetable and noticeboard

Class updates accept local weekly hours and a subject ID list per period. The server checks teacher membership, class revision and subject ownership, sorts by start time and rejects overlapping intervals at minute precision. Adjacent periods may share an end and start time. A period with multiple subjects is a single interval. Existing seconds on older records are accepted.

The original spelling of `classes/comunications` is part of the HTTP contract. Send `summary: true` to `get` for background refresh. This omits response records. The full detail read is for an active notice and is marked online-only. A teacher sees the responses of that class and a student sees their own. Responses are immutable per student and notice. Use a message of up to 300 characters or an explicit boolean decision as requested by the author. A duplicate returns HTTP 409.

Earlier clients still use `responses/add`. Managed clients use `classes/comunications/responses/submit` for both immediate and delayed answers. Include the displayed notice's `_revision`, its `comunicationid`, a UUID `_mutation` and either `state` or `message`. The two routes share one private response per student. The server checks current access and the exact version, returning the same `receipt` only for an identical retry. A change to the notice produces HTTP 409 (`NOTICE_CHANGED`). A reply recorded before a later edit carries `previousVersion` when its original revision is known. The retry ID is never included in the response list.

### Exam changes after booking

The scheduled exam endpoints use the same opening rules on creation and on later edits. A timed opening must precede at least one slot. An exam with no remaining future dates is closed to further booking. Hiding an exam blocks student reads and writes immediately, while class teachers can still inspect, pause or edit it. A roster change can remove a student's access without silently deleting an existing reservation. The teacher may keep the exact reservation or explicitly release it. Each new seat or move requires current membership and eligibility. Use the schedule revision when changing capacity or seats and the prior booking time when moving or cancelling.

## Classwork revisions and reservations

Teacher edits to `classes/homework/update` and `classes/lessons/update` include the current `_revision` and a mutation ID. Ordinary text edits preserve the audience and bookings. An attached booking prevents deleting the lesson or changing its scheduled type. A teacher can remove a date only after clearing its seats or moving everyone to another date in the same revision. Closing the schedule requires an empty roster and matching schedule revision. A subject referenced by timetable periods or containing assignments or materials cannot be detached. A conflict returns 409.

### Class trash and leaving a class

Managed deletes are recoverable. POST to `classes/delete` or `classes/{subjects,lessons,homework,comunications,materials}/delete` with that record's ID field and the displayed `_revision`. Only a current class teacher can remove shared work. The server conditionally archives the single service record, keeping its ID, membership, attachments, restricted audience and original links. Class listings, single-item readers, booking and notification authorization ignore archived records. A class archive also hides all its descendants. No personal X-Center ID data is erased.

`classes/trash` with a class ID lists only that class's recoverable records for teachers. Without it, it lists the teacher's archived classes from their own bookmarks. POST the same ID field and current trash revision to the matching `restore` route. Restore the parent first. An administrative hold is reversible only through administration. These are service records retained for recovery, with no automatic purge.

A 409 can indicate a changed revision, issued grade, timetable conflict, unclosed booking or linked classwork. No records are cascaded away. Close an empty booking via `classes/scheduled/delete` with the schedule revision. A student or an additional teacher can use `classes/leave` with `classid` and `_revision`. Only the caller's membership and priority flag are removed. A remaining teacher, reassignment of subjects and cancellation of the caller's future reservations are required where relevant. Rejoining requires a valid invitation. Existing results stay in the school register.

### Administrator theme assignments

Only application administrators see the assignment and `themeRevision` in the accounts directory. POST `management/theme` with that revision, the principal ID, its current `revision` and `theme` (an assignment identifier from the administrator directory, or null). A single conditional write to the X-Center service record `appearance/assignments` maintains a single locked assignment and the current Red grants. Release the existing exclusive assignment before moving it. Each write records the latest actor, target, action and time. No account is automatically selected by name or imported legacy theme.

The account response returns only its own `themeGrant`, separate from normal preferences in the user's private container. The assigned user cannot issue a grant or clear a locked assignment. POST `account/theme/leave` with the current Red grant ID to decline it. An old request does not revoke a subsequent assignment. This is a presentation preference and conveys no other access.

### Role changes during a session

`app/data/useSchoolRole.ts` checks the role on Account role and when a connected X-Center user opens the full class directory. On a difference with the displayed profile, it asks the account data reader for a fresh server copy. The class list and creation form use that same profile. A teaching approval lets the person create a class, without promoting them inside any existing roster. The service still checks every protected operation. A refresh never sends a role as an account preference.

### School membership changes

An unfiltered `GET /api/schools` remains available to earlier clients that choose an institution before entering an address. `GET /api/schools?view=mine` reads only verified schools, with the caller’s own `joined`, `suspended`, `staff` and `canPublish` flags. A selected school uses the same endpoint with `&schoolId=<id>` to avoid listing everyone else’s schools on each recheck. The member directory remains a separate staff operation. A suspended member sees the school office recovery message, can refresh after reinstatement, and cannot request another email challenge. Restoring membership does not appoint the person to the office.

`GET /api/schools?view=office` separates directory management from membership. Its `reports` list contains an opaque ID, exact domain, revision and request ID. `POST /api/schools/dismiss-domain` takes `{id, requestId, revision}`. A concurrent dismissal returns 409 and a removed record returns 404. Creating a matching school removes its domain from the list on the next read. A school office role alone cannot read or dismiss these reports.

Membership changes take effect on the server for each request. The app revisits the selected section on focus, foreground and document refresh. It retains an accessible section or returns to the appropriate view if a role has changed. Already displayed material cannot be recalled remotely. A school officer must have active membership when issuing a code and when another person uses it. App administrators can administer the directory without seeing school content. These rules are checked with the isolated school and browser suites.

### Teacher booking proposals

The scheduled exam response for a teacher includes `classRevision`, `lessonRevision` and `fillCandidates`. During priority access the candidate list contains only eligible unseated priority members. During general access it contains all eligible members still waiting. It is empty in other phases. Student responses omit all three fields and mask other participants.

A teacher submitting `classes/scheduled/add` may send `review` with `fill`, `swap`, `clear` or `reschedule`. Pass the revisions returned by the teacher read, including the schedule's `_revision`. The API rereads membership, the lesson and the schedule, validates the submitted times and seats, and rejects stale review inputs with 409. It checks the current early window when adding random assignments. It then uses a single conditional replacement for the complete schedule. Class and lesson records are separate reads. As elsewhere, access to a saved seat is subject to fresh membership checks even if a roster change overlaps that write. The operation never stores the list of candidates or a proposal.

## Retrying a classroom submission

POST `classes/add` and the subject, lesson, homework, communication and material creation routes accept an optional UUID in `_mutation`. New clients reuse it for the same form after a lost response. The service derives a stable 24-character ID scoped to the principal and collection. A private digest covers the normalized fields, parent and any initial booking plan. A changed submission or a deleted record returns 409. Invalid identifiers return 400. Legacy requests without this field use fresh IDs.

Creation resumes in order. A class needs its private bookmark. An exam needs its service schedule before its subject can list it. Conditional creation preserves newer values and existing seats. Only the first successful insertion into the parent's references announces the record. An interruption before that insertion may leave an unlisted draft in service storage. A same-form retry repairs it. The digest never enters a class response.

### Standard periods and timetable edits

A teacher reading `classes/get` receives `standardPeriods` as a list, initially empty. Older servers omit it and new clients retain the single-period editor there. Students see only the actual `schedule`. The two fields may be changed together with one `classes/update` revision and mutation ID. A template row has local `startTime` and `endTime` in HH:mm and an array of distinct `days` from 0 (Sunday) to 6. Hours must have positive duration. Merge identical spans onto one row. Each day can have at most 40 non-overlapping rows.

The template has no student or subject links. Deleting a template never clears actual periods or moves an exam. The client fills only explicitly selected cells and refuses a partial save if the timetable changed or a selected subject disappeared. The teacher's shared template belongs to the class in X-Center service storage. A guest saves to the local class with its existing revision guard. Pending edits retain the same owner and revision rules as the rest of the timetable.

### Saved appearances

The first sign-in with a new X-Center ID account saves `language: "system"` in the user's preferences. Each device chooses its own language until the user selects English or Italian. The legacy schema still defaults to English. Migration copies the stored value, and reconnecting leaves the private record in place. A partial `account/update` that omits the language keeps the current choice.

The optional `settings.savedThemes` array is part of the revisioned private preferences record. The current service returns an empty list for new accounts. Older clients that omit the list on update leave it unchanged. An explicit empty list removes all saved definitions without affecting the active colors. Each record contains exactly `name`, `theme`, `accent` and `tintBackground`. Names must be unique after trimming, canonical normalization and case folding. Limit the list to twelve and each name to 36 characters without control or formatting characters. Only the four ordinary bases and a six-digit RGB accent (or empty default) are accepted. This preference cannot grant, override or revoke administrative assignments.

### Interrupted sign-in

A pickup can return `MIGRATION_PENDING` (409) when the same X-Center ID tries to resume an unfinished import while a transfer lock remains. `LEGACY_BUSY` also covers ordinary edits and joins. `STORAGE_BUSY` (503) means a provider limit or temporary storage failure prevented completion. A consumed pickup cannot be reused. After the wait, start a new sign-in with the same subject. The API rechecks ownership, class membership and principal readiness before issuing a session. Logs contain only the operation stage and a numeric status when available.

### Conversation media and school publishing

`POST /api/chat/messages` returns the existing message page plus a `sharing` object with `maxBytes`, `maxFiles` and `canPublish`. A school request with `includeEvents: true` and no cursor includes the current visible calendar entries as `events`. Replace the previous event list with this snapshot. Existing clients can ignore both new fields. Ordinary text messages continue using `chat/send`.

`POST /api/chat/publish` accepts JSON or multipart FormData. Supply a UUID `id`, a conversation `kind` and `target`, `type` (message, announcement or event) and `text`. Events add `event` with title, ISO date and location. In multipart form, encode the object as JSON in `post` and append up to eight ordered `file` fields. Optional `descriptions` follow that order. The server independently checks current membership and school publishing authority. An event uses the calendar record itself. Edit or archive it through `schools/event` with its current revision. Notices and posts use `chat/remove`. Older deployments do not advertise publishing.

`POST /api/chat/attachment` takes the same conversation scope, the published record ID, zero-based index and `event: true` only for calendar media. It returns an authenticated binary attachment with caching disabled. Storage IDs and grants never go to readers. This is separate from school documents. `CHAT_UPLOADS=true` enables new conversation uploads. The default is off. `CHAT_UPLOAD_LIMIT` is the maximum total MiB per album, clamped to 1–25, default 25. Independent server maintenance can pause uploads. Existing downloads require live authorization even when posting is disabled.

See [the sharing boundary](SECURITY.md#conversation-attachments) and [the Android and Apple testing procedure](RELEASES.md#standalone-test-builds).

The connection check reports `chatUploadsEnabled` separately from `uploadsEnabled`. The latter continues to describe the document and legacy upload setting. Neither flag authorizes a request. The client must use the current room’s limits and permissions. Each shared attachment descriptor includes a SHA-256 digest so the receiving client can verify the exact bytes before presenting or exporting them.

### Class posts

The class inbox row opens Chat. Choose Posts to read or publish inside the same current roster. Notices reads the selected class’s board through the same endpoints as Registry. The email account, active class setting and chat identity stay unchanged. Its private responses never appear in either conversation.

Use the existing chat routes with `kind: "classFeed"` and the class ID as `target`. This selects `class-posts-<id>`. Text and albums can include a server-issued post ID as `replyTo`. A missing or moderated parent returns HTTP 409 with `REPLY_UNAVAILABLE`. The client can clear the reference and keep the draft. Only the ID is stored. The inline excerpt is resolved from current posts, with a fallback for older pages or removed records. Class posts never publish school events or announcements.

### Event previews in chat

Only a successful first-page `chat/messages` response with an explicit full calendar, or the acknowledged removal of the exact event, can drop an event preview from the inbox. An omitted calendar means “no update”. Ordinary paginated messages never retract an event. The inbox keeps the event ID separately from its excerpt in memory so clearing text on blur does not leave an uncorrectable timestamp. Backgrounding aborts the room's current read. On returning, the client checks membership before repopulating excerpts and allowing attachment downloads. Drafts are separate and do not move between rooms.

### Permanent removal of an archived entry

The managed server offers removal only with `MANAGED_ERASURE=true`. The current administrator directory marks eligible archived entries with `canErase` and unfinished jobs with `erasing`. It omits retired entries. User accounts and non-archived entries are ineligible.

1. POST `management/erase/review` with `kind` (classes or schools), `id` and `revision`. Returns counts of related records, links and published files, and a five-minute token. The preview excludes the directory entry itself and pending transfers. Counts can change as interrupted writes settle.
2. POST `management/erase/begin` with the same target, exact `name` and `token`. A successful revision check locks restoration and returns the locked revision. This is the irreversible step.
3. POST `management/erase/continue` with the target and current revision. Each request processes at most 12 dependent records. A successful response gives `complete` and, while incomplete, the next revision. Refresh the directory after lost receipts or interrupted batches. Only an administrator can continue a locked entry. Cleanup runs in the foreground.

Private user copies, saved exports, infrastructure backups and the original Mongo source are outside this operation. An anonymous empty roster and a minimal administrative audit remain under the retired key so old invitations or migration retries cannot restore it. A retired school's domain stays reserved.

### Teacher submissions

The development app posts confirmed changes to `classes/grades/submit` and `classes/attendance/submit`. Both require a teacher, current membership and a UUID in `_mutation`. On success they return that UUID in `receipt`. Keep the older add, update and delete routes for installed clients.

A grade must have the confirmed `expectedMaximum`. An edit must also match the student, subject and original `_revision`. A linked assignment is checked against the recipient's current audience. Attendance takes only changed `marks` and the day's `_revision`. A disconnected editor without a prior read submits `emptyOnly: true` without a revision. The API checks every affected cell, then writes against the current revision. Any occupied cell or conflicting concurrent write rejects the whole submission. No partial register updates.

### School calendar delivery

`schools/event/submit` requires a school publisher, a UUID in `_mutation`, the school ID and the existing calendar fields. Send revision zero for a new event or the ID and current revision for a correction. The response echoes the UUID as `receipt`. A changed, removed or unavailable event cannot be overwritten by a retry. The older `schools/event` route still supports online clients and removal. Neither calendar nor feed responses include retry markers.
