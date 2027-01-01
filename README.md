# 🎓 School Manager
![Expo](https://img.shields.io/badge/Expo-58.1.5-blue)
![React Native](https://img.shields.io/badge/React%20Native-0.88.2-green)
![License](https://img.shields.io/badge/license-AGPL%203.0-purple)

**[Try class 4B](https://schoolmanager.expo.app/sample-class)** · [Open School Manager](https://schoolmanager.expo.app/) · [Read the devlog](docs/DEVLOG.md)

School Manager started as a student project. It puts the timetable, homework and exams in one calendar. If your teacher opens bookings for an oral exam, you can pick a time when the class already has that subject.

You can try **School Manager 1.1.0** on a phone or computer without an account. In 4B, tick off *Exercises 8 to 12*, open **Scheduled exams** and move the physics exam to another open day. Check **Calendar** to see where it landed. Messages, posts and bookings in 4B are practice only. Closing or refreshing the sample discards your changes.

Want to keep your own timetable? [Start an offline class](#plan-a-week-without-an-account). To work with classmates, [join a shared class](#join-a-class-or-bring-your-old-account).

## Published downloads

The [web app](https://schoolmanager.expo.app/) works on a phone or computer. Check the version on each download. The [testing site](https://schoolmanager--development.expo.app/) can have changes that haven't shipped yet.

<a href="https://altdirect.app/?url=https%3A%2F%2Fgithub.com%2FXarber%2Fschool-manager%2Freleases%2Fdownload%2F0.0%2Fapps.json">
  <img src="app/public/images/altdirect.png" alt="Add School Manager to AltStore" width="168" />
</a>
<a href="obtainium://add/https%3A%2F%2Fgithub.com%2FXarber%2Fschool-manager">
  <img src="app/public/images/obtainium.png" alt="Add School Manager to Obtainium" width="192" />
</a>

[Public downloads](https://github.com/Xarber/school-manager/releases) · [AltSource](https://github.com/Xarber/school-manager/releases/download/0.0/apps.json) · [Obtainium instructions](https://wiki.obtainium.imranr.dev/deep_links/)

On Android you can install the web app from your browser. If a browser blocks the Obtainium link, add the [repository URL](https://github.com/Xarber/school-manager) in Obtainium. The unsigned IPA needs a compatible signing method.

**Using Android 1.0.5?** That APK used a debug key. Android requires a fresh install for the new signature. Copy any work you keep only on your phone before uninstalling. You can use the web app while you still have the old APK.

## Try School Manager

[![Class 4B on desktop with Monday’s physics lesson and two homework assignments](docs/screenshots/classroom-desktop.png)](https://schoolmanager.expo.app/sample-class)

*The sample class in a desktop browser. [See it on a phone in Italian](docs/screenshots/classroom-phone.png) or [see how a booking works offline](docs/DEVLOG.md#two-students-one-seat).*

[Explore the feature guide](docs/FEATURES.md#visual-guide) for messages, grades, study tools and class posts. The [browser examples](docs/DEVLOG.md#browser-examples) show what changes when you join a class.

[Development queue](docs/ACTIVE_TASKS.md) · [Project guide](docs/INDEX.md)

### Plan a week without an account

1. Open the [web app](https://schoolmanager.expo.app/). On the first visit, choose **Open web app**. You can skip the introduction. On mobile, use the tabs along the bottom. On a large screen, use the sidebar.
2. On **Home**, choose **Add subject**. Try Mathematics or Music. You can also add subjects from **Registry**.
3. Expand **Add a lesson, homework or exam**. Select **Add lesson** or **Add homework**, choose the subject, and set a date. Mark a lesson as an exam for a fixed test date.
4. Tap **Today** or **Tomorrow** on Home to open that date in **Calendar**. Pick a deadline and mark the homework complete. **Registry → My planner** keeps your own homework and exams separate from the teacher’s work.
5. Find the **Offline Class** under **Profile** to edit subjects and the weekly timetable. For light or dark mode and background colors, open **Profile → Settings → Appearance** or use **Appearance** in the desktop sidebar.
6. To remove a lesson or homework, open it and choose **Edit**. Confirm the delete action below the form. Recover it in **Profile → Offline Class → Deleted items**.

Offline work stays in this browser profile or on this device. Clearing site data or uninstalling the app can remove it. Entering a shared class keeps the original offline class separate.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="app/assets/images/tour-agenda-webDesktop-dark-en.png" />
  <img src="app/assets/images/tour-agenda-webDesktop-light-en.png" alt="Web agenda showing today's lessons, two homework deadlines and tomorrow's exam" width="800" />
</picture>

*Captured in the desktop browser with sample data. [See the booking screen on mobile web](app/assets/images/tour-booking-webMobile-light-en.png).*

### Join a class or bring your old account

Open **Profile → Sign in**. Choose **Continue with X-Center ID** if you’re new or have already linked your account. On a new device, use the same X-Center ID to see your existing classes.

If you still sign in through the previous version, choose **Migrate an existing School Manager account** once. Verify the old account, then link your X-Center ID to keep your class memberships. If you’re still signed in to the old account, use its migration action. Keep the verification code private.

| I want to… | Where to go |
| --- | --- |
| Join an existing class | **Profile → Manage or join classes**. Use the invitation from the teacher. |
| Teach or create a class | Request **Account role** under **Profile → Family, access and feedback**. After approval, create a class and invite the other teachers and students. |
| Plan a whole week | In the timetable, open **Plan the week**. Set up standard periods and teaching days, then select a subject and fill its empty periods. |
| Find a shared resource | Enter part of its title or subject in **Search**. Select the result and choose **Open original**. |
| Start an assignment in Search | Try **Add homework for Art tomorrow**. Check the suggested time, edit the draft and confirm. If Art has no period that day, the editor suggests 09:00. |
| Schedule an oral exam | Add periods for the subject on the class timetable. Select **Add lesson → Oral exam with booking**. Review the suggested dates, omit holidays and set seats and opening times if needed. |
| Rearrange bookings | Open **Manage bookings → Manage seats** to fill available seats, swap two students, move a group or copy a list. Students can find **My bookings** in the lesson filters. |
| Reserve individual work | In the class details, teachers can manage **Priority students**. Choose **Priority students only** when assigning homework, a lesson or an exam. An early booking window can instead give priority students a head start in an exam open to the class. |
| Delete or restore something | In **Registry → Subjects**, choose the trash icon next to a subject. For a class, open its page. For assignments, open the editor. Confirm the named delete action. Teachers can restore from **Deleted items** or **Deleted classes**. Students can leave a class without removing it for everyone. |
| Join a school | In **Profile → Schools**, enter your school email and then the six digits from your inbox. Only verified schools appear here. If no school matches, the app reports just the domain to School Manager administrators. That address belongs to your X-Center ID. Moving it to another account requires administrator approval and a fresh email code. |
| Show or check a school badge | Open your school and choose **My badge → Show my badge**. Another signed-in user can open **Profile → Schools → Check a badge** and scan it once within a minute. If the camera is unavailable, choose **Enter code instead** and type the groups below the QR. |
| Create a school | As an app administrator, open **Profile → Schools → Manage schools → Create school**. Enter the school’s name and the part of its email addresses after `@`. Add the city if useful. |
| Read or post a school update | Open **Profile → Schools → School feed** or choose your school in **Messages**. Write at the [bottom of the feed](docs/screenshots/school-posts-phone.png). **Reply** starts a post with an editable @mention. All school members can read it. |
| Chat with a friend or class | Open **Profile → Messages**. Import your X-Center ID friends for direct messages or choose one of your classes. |
| Post for the whole class | Select [**Posts**](docs/screenshots/class-posts-phone.png) in the class conversation. Classmates can reply and teachers can moderate. For a private answer, open [**Notices**](docs/screenshots/class-notices.png) beside it and select the teacher’s notice. |
| Find something I sent offline | Reopen the conversation and expand **Waiting to send**. Check [what the app can save offline](docs/SYNC.md) before clearing any app data. |
| Try posting before joining a school | Open [4B](https://schoolmanager.expo.app/sample-class) and choose **Class chat → Posts**. Reply to Lea, switch to **Notices** and come back to your draft. **School feed** has a separate conversation about the concert. Only you can see your changes. |
| Share progress at home | Use **Family access** with a separate adult account. The student approves each shared class and can withdraw access. |
| Study after a test | In **Search → Your study journal → Topics to revisit**, select a grade and **Open study tools**. Expand **Related class notes** to add a passage to your draft. |

See the [guide to booking, offline use and recovery](docs/EXPERIENCE.md). For practice questions, search for a subject or open a shared PDF with selectable text. [Study tools](docs/STUDY.md) can create printable exercises without an AI model.

## Roadmap

The [original roadmap checklist](docs/FEATURES.md) maps all 27 unfinished entries to screens, code and remaining checks. See the [verification record](docs/TESTING.md) and [remaining work](docs/ACTIVE_TASKS.md) for what has actually run on each platform.

| Area | In School Manager | Checks that need devices or accounts |
| --- | --- | --- |
| Daily work | Local class, shared subjects, assignments, notice replies, filters, timetable, personal planner and completion history | Offline recovery and account changes on devices |
| Exams | Timetable suggestions, seat limits, early and restricted access, draws, swaps, cancellations, exclusions and reminders | Multi-device booking and notifications |
| Accounts | X-Center ID, account overview, session revocation, provider passkeys and security keys, legacy migration | Physical security keys, native sign-in and reconciliation of remaining accounts |
| Teaching | Team teaching, grade targets including grade pairs, attendance, teacher approvals and family access | Role changes in running clients |
| Schools | Email enrollment, in-person badges, events, forms, resources, school and app administration, feedback | Live mail, camera and file transfers |
| Conversations | Class posts, school updates, chat, teacher moderation and friend import | Real friend consent and delivery between devices |
| Search and study | Local search and suggestions, study journal, grade review with related class notes, document summaries, progressive exercises and PDF export | Compatible on-device models, printing and sharing |
| Device integration | Calendar export, opt-in reminders, [assistant actions](docs/EXPERIENCE.md#assistant-actions), app shortcuts, lock, themes and matching icons | Native pickers, launchers, calendar permissions and signed updates |
| Web and desktop | Installable PWA, responsive navigation, onboarding, offline reading, release history, Tauri shell and independent server management | Installation, current screenshots and offline recovery |

Store licenses, TestFlight and publishing to stores need a separate distribution decision. Apple Handoff and push activation are on hold. Bluetooth mesh remains an idea. Existing desktop installations can keep using the [server guide](docs/HOSTING.md).

## Data and privacy

X-Center ID handles sign-in. Private synced preferences, study notes, planner entries and progress belong in your X-Center ID app container. School Manager uses its X-Center service database for shared classes, membership, invitations, chats and the records needed to enforce access. Older installations can retain MongoDB as a migration source. Collecting an email code for school admission or a legacy account is separate from signing in to X-Center ID.

The app keeps local copies for offline use. Restricted assignments require a current connection. Push and email delivery involve the configured providers. Local study models are optional. See [storage and sync](docs/SYNC.md), [permissions and retention](docs/SECURITY.md) and [migration](docs/XCENTER_ID.md) before hosting a school.

## Run locally

Use Node.js 24 and npm. The Expo 58 application and the Express server have separate lockfiles. From the repository root, run these commands to open the offline class.

```sh
cd app
npm ci
npm run web
```

For shared features, use an isolated registration and follow the [API configuration](docs/XCENTER_ID.md) and [hosting instructions](docs/HOSTING.md). In a second terminal, run `cd server`, `npm ci` and `npm start` after configuring that environment. Keep all private credentials on the server. An ordinary local HTTP server cannot complete a registered HTTPS callback.

| Target | Command from `app/` | Requirements |
| --- | --- | --- |
| Web and PWA | `npm run export:web`, then `npm run preview` | Serves the export from `dist/` on loopback |
| Android | `npm run android` | Configured Android SDK, JDK and device or emulator |
| iOS | `npm run ios` | macOS, compatible Xcode and target runtime |
| Desktop | `npm run desktop` | [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) and the Tauri 2 CLI |

Use a development build for native features. The [testing guide](docs/TESTING.md) explains how to run isolated checks without contacting real classrooms. The [release guide](docs/RELEASES.md) covers packaging, signing and delivery.

# 🤝 Contributing
Contributions are welcome.

Before submitting a pull request, test the change locally and describe its scope and results.

Pull requests that significantly change behavior should be discussed in an issue first.

# ✉️ Contacts
You can contact me at this email address, for questions, feedback, or any other matter.

**xarber@xcenter.it**

# 📄 License
This project is licensed under [AGPL-3.0-only](LICENSE).
