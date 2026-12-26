// SPDX-License-Identifier: AGPL-3.0-only
// Only the hosted simulator preview contains this control.
import XCTest

#if targetEnvironment(simulator)
final class IconUITests: XCTestCase {
    @MainActor
    func testConfirmAppearance() throws {
        continueAfterFailure = false
        let app = XCUIApplication(bundleIdentifier: "com.xarber.schoolmanager")
        XCTAssertNotEqual(app.state, .notRunning, "The preview stopped after saving its images")
        app.activate()
        let check = app.buttons["Check launcher icon"].firstMatch
        XCTAssertTrue(check.waitForExistence(timeout: 20), "The capture preview is not ready")
        check.tap()

        // Depending on the runtime, the acknowledgement belongs to the
        // application or SpringBoard. Leave any unrelated prompt alone.
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let icon = NSPredicate(format: "label CONTAINS[c] %@", "icon")
        let deadline = Date().addingTimeInterval(20)
        repeat {
            for source in [app, system] {
                let alert = source.alerts.firstMatch
                guard alert.waitForExistence(timeout: 1) else { continue }
                let message = alert.staticTexts.matching(icon).firstMatch
                guard alert.label.localizedCaseInsensitiveContains("icon") || message.exists else { continue }
                let ok = alert.buttons["OK"].firstMatch
                XCTAssertTrue(ok.waitForExistence(timeout: 3), "Expected an icon acknowledgement")
                ok.tap()
                print("Icon preview acknowledged the system notice")
                return
            }
        } while Date() < deadline

        // Absence of an alert says nothing about the result. The host
        // still needs the file written from UIApplication.alternateIconName.
        print("Icon preview saw no icon notice. Checking UIKit readback.")
    }
}
#endif
