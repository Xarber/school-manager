// SPDX-License-Identifier: AGPL-3.0-only
// This hostless suite opens the installed archive. It never builds the app.
import XCTest

#if targetEnvironment(simulator)
final class StandaloneUITests: XCTestCase {
    @MainActor
    func testReopenGuestHome() {
        continueAfterFailure = false
        let app = XCUIApplication(bundleIdentifier: "com.xarber.schoolmanager")
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()

        func page(_ number: Int, image: String, action: String) {
            let progress = app.staticTexts["Step \(number) of 3"].firstMatch
            XCTAssertTrue(progress.waitForExistence(timeout: 45))
            let preview = app.images[image].firstMatch
            XCTAssertTrue(preview.waitForExistence(timeout: 15))
            XCTAssertGreaterThan(preview.frame.height, 40)
            XCTAssertFalse(app.staticTexts["Live sample preview"].exists)
            let button = app.buttons[action].firstMatch
            XCTAssertTrue(button.waitForExistence(timeout: 10) && button.isHittable)
            button.tap()
        }

        page(1, image: "Daily agenda", action: "Continue")
        page(2, image: "Calendar", action: "Back")
        page(1, image: "Daily agenda", action: "Continue")
        page(2, image: "Calendar", action: "Continue")
        page(3, image: "Scheduled exams", action: "Done")
        let home = app.buttons["Add subject"].firstMatch
        XCTAssertTrue(home.waitForExistence(timeout: 35))

        app.terminate()
        app.launch()
        XCTAssertTrue(home.waitForExistence(timeout: 35))
        XCTAssertFalse(app.buttons["Skip"].exists)
        XCTAssertFalse(app.staticTexts["Step 1 of 3"].exists)
    }
}
#endif
