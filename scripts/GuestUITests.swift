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
        tap(app, addSubject)
        enter(app, "Subject Name", text: "Geometry")
        tap(app, "Create")
        tap(app, addWork)
        tap(app, "Add lesson")
        enter(app, "Title", text: topic)
        tap(app, "Create")

        let lesson = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", topic)).firstMatch
        XCTAssertTrue(lesson.waitForExistence(timeout: 20), "The saved lesson should appear in the agenda")
        // Check the return from a background scene before the cold launch.
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 10) || app.state == .runningBackgroundSuspended)
        app.activate()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 15))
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
        tap(app, "Add homework")
        enter(app, "Title", text: "Angles")
        tap(app, "Create")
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
        XCTAssertTrue(app.staticTexts["Nothing to restore."].firstMatch.waitForExistence(timeout: 15))
        tap(app, "Home")
        XCTAssertTrue(homework.waitForExistence(timeout: 20))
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
        let complete = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", expected), object: title)
        XCTAssertEqual(XCTWaiter.wait(for: [complete], timeout: 10), .completed, "Rapid edit ended at \(String(describing: title.value))")
        tap(app, "Save")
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

    @MainActor
    private func confirm(_ app: XCUIApplication, _ label: String, message: String) {
        tap(app, label)
        let warning = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", message)).firstMatch
        XCTAssertTrue(warning.waitForExistence(timeout: 10), "Missing confirmation for " + label)
        tap(app, label)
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

        // Scroll the editor if the keyboard covers its primary action.
        for _ in 0..<3 where !control.isHittable {
            app.swipeUp()
        }
        XCTAssertTrue(control.isEnabled && control.isHittable, "Unavailable action: \(name)")
    }

    @MainActor
    private func enter(_ app: XCUIApplication, _ label: String, text: String) {
        let field = app.textFields[label].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 15), "Missing field: \(label)")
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
    }
}
#else
#error("Guest tests run only in iOS Simulator")
#endif
