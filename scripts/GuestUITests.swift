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
        app.terminate()
        app.launch()

        XCTAssertTrue(lesson.waitForExistence(timeout: 35), "Reopening should preserve the lesson and skip the tour")
        XCTAssertFalse(app.buttons["Skip"].exists)
        lesson.tap()
        tap(app, "Edit")
        let title = app.textFields["Title"].firstMatch
        XCTAssertTrue(title.waitForExistence(timeout: 10))
        XCTAssertEqual(title.value as? String, topic)
    }

    @MainActor
    private func tap(_ app: XCUIApplication, _ label: String) {
        let control = app.buttons[label].firstMatch
        guard control.waitForExistence(timeout: 30) else {
            XCTFail("Missing action: \(label)")
            return
        }

        // Scroll the editor if the keyboard covers its primary action.
        for _ in 0..<3 where !control.isHittable {
            app.swipeUp()
        }
        XCTAssertTrue(control.isEnabled, "Unavailable action: \(label)")
        control.tap()
    }

    @MainActor
    private func enter(_ app: XCUIApplication, _ label: String, text: String) {
        let field = app.textFields[label].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 15), "Missing field: \(label)")
        field.tap()
        field.typeText(text)
        XCTAssertEqual(field.value as? String, text)
    }
}
#else
#error("Guest tests run only in iOS Simulator")
#endif
