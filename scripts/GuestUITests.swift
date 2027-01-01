// SPDX-License-Identifier: AGPL-3.0-only
// Only the temporary simulator test target compiles this file.
import XCTest

#if targetEnvironment(simulator)
final class GuestUITests: XCTestCase {
    @MainActor
    func testReopenLocalLesson() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()

        let addSubject = "Add subject"
        let addWork = "Add a lesson, homework or exam"
        let topic = "Triangles"

        tap(app, "Continue")
        tap(app, "Skip")
        checkSampleClass(app)
        checkCalendar(app)
        create(app, after: addSubject, field: "Subject Name", text: "Geometry")
        tap(app, addWork)
        create(app, after: "Add lesson", field: "Title", text: topic)

        let lesson = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", topic)).firstMatch
        XCTAssertTrue(lesson.waitForExistence(timeout: 20), "The saved lesson should appear in the agenda")
        // Check the return from a background scene before the cold launch.
        XCUIDevice.shared.press(.home)
        guard reachedBackground(app) else { return }
        app.activate()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "Did not return from Home (state \(app.state.rawValue))")
        XCTAssertTrue(lesson.waitForExistence(timeout: 15) && lesson.isHittable)
        app.terminate()
        app.launch()

        XCTAssertTrue(lesson.waitForExistence(timeout: 35), "Reopening should preserve the lesson and skip the tour")
        XCTAssertFalse(app.buttons["Skip"].exists)
        lesson.tap()
        tap(app, "Edit")
        let title = app.textFields["Title"].firstMatch
        XCTAssertTrue(title.waitForExistence(timeout: 10))
        XCTAssertEqual(title.value as? String, topic)

        // Exercise removal on a real guest record. Require both the
        // confirmation and a second cold start before trying to recover it.
        confirm(app, "Delete lesson", message: "Delete “Triangles” on this device")
        // OptionLine exposes one button on iOS, not a separate text label.
        let listing = app.buttons["Lessons and exams"].firstMatch
        XCTAssertTrue(listing.waitForExistence(timeout: 20), "Expected the lesson list action after removal")
        XCTAssertFalse(app.buttons["Delete lesson"].firstMatch.exists)
        tap(app, "Home")
        tap(app, addWork)
        create(app, after: "Add homework", field: "Title", text: "Angles")
        let homework = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Angles")).firstMatch
        XCTAssertTrue(homework.waitForExistence(timeout: 20))
        app.terminate()
        app.launch()
        XCTAssertTrue(homework.waitForExistence(timeout: 35))
        XCTAssertFalse(lesson.exists)

        tap(app, "Profile")
        let group = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Offline Class")).firstMatch
        reveal(group, in: app, name: "Offline Class")
        group.tap()
        tap(app, "Deleted items")
        XCTAssertTrue(app.staticTexts[topic].firstMatch.waitForExistence(timeout: 15))
        confirm(app, "Restore", message: "Restore “Triangles” with its original access settings")
        // Check the final snapshot even if the simulator's waiter expired
        // while the list was reloading. Never repeat the confirmation.
        let empty = app.staticTexts["Nothing to restore."].firstMatch
        _ = empty.waitForExistence(timeout: 20)
        let restored = empty.exists && !app.buttons["Restore"].firstMatch.exists
        let details = restored ? "" : recoveryState(app)
        tap(app, "Home")
        XCTAssertTrue(homework.waitForExistence(timeout: 20))
        let onAgenda = lesson.waitForExistence(timeout: 20)
        XCTAssertTrue(restored && onAgenda, "Restored on Home: \(onAgenda). Deleted items empty: \(restored). \(details)")
        reveal(lesson, in: app, name: topic)
        lesson.tap()
        tap(app, "Edit")
        XCTAssertTrue(title.waitForExistence(timeout: 10))
        XCTAssertEqual(title.value as? String, topic)

        // Type once, then allow the accessibility tree to catch up with
        // the native edit. Never retype or fill in missing characters.
        let end = title.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5))
        end.tap()
        let expected = topic + " geometry"
        title.typeText(" geometry")
        // A waiter can time out while the simulator is refreshing its
        // accessibility snapshot. Check the actual title before saving.
        let editedField = app.textFields.matching(NSPredicate(format: "value == %@", expected)).firstMatch
        if title.value as? String != expected {
            _ = editedField.waitForExistence(timeout: 10)
        }
        XCTAssertEqual(title.value as? String, expected, "The complete title must be visible before saving")
        submit(app, "Save", editing: title, expected: expected, form: "Edit lesson")
        XCTAssertTrue(app.buttons["Edit"].firstMatch.waitForExistence(timeout: 20))
        app.terminate()
        app.launch()

        let edited = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", expected)).firstMatch
        XCTAssertTrue(edited.waitForExistence(timeout: 35), "Reopening should preserve the full edit")
        edited.tap()
        tap(app, "Edit")
        XCTAssertTrue(title.waitForExistence(timeout: 10))
        XCTAssertEqual(title.value as? String, expected)
    }

    // The sample uses the same seat picker as a real class. Moving the
    // booking must work on a phone even when the time needs scrolling.
    @MainActor
    private func checkSampleClass(_ app: XCUIApplication) {
        let open = app.buttons["Try a sample class"].firstMatch
        reveal(open, in: app, name: "Try a sample class", aboveTabs: true)
        open.tap()

        let controls = app.descendants(matching: .any)
        let assignment = controls.matching(NSPredicate(format: "label BEGINSWITH %@", "Exercises 8 to 12")).firstMatch
        reveal(assignment, in: app, name: "Sample homework")
        assignment.tap()
        XCTAssertTrue(app.staticTexts["Homework done · 1 of 2"].firstMatch.waitForExistence(timeout: 10))
        tap(app, "Scheduled exams")

        let day = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Seats available")).firstMatch
        reveal(day, in: app, name: "Open exam day")
        XCTAssertTrue(day.label.contains("15"))
        day.tap()
        let time = controls.matching(NSPredicate(format: "label CONTAINS %@ AND label CONTAINS %@",
            "15", "Seats taken")).firstMatch
        reveal(time, in: app, name: "Available exam time")
        time.tap()
        let book = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Confirm ")).firstMatch
        reveal(book, in: app, name: "Confirm the new date")
        book.tap()
        let moved = controls.matching(NSPredicate(format: "label BEGINSWITH %@ AND label CONTAINS %@",
            "Your booking", "15")).firstMatch
        XCTAssertTrue(moved.waitForExistence(timeout: 15))

        tap(app, "Close sample")
        reveal(open, in: app, name: "Reopen the sample", aboveTabs: true)
        open.tap()
        XCTAssertTrue(app.staticTexts["Homework done · 0 of 2"].firstMatch.waitForExistence(timeout: 15))
        checkSamplePosts(app)
        tap(app, "Close sample")
    }

    @MainActor
    private func checkSamplePosts(_ app: XCUIApplication) {
        let editor = app.descendants(matching: .any)["school-post-draft"].firstMatch
        tap(app, "Class chat")
        tap(app, "Posts")
        // A scroll to the editor would conceal a field below the last post.
        XCTAssertTrue(editor.waitForExistence(timeout: 15))
        XCTAssertTrue(editor.isHittable && editor.frame.minY > app.frame.midY)
        editor.tap()
        editor.typeText("3721")
        tap(app, "Notices")
        let notice = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Measuring frequency")).firstMatch
        reveal(notice, in: app, name: "Physics notice")
        notice.tap()
        let content = "Tomorrow’s physics lesson is in Lab 2. Bring your notebook and a pencil."
        XCTAssertTrue(app.staticTexts[content].firstMatch.waitForExistence(timeout: 15))
        tap(app, "Posts")
        XCTAssertTrue(editor.waitForExistence(timeout: 15))
        XCTAssertEqual(editor.value as? String, "3721")
        tap(app, "Back to class")
        tap(app, "School feed")
        XCTAssertTrue(editor.waitForExistence(timeout: 15))
        XCTAssertTrue(editor.isHittable && editor.frame.minY > app.frame.midY)
        XCTAssertFalse(app.buttons["Post"].firstMatch.exists)
    }

    // The test starts with an empty guest. Pick the fifteenth because it
    // cannot occur among the extra days from a neighboring month.
    @MainActor
    private func checkCalendar(_ app: XCUIApplication) {
        let open = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND label ENDSWITH %@",
            "Today, ", "Open in Calendar")).firstMatch
        reveal(open, in: app, name: "Today's agenda", aboveTabs: true)
        open.tap()
        let today = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Today, ")).firstMatch
        XCTAssertTrue(app.buttons["Next month"].firstMatch.waitForExistence(timeout: 20))
        XCTAssertTrue(today.wait(for: \.isSelected, toEqual: true, timeout: 10))
        let middle = app.buttons.matching(NSPredicate(format: "label MATCHES %@", ".*\\b15\\b.*\\b[0-9]{4}$")).firstMatch
        reveal(middle, in: app, name: "Middle of this month")
        let original = middle.label
        let first = app.buttons[original].firstMatch
        tap(app, "Next month")
        XCTAssertTrue(first.waitForNonExistence(timeout: 10))
        reveal(middle, in: app, name: "Middle of next month")
        let next = app.buttons[middle.label].firstMatch
        next.tap()
        XCTAssertTrue(next.wait(for: \.isSelected, toEqual: true, timeout: 10))
        tap(app, "Previous month")
        XCTAssertTrue(first.waitForExistence(timeout: 10))
        tap(app, "Home")
        // The Calendar tab stays mounted. Opening the same shortcut again
        // should discard the other month's selection, even on a warm tab.
        reveal(open, in: app, name: "Today's agenda", aboveTabs: true)
        open.tap()
        XCTAssertTrue(app.buttons["Next month"].firstMatch.waitForExistence(timeout: 10))
        XCTAssertTrue(today.wait(for: \.isSelected, toEqual: true, timeout: 10))
        tap(app, "Home")
    }

    // A simulator can go straight to suspended between two samples.
    // Check both states throughout the transition, before calling
    // activate(), which could otherwise relaunch a terminated app.
    @MainActor
    private func reachedBackground(_ app: XCUIApplication) -> Bool {
        let deadline = ProcessInfo.processInfo.systemUptime + 30
        while true {
            let state = app.state
            switch state {
            case .runningBackground, .runningBackgroundSuspended:
                return true
            case .notRunning:
                XCTFail("School Manager exited after pressing Home")
                return false
            default:
                if ProcessInfo.processInfo.systemUptime >= deadline {
                    XCTFail("Background state not observed after pressing Home (state \(state.rawValue))")
                    return false
                }
                if app.wait(for: .runningBackground, timeout: 1) { return true }
            }
        }
    }

    @MainActor
    private func recoveryState(_ app: XCUIApplication) -> String {
        // This temporary target contains only the isolated guest's own work.
        let state = app.state
        guard state == .runningForeground else { return "App state \(state.rawValue)" }
        let labels = app.staticTexts.allElementsBoundByAccessibilityElement.suffix(6).map { $0.label }
        return "Before leaving Deleted items: \(labels)"
    }

    @MainActor
    private func confirm(_ app: XCUIApplication, _ label: String, message: String) {
        // The confirmation replaces the original action with a new row.
        // Find it again after the warning appears, even on a large iPad.
        let initial = app.buttons[label].firstMatch
        reveal(initial, in: app, name: label, aboveTabs: true)
        initial.tap()
        let warning = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", message)).firstMatch
        XCTAssertTrue(warning.waitForExistence(timeout: 10), "Missing confirmation for " + label)
        let button = app.buttons[label].firstMatch
        reveal(button, in: app, name: "Confirm " + label, aboveTabs: true)
        button.tap()
        _ = warning.waitForNonExistence(timeout: 10)
        XCTAssertFalse(warning.exists, "The confirmation stayed open after tapping " + label)
    }

    @MainActor
    private func tap(_ app: XCUIApplication, _ label: String) {
        let control = app.buttons[label].firstMatch
        reveal(control, in: app, name: label)
        control.tap()
    }

    @MainActor
    private func reveal(_ control: XCUIElement, in app: XCUIApplication, name: String, aboveTabs: Bool = false) {
        guard control.waitForExistence(timeout: 30) else {
            // This process runs only with a fresh guest profile. Record
            // visible buttons to distinguish a changed label from a lost screen.
            let labels = app.buttons.allElementsBoundByAccessibilityElement.prefix(18).map { $0.label }
            XCTFail("Missing action: \(name). Visible buttons \(labels)")
            return
        }

        XCTAssertTrue(control.wait(for: \.isEnabled, toEqual: true, timeout: 10), "Disabled action: " + name)

        // Computing isHittable can fail the test before an offscreen row
        // can scroll. Let tap() reveal it, except for floating bottom tabs
        // that cover part of an otherwise visible confirmation.
        if aboveTabs {
            let home = app.buttons["Home"].firstMatch
            let screen = app.frame
            let tabs = home.exists ? home.frame : .zero
            if tabs.minY > screen.midY && tabs.intersects(screen) {
                for _ in 0..<3 {
                    let row = control.frame
                    if row.isEmpty || row.maxY <= tabs.minY { break }
                    app.swipeUp()
                }
            }
        }
        print("Guest action \(name) at \(control.frame)")
    }

    @MainActor
    private func create(_ app: XCUIApplication, after action: String, field label: String, text: String) {
        tap(app, action)
        let field = app.textFields[label].firstMatch
        guard field.waitForExistence(timeout: 30),
              field.wait(for: \.isHittable, toEqual: true, timeout: 5) else {
            // Both editors have a Title field. The failure screenshot can
            // show SpringBoard after teardown, so check the live scene here.
            let state = app.state
            guard state == .runningForeground else {
                XCTFail("\(action) lost the foreground before \(label) (state \(state.rawValue))")
                return
            }
            let fields = app.textFields.allElementsBoundByAccessibilityElement.prefix(5).map { $0.label }
            let buttons = app.buttons.allElementsBoundByAccessibilityElement.prefix(10).map { $0.label }
            XCTFail("\(action) could not reach \(label). Fields \(fields), buttons \(buttons)")
            return
        }
        field.tap()
        // A single rapid event sequence during the initial keyboard
        // transition lost characters on both simulators. Check each edit
        // before continuing, without retries or replacing missing text.
        var typed = ""
        for letter in text {
            typed.append(letter)
            field.typeText(String(letter))
            XCTAssertEqual(field.value as? String, typed)
        }
        submit(app, "Create", editing: field, expected: text, form: action)
    }

    @MainActor
    private func submit(_ app: XCUIApplication, _ action: String, editing field: XCUIElement,
                        expected: String, form: String) {
        // Return ends editing in these single-line fields. Don't ask XCTest
        // for a hit point while the keyboard still covers the end of the form.
        field.typeText("\n")
        XCTAssertTrue(app.keyboards.firstMatch.waitForNonExistence(timeout: 10), "\(form) kept the keyboard open")
        XCTAssertEqual(field.value as? String, expected, "\(form) changed the title on blur")

        let button = app.buttons[action].firstMatch
        reveal(button, in: app, name: form + " → " + action)
        button.tap()
    }
}
#else
#error("Guest tests run only in iOS Simulator")
#endif
