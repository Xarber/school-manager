# Building School Manager 1.1

*Development notes, 30 December 2026. This is a look back at the overhaul using the commits and test results. The older public build still looks different.*

## Where do I add Maths?

Several people who tried the old build ran into the same problem. To make a lesson they needed a subject. They tapped Subjects and found an “under development” message. That one button was enough to stop someone from trying homework, lessons and the calendar.

The first fix was to let the offline class [create its own subjects](https://github.com/Xarber/school-manager/commit/c3537dc9a8c7c04ac9f10ae4badfff04e68e7153). The second was [moving that first action to Home](https://github.com/Xarber/school-manager/commit/f70356abe9d4b7ee359a84159488c67d9725f8e7). Once you have a subject, the same space gives you a menu to add work. A separate planner keeps your deadlines out of the teacher’s register.

## Finding a day for an oral exam

A teacher with physics on Mondays and Thursdays already has a list of possible dates. Asking them to type every date again made little sense. The [booking editor](https://github.com/Xarber/school-manager/commit/7d6f2b44df227a57986429469d09da0aa29a647c) reads the subject timetable for the weeks they select. They can leave out a holiday and set the number of seats for each period.

In [sample class 4B](https://schoolmanager--development.expo.app/sample-class), open **Scheduled exams**. One period has your seat, another is full. Move to a free period and check the calendar. Other students’ seats show occupancy without listing their names.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../app/assets/images/tour-booking-webMobile-dark-en.png" />
  <img src="../app/assets/images/tour-booking-webMobile-light-en.png" width="300" alt="The oral exam calendar and seat picker on mobile web with fictional students" />
</picture>

## A badge that worked only halfway

Joining a school needs both a verified school email and a short-lived code from the office. What happens if the connection drops after the school accepts the student but before the membership appears on their profile?

The [enrollment fix](https://github.com/Xarber/school-manager/commit/92a7f1c803c96918b9510012255107e07455bf0b) lets the same student finish the interrupted step. It keeps the original proof and expiration. A second student cannot reuse that badge. The [test notes](TESTING.md) cover interruptions, the one-minute window and a camera feed with a synthetic badge.

## Why the photo test missed a blank screen

The browser knew which photo was selected. It could even report the right dimensions for the file. The enclosing view had collapsed, so the person looking at the album still saw an empty area.

Giving the [web album its full height](https://github.com/Xarber/school-manager/commit/4204cbb17de8055544c07f868351590c1344779b) got the picture back. The next test [looked at pixels](https://github.com/Xarber/school-manager/commit/d6ee19205353d13c9cbfc88b71fc51820f995c91). Trying to change photos and resize the window at once exposed [a second problem](https://github.com/Xarber/school-manager/commit/d0c3ce5ba53d9a31f203d92855f995d0923e3c07). The page position could drift to the next photo.

## Letting visitors try a whole week

An empty planner is useful on your first day of school. It leaves very little to explore during a two-minute visit. The [guest class](https://github.com/Xarber/school-manager/commit/c17ced009a61d822b53256360a61d9ac4a4d9e23) starts with the same fictional week used in the screenshots. You can edit it, try a chat or post a reply to the school feed. Close it and the class starts over. The [Offline Class](../README.md#plan-a-week-without-an-account) is where you can keep your own work.

[Try the demo](https://schoolmanager--development.expo.app/sample-class) · [Browse the other screens](FEATURES.md#visual-guide) · [See the open work](ACTIVE_TASKS.md)
