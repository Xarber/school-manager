# Building School Manager 1.1

*Development notes, 30 December 2026 to 1 January 2027. The older public build still looks different.*

## Where do I add Maths?

Several people who tried the old build ran into the same problem. To make a lesson they needed a subject. They tapped Subjects and found an “under development” message. That one button was enough to stop someone from trying homework, lessons and the calendar.

The first fix was to let the offline class [create its own subjects](https://github.com/Xarber/school-manager/commit/c3537dc9a8c7c04ac9f10ae4badfff04e68e7153). The second was [moving that first action to Home](https://github.com/Xarber/school-manager/commit/f70356abe9d4b7ee359a84159488c67d9725f8e7). Once you have a subject, the same space gives you a menu to add work. A separate planner keeps your deadlines out of the teacher’s register.

## How many dates fit on one screen?

March 2026 starts on a Sunday. Put Monday first, as in the school timetable, and the calendar needs six rows. Even with the last few days of February and the first few of April, that’s only 42 dates.

The old calendar was formatting a date for every day with schoolwork. In a [test with nearly ten years of fictional work](TESTING.md#visible-calendar-weeks), it formatted 3,600 dates just to show March. The [new calendar](https://github.com/Xarber/school-manager/commit/ddfe4fc331279f48bdca5444d00279b886f20b1c) looks up the first and last days on screen and formats those six rows once. Pick a different day in March and it can reuse them.

On the [Home screen](https://github.com/Xarber/school-manager/commit/b44cdd514bab4c54ad1e5552c3551d177b321685), tap the heading for today or tomorrow to go straight to that date. On a small phone with large text you can scroll across the week. The two arrows still change the month.

## Finding a day for an oral exam

A teacher with physics on Mondays and Thursdays already has a list of possible dates. Asking them to type every date again made little sense. The [booking editor](https://github.com/Xarber/school-manager/commit/7d6f2b44df227a57986429469d09da0aa29a647c) reads the subject timetable for the weeks they select. They can leave out a holiday and set the number of seats for each period.

In [sample class 4B](https://schoolmanager--development.expo.app/sample-class), open **Scheduled exams**. One period has your seat, another is full. Move to a free period and check the calendar. Other students’ seats show occupancy without listing their names.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../app/assets/images/tour-booking-webMobile-dark-en.png" />
  <img src="../app/assets/images/tour-booking-webMobile-light-en.png" width="300" alt="The oral exam calendar and seat picker on mobile web with fictional students" />
</picture>

## A badge that worked only halfway

The earlier enrollment screen asked for a verified school email and a short-lived code from the office. What happens if the connection drops after the school accepts the student but before the membership appears on their profile?

The [enrollment fix](https://github.com/Xarber/school-manager/commit/92a7f1c803c96918b9510012255107e07455bf0b) lets the same student finish the interrupted step. It keeps the original proof and expiration. A second student cannot reuse that badge. The [test notes](TESTING.md) cover interruptions, the one-minute window and a camera feed with a synthetic badge.

### 1 January 2027 · Two students and a QR code

A student who can read their school email can now join at home. The QR code makes more sense once they’re back at school. One student opens **My badge** and another scans it to check the school and name. The code lasts a minute.

Reusing an address took more care. What if the school assigns last year’s address to a new student? An administrator can now review both names before moving it. In one test the first student lost their connection after confirming the email, before appearing in the roster. The reviewer got a missing record error. The [fix](https://github.com/Xarber/school-manager/commit/186befae8b54caaad448319331b9ed46106551ad) records the old membership as closed even in that gap. A late reply can’t reopen it.

## Why the photo test missed a blank screen

The browser knew which photo was selected. It could even report the right dimensions for the file. The enclosing view had collapsed, so the person looking at the album still saw an empty area.

Giving the [web album its full height](https://github.com/Xarber/school-manager/commit/4204cbb17de8055544c07f868351590c1344779b) got the picture back. The next test [looked at pixels](https://github.com/Xarber/school-manager/commit/d6ee19205353d13c9cbfc88b71fc51820f995c91). Trying to change photos and resize the window at once exposed [a second problem](https://github.com/Xarber/school-manager/commit/d0c3ce5ba53d9a31f203d92855f995d0923e3c07). The page position could drift to the next photo.

## Letting visitors try a whole week

An empty planner is useful on your first day of school. It leaves very little to explore during a two-minute visit. The [guest class](https://github.com/Xarber/school-manager/commit/c17ced009a61d822b53256360a61d9ac4a4d9e23) starts with the same fictional week used in the screenshots. You can edit it, try a chat or post a reply to the school feed. Close it and the class starts over. The [Offline Class](../README.md#plan-a-week-without-an-account) is where you can keep your own work.

[Try the demo](https://schoolmanager--development.expo.app/sample-class) · [Browse the other screens](FEATURES.md#visual-guide) · [See the open work](ACTIVE_TASKS.md)

## A draft that survived larger type

*1 January 2027*

On Android, turning up the system text size used to restart the screen. A lesson you were still writing could disappear. The first fix kept the draft, which seemed promising until the label and text box came back exactly the same height.

The [next test](TESTING.md#live-text-sizing-and-class-recovery-on-30-december-2026) measured both. The label went from 54 to 87 pixels, the field from 126 to 150. When the setting went back to normal, both returned to their original size. The unfinished title stayed put.

## Two students, one seat

*1 January 2027*

A student opens the booking sheet on the bus. There’s one seat left. The connection drops just as they tap it. Another student, still online, takes that seat.

The first version of the offline planner had a simple rule. Save your changes on the phone and send them later. That works for a homework draft. Applied to a booking, it could give two people a reason to show up for the same seat.

The exam screen now keeps a **request** on the phone. On reconnect the server checks the timetable, the booking window, who can attend and how much room is left. If someone got there first, the earlier booking stands. You can dismiss the failed request, see the updated numbers and choose another day.

<img src="screenshots/booking-request.png" width="285" alt="An oral exam request waiting for a connection, with no confirmed seat" />

A message can also be waiting to go out. You can still change your mind. In the [class chat test](../app/scripts/ci/browser-app.test.js), the first message has an attachment. The student cancels it while offline. After reconnecting, only the replacement reaches the teacher.

<img src="screenshots/chat-outbox.png" width="285" alt="A pending class message and its file in the offline delivery list" />

*Both examples use fictional classes in the test browser.*

## Browser examples

The seven browser examples below use fictional records from the isolated [browser lab](TESTING.md#guide-images-from-the-browser-lab). The original set was captured on 1 January 2027 from the [web export](https://github.com/Xarber/school-manager/actions/runs/53088660651) at `f2b1454f4ba52e3a00b551b77373fd35895fb3aa` in Chrome 159 on macOS, at the viewport sizes shown. The phone views show mobile web. The browser lab checked the seven examples again after the sidebar and offline queue changes. All seven files matched the fresh captures from [6b9c29d](https://github.com/Xarber/school-manager/actions/runs/53092095378) byte for byte.

| Screen | Viewport |
| --- | --- |
| [Class 4B on desktop](screenshots/classroom-desktop.png) | 1366 × 830 |
| [Class 4B in Italian](screenshots/classroom-phone.png) | 320 × 568 |
| [A class reply](screenshots/class-posts.png) | 1366 × 830 |
| [An offline attachment](screenshots/chat-outbox.png) | 390 × 844 |
| [Notes for a study session](screenshots/study-notes.png) | 390 × 844 |
| [Review before permanent removal](screenshots/archive-confirmation.png) | 390 × 844 |
| [An unconfirmed seat](screenshots/booking-request.png) | 390 × 844 |

### School examples

A returning student usually wants to open the school they joined yesterday. A new student has one useful piece of information, their school email. The first pass on Android put the form above the school. On a small screen that meant reading the same instructions every morning. [My schools](screenshots/school-list.png) now comes first. The form moves to the top when the list is empty.

If the school is missing, [the warning](screenshots/school-missing.png) shows exactly what an administrator receives. For `first@other.example`, that is just `other.example`. The administrator can check the spelling, add the school or dismiss the report.

[Joining by email](screenshots/school-check.png) and [showing your badge](screenshots/school-badge.png) use the same test account at Evergreen Academy. [Checking a badge](screenshots/school-scan.png) uses another student’s account outside that school. The pictures stop before anyone types a code or turns on the camera.

Captured on 1 January 2027 at 390 × 844 in Chrome 159 on macOS, with the [isolated school test](TESTING.md#guide-images-from-the-browser-lab) and [web export](https://github.com/Xarber/school-manager/actions/runs/53130459001) at `a8d0ef39a73e4173cf66104e207e58fe93968108`. The accounts, address and school are fictional.

### Rechecking the guide after the calendar change

On 1 January 2027 I replayed the twelve examples in Chrome 159 on macOS with the [new calendar and booking screen](https://github.com/Xarber/school-manager/actions/runs/53155199095) at `261ceadbb390ae4404a7b84d49c647a69c7d6054`. All twelve PNGs matched the files above byte for byte. The calendar shown in the [feature guide](FEATURES.md#visual-guide) comes from the separate onboarding gallery.

### Keeping Confirm on the screen

I could choose a new exam time in 4B on Android, but tapping Confirm once took me to the launcher. The button could stop underneath the system bar. I moved the whole scrolling area in from the edges. Then I tried it on the web with the same space reserved. The browser knew where the edges were. The app thought each one was zero.

I checked the fix by moving the list and actually confirming the booking. I also changed the screen width while the sidebar was open. [The browser results](TESTING.md#browser-retest-at-5c44282) include the tablet case, where the button fit without scrolling.

The [desktop class](screenshots/classroom-desktop.png) now comes from the [1 January 2027 export](https://github.com/Xarber/school-manager/actions/runs/53161971079) at `5c44282689d39eb9fefc1128cc6a601dfe1a2d03`, captured twice in Chrome 159 on macOS at 1366 × 830. The other eleven examples matched the earlier files byte for byte in the same run.

### Where did my post go?

Scroll down until you find the post you want to reply to. Tap **Reply**. The first version scrolled all the way up to an editor, so the post you were reading disappeared. That was especially awkward when the keyboard covered half the screen.

Now the [field stays at the bottom](https://github.com/Xarber/school-manager/commit/a39dc5992d9cc02b1dd9b5b098c1be0fef02f6c2). You can keep reading while you write. If you’re replying to a classmate, you can still see the quotation. **Post** appears with the draft and the little group icon tells you who will see it. There’s a separate place for a private answer to a teacher.

[School feed](screenshots/school-posts-phone.png) · [Writing to the school](screenshots/school-composer.png) · [Class feed](screenshots/class-posts-phone.png) · [Writing to the class](screenshots/class-composer.png) · [Private notice](screenshots/class-notices.png)

Keeping the audience label visible exposed a problem in Italian. On a narrow phone with the keyboard open, the label, attachment button, character count and **Pubblica** could use up the entire line. The cursor was there but you couldn’t see what you were typing. [Moving the label and count up one line](https://github.com/Xarber/school-manager/commit/4b61a1463ebeaaec79ed4a8eb250fddbb2127750) made room for the text.

There was a second surprise. You could open a class from Messages, tap **Notices** and find yourself in the register for the class you had open on Home. [The board now belongs to the conversation](https://github.com/Xarber/school-manager/commit/8e06a36be29693fff6741087cc5cf7b5e239900b). Open a notice, switch to **Posts** and come back. Your unfinished answers stay with their own notice and class.

You can try this in [4B](https://schoolmanager--development.expo.app/sample-class). Open **Class chat → Posts**, start a reply to Lea and read the notice about the physics lab. The reply is still there when you get back. I tried it without a connection. After I closed the sample and opened it again, my practice posts were gone.

The five phone views above, [the wider class view](screenshots/class-posts.png) and [the offline chat](screenshots/chat-outbox.png) are from the [1 January 2027 web export](https://github.com/Xarber/school-manager/actions/runs/53192300743) at `83dc85e3d4c076c940176b9027e10be911318eb0`. The accounts and schools are fictional. [Browser test notes](TESTING.md#writing-a-private-answer-in-landscape) explain how to check for a keyboard covering a private reply.
