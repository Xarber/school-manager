# School Manager feature guide

This is the development branch for 1.1.0. The installed version can differ. The list follows the 27 unfinished entries in the [original roadmap](https://github.com/Xarber/school-manager/blob/b92291cd00814a66b72300e543b7cf3c21d8d6ca/README.md) in order, compared with source through `d9777f5`. The [queue](ACTIVE_TASKS.md) and [test record](TESTING.md) track platform checks separately. A working screen in development does not establish a published release.

## Which account to use

- **[Sample class 4B](https://schoolmanager--development.expo.app/sample-class)** opens without an account. Try the interactive timetable, move an oral exam, or write a practice post. Your work disappears when you leave the demo.
- **Offline Class** is for planning on one device. Add a subject on Home, then create lessons, homework and exams. No sign-in is required. This class stays separate when you sign in.
- **X-Center ID** supplies the profile, friends and the private copy of the user's work. Shared resources require current access to the class, school or conversation. All other members need their own accounts.
- **Still using an unlinked School Manager account?** Choose **Migrate an existing School Manager account** before ordinary sign-in. Verify the old account, choose your X-Center ID and check the class list. After linking, choose **Continue with X-Center ID** with that same account on every device. See [account migration](XCENTER_ID.md).
- **Developers** can exercise several roles with the [local school preview](TESTING.md). Its sample accounts and email never operate on real schools.

## Visual guide

[Browse all seven previews](https://schoolmanager--development.expo.app/?landing=1) without signing in or joining a school. Use the arrows to switch screens. Open a section below to see where each one lives. These English browser captures use fictional records in the development version. [Italian](#italian-previews) and desktop views are available too. Access to shared screens depends on your school, class and role.

<details>
<summary><strong>School feed</strong></summary>

**Profile → Schools → School feed**

**My schools** lists only your active, verified memberships. Tap a school to open it. To join, enter the address issued by your school and select **Send verification code**. If the domain is missing, check your spelling. School Manager administrators receive only the domain. You can try again after the school is added.

<p>
  <img src="screenshots/school-list.png" width="230" alt="A verified school appears above the field for joining another school" />
  <img src="screenshots/school-missing.png" width="230" alt="An unknown school address with a warning that only the domain was reported" />
</p>

Application administrators can open **Manage schools** to find existing schools or create one. Selecting an unrecognized domain fills it in on the creation form. Confirm the domain with the school before saving. An administrator can also dismiss the suggestion. Repeat reports stay hidden until the original report expires, up to 30 days.

Enter the six digits from the email. Choose **Verify and join** or press Return. The code works for five minutes. If the connection breaks after verification, choose **Finish joining** when it returns. If the code expires, request a new one.

Each school address belongs to a single X-Center ID. Verifying one that is already linked asks the administrator to review a transfer. In **School office → Email transfers**, compare the two accounts and check who should hold the address. Declining keeps the current membership. On approval, the old account loses school access and the new account must request and verify a fresh code. Its owner receives no other person's work or privileges.

**My badge → Show my badge** creates a single-use QR code for one minute. To check someone else's badge, open **Profile → Schools → Check a badge**. Scan the code or choose **Enter code instead**. The result shows the member’s name, username, school and the time of the check. It disappears when you leave or after one minute. Anyone signed in, including a student from a different school, can check a badge. This never enrolls the person scanning it.

The code below the QR has six groups of four characters. Spaces are optional when typing it. Keep capital letters, dashes and underscores exactly as shown. Press Return or the verification button. If the badge has already been checked or has expired, ask the person to show a new one.

<p>
  <img src="screenshots/school-check.png" width="230" alt="Joining Evergreen Academy with the six digits sent to a fictional school address" />
  <img src="screenshots/school-badge.png" width="230" alt="A member selects My badge and can choose Show my badge" />
  <img src="screenshots/school-scan.png" width="230" alt="Another student can scan a QR code or enter the code by hand" />
</p>

The [browser examples](DEVLOG.md#school-examples) use an imaginary school. Show your badge in person and check the name on the result.

**School feed** shows the newest posts first. Start [writing at the bottom](screenshots/school-composer.png) or tap **+**. Check the audience as you write. **Post** appears when you have something to share. On a keyboard, use Ctrl-Enter or ⌘-Enter to post and Enter for a new line. **Reply** starts a post with an editable @mention that other school members can see. Use **Events** for the schedule or **Announcements** for official notices. Filters appear when those posts exist. School officers who have joined can open **+** and choose **Announcement** or **Event**. Events share one record with the calendar, including changes to the time or location. Removing an event takes it off both screens.

Tap **+** to add photos, videos or files when sharing is enabled. Choose several photos at once to make an album. You can describe individual images for screen readers. Swipe between items or use the arrows. Open a photo to browse the pictures full-screen. Left and Right work on a keyboard, and Escape closes the viewer. Closing takes you back to the attachment you opened. Video and audio load on request. The school’s documents section still holds official forms.

The counter in the post or message counts every attachment in order. The full-screen counter counts only photos. For example, a photo, a PDF and another photo appear as three attachments and two full-screen photos. The current position has a translated accessibility label and a polite live region. Browsing the photos never opens the PDF.

On the web, reaching the first or last item keeps keyboard focus on the arrow you used. A second press there does nothing. Tab and Shift-Tab skip unavailable arrows. Escape closes a full-screen photo and returns focus to the photo you opened.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../app/assets/images/tour-feed-webMobile-dark-en.png" />
  <img src="../app/assets/images/tour-feed-webMobile-light-en.png" width="300" alt="School feed on mobile web with sample data" />
</picture>

[Desktop view](../app/assets/images/tour-feed-webDesktop-light-en.png)

</details>

<details>
<summary><strong>Messages</strong></summary>

**Profile → Messages**

Choose a class or import X-Center ID friends for a direct conversation. Switch rooms and return to your draft while Messages stays open. Send or save it elsewhere before closing the page. Teachers can moderate their class chats.

Use **+** for photos, video, documents or a voice message. Record for up to two minutes. Stop to review, then choose Send or discard the recording. Backgrounding the app ends an active recording. Draft attachments stay in memory while switching rooms. Leaving Messages discards temporary files. File sharing needs an online account and access to that conversation. The offline planner stays local.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../app/assets/images/tour-chat-webMobile-dark-en.png" />
  <img src="../app/assets/images/tour-chat-webMobile-light-en.png" width="300" alt="Messages on mobile web with sample data" />
</picture>

[Desktop view](../app/assets/images/tour-chat-webDesktop-light-en.png)

</details>

<details>
<summary><strong>Lessons and homework</strong></summary>

**Home → Add subject**

Tap the class name on Home to switch classes. **My planner** opens your private work. Tap **Today** or **Tomorrow** to open that date in Calendar. Tap the heading again to return to the same date after browsing a different month. Switching tabs normally keeps your selection. If more than six activities are waiting, **Open in Calendar** below the list takes you to the full day too.

In the offline class, add your own subject and a lesson. In a shared class, teachers assign work. Open Registry → My planner to keep a personal deadline separate. Open a lesson and choose Edit to remove it. Restore it from Deleted items in your class.

Open Registry → Subjects for the active class. Add, edit and delete subjects here, and recover them from **Deleted items**. A subject still in use keeps its linked work and shows why it cannot be removed. Back returns to Registry. Profile → Classes still opens each class's own subjects, including other classes you teach. Both routes use the same permission checks in `components/ClassPage.tsx`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../app/assets/images/tour-agenda-webMobile-dark-en.png" />
  <img src="../app/assets/images/tour-agenda-webMobile-light-en.png" width="300" alt="Lessons and homework on mobile web with sample data" />
</picture>

[Desktop view](../app/assets/images/tour-agenda-webDesktop-light-en.png)

</details>

<details>
<summary><strong>Timetable and calendar</strong></summary>

**Registry → Schedule**

Enter a subject’s weekly periods. Check Calendar for upcoming work and select a day to see its lessons, homework and exams. You can also add a specific event to your device calendar.

Use the arrows or swipe to see another month. At very large text sizes, scroll sideways through a week and use the arrows to change month. The arrows beside a booking date skip straight to another day with exam times. [Keyboard and screen reader controls](EXPERIENCE.md#calendar-and-reminders)

Open **Add to device calendar** and choose the event. The system editor gets only the title and time. Only iOS reports a confirmed save. If Android returns without a result, or the editor is unavailable, choose **Share calendar file (.ics)** next to the event to send it to a calendar app of your choice. Check your calendar first to avoid adding it twice. Web downloads the file directly. Neither path keeps a link to the original event. Check the recipient before sharing.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../app/assets/images/tour-calendar-webMobile-dark-en.png" />
  <img src="../app/assets/images/tour-calendar-webMobile-light-en.png" width="300" alt="Timetable and calendar on mobile web with sample data" />
</picture>

[Desktop view](../app/assets/images/tour-calendar-webDesktop-light-en.png)

</details>

<details>
<summary><strong>Scheduled oral exams</strong></summary>

**Add lesson → Oral exam with booking**

Teachers can use timetable suggestions, set the number of seats and choose priority access. Students book a time and find it under My bookings. Organizers can move a group or swap two bookings. Priority-only assignments are also available for lessons and homework.

The arrows beside the date jump to days with exam times. On a teacher's calendar, open a time with a free seat and choose **Assign a student**. Selecting a name shows the current booking before you confirm a move. Cancel leaves it in place. Long lists show twelve choices at a time. Search covers all names and dates and keeps selections when they are out of view.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../app/assets/images/tour-booking-webMobile-dark-en.png" />
  <img src="../app/assets/images/tour-booking-webMobile-light-en.png" width="300" alt="Scheduled oral exams on mobile web with sample data" />
</picture>

[Desktop view](../app/assets/images/tour-booking-webDesktop-light-en.png)

</details>

<details>
<summary><strong>Grades, attendance and family access</strong></summary>

**Registry → Grades**

Students can see their own grades, explore a target average and review attendance. Teachers manage the register. A family member needs a separate account and the student’s approval for each class.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../app/assets/images/tour-grades-webMobile-dark-en.png" />
  <img src="../app/assets/images/tour-grades-webMobile-light-en.png" width="300" alt="Grades, attendance and family access on mobile web with sample data" />
</picture>

[Desktop view](../app/assets/images/tour-grades-webDesktop-light-en.png)

</details>

<details>
<summary><strong>Study and shared resources</strong></summary>

**Search → Study a topic**

Find a subject or an assignment. Open a shared PDF with selectable text to study it. Create a practice sheet and save it as a PDF. The built-in exercises work without a downloaded language model.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../app/assets/images/tour-study-webMobile-dark-en.png" />
  <img src="../app/assets/images/tour-study-webMobile-light-en.png" width="300" alt="Study and shared resources on mobile web with sample data" />
</picture>

[Desktop view](../app/assets/images/tour-study-webDesktop-light-en.png)

</details>

<details>
<summary><strong>Class posts and replies</strong></summary>

**Profile → Messages → your class → Posts**

Start a [class post](screenshots/class-posts-phone.png) at the bottom. You can attach a photo before you write or choose **Reply** under a post. The [audience label](screenshots/class-composer.png) appears beside **Post**. The whole class can read the reply. For a private reply to a teacher, open [**Notices**](screenshots/class-notices.png) beside **Posts**. Expand a title to read it and respond in place. The back arrow closes the notice first. Tap it again to leave the conversation. Teachers can create and remove notices there. While disconnected, check **Waiting to send** before leaving the account.

<img src="screenshots/class-posts.png" width="820" alt="A class post and a reply that quotes its parent" />

</details>

<details>
<summary><strong>Adding a passage to your study notes</strong></summary>

**Search → Your study journal → Topics to revisit**

Open a result and choose **Open study tools**. Write down what you remember, then expand **Related class notes**. Choose a passage to add it below your own text. Check the combined notes before making a worksheet.

<img src="screenshots/study-notes.png" width="285" alt="A related passage from an art lesson below the study notes editor" />

</details>

<details>
<summary><strong>Reviewing an archived class</strong></summary>

**Profile → Administration → Classes**

App administrators can archive a class from this list. While it’s archived, you can still restore it. **Review permanent removal** shows the related records and files you would lose. Once deletion starts, nobody can restore that entry. Choose **Cancel** to keep it.

<img src="screenshots/archive-confirmation.png" width="285" alt="Administrator reviewing a fictional archived class before removal" />

</details>

### Italian previews

[Bacheca](../app/assets/images/tour-feed-webMobile-light-it.png) · [Messaggi](../app/assets/images/tour-chat-webMobile-light-it.png) · [Agenda](../app/assets/images/tour-agenda-webMobile-light-it.png) · [Calendario](../app/assets/images/tour-calendar-webMobile-light-it.png) · [Interrogazioni](../app/assets/images/tour-booking-webMobile-light-it.png) · [Voti](../app/assets/images/tour-grades-webMobile-light-it.png) · [Esercizi](../app/assets/images/tour-study-webMobile-light-it.png)

**Account and preferences.** Open Profile → Settings to manage your X-Center ID account, synchronization, appearance, language, reminders, introduction and changelog. Under Profile → Family, access and feedback, you can request a teacher account, manage family access or send feedback.

## Original roadmap

Paths in the table are relative to `app/` unless they start with `server/` or `.github/`.

| # | Feature and entry point | Implementation and limits | Queue |
| --- | --- | --- | --- |
| 1 | Registry → Resources | `components/ResourceLibrary.tsx` lists links, files and subject resources. Teachers can edit and recover links. File sharing needs the server setting. | SM-06 |
| 2 | Add lesson → Oral exam with booking | `components/ExamSchedule.tsx`, `components/ExamCalendar.tsx` and `server/db/routes/classes/bookings.js` turn subject periods into seats. Teachers choose opening times, exclusions, capacity, priority and restricted audiences. See [booking rules](EXPERIENCE.md#scheduled-oral-exams-and-restricted-work). | SM-07, SM-21 |
| 3 | Work without a connection | `data/outbox.ts`, `data/sync.ts` and the [sync guide](SYNC.md) cover cached data, queued edits, retry and conflict resolution. Ordinary classwork, messages, files, replies, bookings and register changes can wait for delivery. Only the server can confirm a seat. Admission requires a live connection. | SM-08, SM-82 |
| 4 | Home → Add subject | `data/localClass.ts` and `data/classTrash.ts` persist an unsynced class, schedule, assignments, completion and recoverable removals. | SM-08, SM-23 |
| 5 | Expired session | `utils/apiFetch.ts` and `app/_layout.tsx` act only on a matching invalid session. A connection failure does not sign out a different or newly renewed session. | SM-02 |
| 6 | Registry → Grades | `components/GradeGoal.tsx`, `data/register.ts` and `server/db/routes/classes/grades.js` handle published grades, targets and possible grade pairs. A student's own goal cannot change an awarded mark. | SM-09 |
| 7 | Performance and appearance | `data/recordDemand.tsx` defers lists until needed. `components/AppearanceSettings.tsx` and `components/SavedThemes.tsx` cover appearance presets, accents and supported launcher changes. Android software-rendered frame time remains over budget. | SM-15, SM-17, SM-24 |
| 8 | Profile → Family, access and feedback → Account role | `app/(tabs)/profile/access.tsx` submits a request. Only an administrator can grant the teacher role. | SM-10 |
| 9 | Profile → Feedback and ideas | `app/(tabs)/profile/feedback.tsx` and `server/db/routes/management.js` support user feedback and review. Private [Developer Ideas](IDEAS.md) have a separate store. | SM-15 |
| 10 | Alerts and expanding controls | `components/alert/alertElement.tsx`, `components/OptionList.tsx` and `components/SchoolStack.tsx` handle transitions and reduced motion. Check native motion and assistive technology on supported hardware. | SM-15, SM-22 |
| 11 | Calendar → Add to device calendar | `components/CalendarExport.tsx` opens the system editor or exports an iCalendar event. Scheduled exams use the student's reservation. File sharing rechecks the event and time on return and uses the latest title. No calendar scan is required. | SM-12, SM-50 |
| 12 | Platform licenses and beta distribution | **Blocked on distribution decisions.** See [release procedures](RELEASES.md). TestFlight needs enrollment, provisioning and submission permission. Android beta distribution needs a validated release and signing continuity. No purchase or publication is part of the testing push. | SM-16, SM-17 |
| 13 | Settings → Class reminders | `components/NotificationSettings.tsx`, `server/db/pushWorker.js` and `server/db/pushDelivery.js` send opt-in alerts. Real delivery depends on platform credentials and device permissions. | SM-12 |
| 14 | Passkeys and security keys | X-Center ID handles primary authentication. `app/passkeys/[action].tsx` and `components/LegacySecurity.tsx` preserve old credentials for migration. Virtual authenticators do not establish physical key compatibility. | SM-02 |
| 15 | Account Overview → Signed-in devices | `components/AccountSync.tsx` and `server/db/providerSessions.js` list sessions and revoke other devices. Signing out ends the current session. Legacy accounts have separate controls. | SM-02 |
| 16 | Search | `data/search.ts`, `data/librarySearch.ts` and `data/searchActions.ts` match local records and active class resource descriptions. Suggestions can open a screen or an editable draft. Search text stays on device. | SM-11 |
| 17 | Search → Study a topic | `data/study.ts`, `data/worksheet.ts` and `utils/localModel.*` support related terms, summaries, graded practice, PDF export, study progress and topic review from grades with [related class notes](STUDY.md#revisiting-a-grade). System models or local weights are conditional. See [study tools](STUDY.md). | SM-11 |
| 18 | Upload a file | `components/ResourceLibrary.tsx` and `server/db/routes/resources.js` handle permitted PDFs and images. Access, type and size are checked by the service. PDF summaries need extractable text. | SM-06 |
| 19 | Registry → Filters | `components/RegistryList.tsx` and `components/Agenda.tsx` filter by subject and date, activity and individual reservations where applicable. | SM-11, SM-21 |
| 20 | Independent school server (closed by the owner) | `components/HostControls.tsx`, `data/serverTrust.ts` and `src-tauri/` support signed challenges, operator controls and a desktop shell. Each host needs its own [verified registration](HOSTING.md). | SM-14 |
| 21 | Registry → My planner | `components/PersonalEditor.tsx` and `data/personal.ts` keep personal homework and exams scoped to their owner. Only teachers publish class grades. | SM-09 |
| 22 | Profile → Family access | `app/(tabs)/profile/family.tsx` and `server/db/routes/family.js` require a separate account, an invitation and student approval for each class. Access can be withdrawn. | SM-10 |
| 23 | Profile → Schools | `components/SchoolDirectory.tsx`, `components/SchoolAdmission.tsx`, `components/SchoolBadge.tsx`, `components/SchoolOffice.tsx` and `components/SchoolEvents.tsx` handle unique institutional email enrollment, transfers, in-person membership checks, events, documents, forms and staff roles. | SM-05, SM-13, SM-106 |
| 24 | Registry → Attendance | `app/(tabs)/registry/attendance.tsx` and `server/db/routes/classes/register.js` separate teacher entry from individual and approved family views. | SM-13 |
| 25 | Administration | `components/Administration.tsx` and `server/db/routes/management.js` search limited directory data, review requests and feedback, disable accounts and archive or restore classes and schools. Archiving blocks access and can be reversed. [Permanent removal](EXPERIENCE.md#removing-an-archived-school-or-class) needs a separate review and explicit confirmation. | SM-13, SM-23, SM-81 |
| 26 | Profile → Messages, class conversations and schools | `app/(tabs)/profile/chat.tsx`, `server/db/routes/chat.js` and `server/db/routes/schools.js` use current memberships for the [school timeline](EXPERIENCE.md#school-feed) and separate [class posts](EXPERIENCE.md#class-posts) and chats, plus an explicit X-Center ID friend import for direct messages. | SM-04, SM-80 |
| 27 | Press and hold the app icon | `components/DeviceShortcuts.native.tsx` and `data/shortcuts.ts` handle planner, calendar, study and search shortcuts where supported. Supported phones offer [assistant actions](EXPERIENCE.md#assistant-actions). The PWA uses manifest shortcuts. Saving a new item from a shortcut shows it first in **My planner** or **Your study journal**. | SM-12, SM-51 |

## Additional task notes

The original notes also called for scoped notice replies, picker repairs, a faster timetable editor, deferred reads, class profiles, saved themes, automatic dates with a manual override, a booking calendar and commands through Search. See **SM-19**, **SM-21** and **SM-29**. Profiles are limited to classmates. Commands open a review step before writing. Handoff is prepared for approved Apple team and domain configuration and remains inactive without both. [Assistant actions](EXPERIENCE.md#assistant-actions) open the calendar, personal homework, study and search in native builds. Recognition by a particular assistant still needs a compatible device. Bluetooth mesh remains exploratory. Work on standalone database hosting has been dropped. Existing desktop controls are unchanged.

[First visit and recovery](EXPERIENCE.md) also covers the PWA, onboarding, release history, sidebar, display preferences and restoring deleted work. See the [API guide](API.md) for role checks and [operations](OPERATIONS.md) for the deployed API and callback. Keep named classes, accounts and access codes out of verification reports.

### Personal lists and home-screen shortcuts

Opening a personal entry from the journal, calendar, Home or planner keeps the original screen underneath the editor. Save, Cancel and system Back return to that screen with its current filter or day. A write in progress briefly prevents dismissal. The same form in a worksheet review and in other sheets uses one Cancel action in the header. Direct links to `/registry/planner` continue to work. A link to an unavailable entry does not create a replacement.

In **Registry → My planner**, tap an entry to open it. **Filters** contains completed work, other classes and refresh. Active filters remain visible when collapsed. The first page contains up to 12 items. Search includes notes and subject names on later pages. The journal also searches later titles and notes and keeps study totals independent of the search.

The native and web launcher actions include `from=shortcut`. Only a successful creation takes that route back to its collection. Cancel, edits, deletion and ordinary in-app creation keep the existing return path. The destination is fixed by the draft category. Its `saved` parameter is a local entry identifier. It only reorders the current account’s visible entries, never fetches a record or grants access. A shortcut saved as complete opens the planner with completed work included.

The study journal lives under Search. After a successful shortcut save, `PlanDetails` clears the creation parameters on its own Registry route before changing tabs. Returning to Registry then opens the list without a second copy of the saved form. The planner and journal reset their scroll position for a new shortcut result. Ordinary edits use the existing sheet and preserve the list behind it.
