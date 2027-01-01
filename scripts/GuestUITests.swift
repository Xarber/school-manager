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
        tap(app, label)
        let warning = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", message)).firstMatch
        XCTAssertTrue(warning.waitForExistence(timeout: 10), "Missing confirmation for " + label)
        let button = app.buttons[label].firstMatch
        reveal(button, in: app, name: label)
        // A partially visible button can be hittable when the centre is
        // behind the phone's floating tabs. Bring the whole row into view.
        let home = app.buttons["Home"].firstMatch
        if home.exists && home.isHittable && home.frame.minY > app.frame.midY && button.frame.maxY > home.frame.minY {
            app.swipeUp()
            XCTAssertTrue(button.isEnabled && button.isHittable, "Confirmation out of reach: " + label)
        }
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
    private func reveal(_ control: XCUIElement, in app: XCUIApplication, name: String) {
        guard control.waitForExistence(timeout: 30) else {
            // This process runs only with a fresh guest profile. Record
            // visible buttons to distinguish a changed label from a lost screen.
            let labels = app.buttons.allElementsBoundByAccessibilityElement.prefix(18).map { $0.label }
            XCTFail("Missing action: \(name). Visible buttons \(labels)")
            return
        }

        // Let the disclosure finish opening before deciding to scroll.
        // Scrolling immediately can move a newly visible action away.
        for _ in 0..<3 {
            if control.wait(for: \.isHittable, toEqual: true, timeout: 2) { break }
            app.swipeUp()
        }
        XCTAssertTrue(control.isEnabled && control.isHittable, "Unavailable action: \(name)")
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
        XCTAssertTrue(button.waitForExistence(timeout: 15), "\(form) is missing \(action)")
        XCTAssertTrue(button.wait(for: \.isEnabled, toEqual: true, timeout: 10), "\(form) disabled \(action)")
        // tap() can scroll an offscreen control into view. The following
        // screen must still show the saved record after this single press.
        print("Guest form \(form), tapping \(action) at \(button.frame)")
        button.tap()
    }
}
#else
#error("Guest tests run only in iOS Simulator")
#endif
