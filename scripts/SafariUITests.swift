// SPDX-License-Identifier: AGPL-3.0-only
// This target is generated only on a disposable hosted runner.
import XCTest

#if targetEnvironment(simulator)
final class SafariUITests: XCTestCase {
    @MainActor
    func testInstallFromSafari() throws {
        continueAfterFailure = false
        let browser = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        let page = try XCTUnwrap(URL(string: "http://127.0.0.1:19087/"))
        browser.open(page)

        let open = browser.webViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Open web app")).firstMatch
        if !open.waitForExistence(timeout: 12) {
            // Some fresh Safari installations present a welcome sheet.
            for label in ["Continue", "Not Now", "Done", "Maybe Later", "Don’t Allow"] where !open.exists {
                let action = browser.buttons[label].firstMatch
                if action.exists && action.isHittable { action.tap() }
            }
        }
        if !open.exists && browser.webViews.count == 0 { browser.open(page) }
        try expect(open, "landing page", app: browser, seconds: 45)

        // On a compact toolbar Share lives in the page menu.
        let share = browser.buttons["Share"].firstMatch
        if !share.exists || !share.isHittable {
            let menu = button(browser, ["More", "Page Menu", "More Options"])
            try expect(menu, "page menu", app: browser)
            menu.tap()
        }
        try expect(share, "Share", app: browser)
        share.tap()

        let addToHome = browser.descendants(matching: .any)
            .matching(NSPredicate(format: "label == %@", "Add to Home Screen")).firstMatch
        _ = addToHome.waitForExistence(timeout: 5)
        for _ in 0..<3 where !addToHome.exists || !addToHome.isHittable {
            // iPad uses a popover anchored to the toolbar. Swiping the
            // middle of the screen there would scroll the page behind it.
            let actions = browser.descendants(matching: .any)
                .matching(NSPredicate(format: "label IN %@", ["Copy", "Add Bookmark", "Add to Reading List"])).firstMatch
            if actions.exists && actions.isHittable { actions.swipeUp() }
            else { browser.swipeUp() }
        }
        try expect(addToHome, "Add to Home Screen", app: browser)
        addToHome.tap()

        let add = browser.buttons["Add"].firstMatch
        try expect(add, "confirm installation", app: browser)
        let standalone = browser.switches["Open as Web App"].firstMatch
        if standalone.exists && standalone.value as? String == "0" {
            standalone.tap()
        }
        add.tap()
        let app = try launchFromHome()
        let entry = app.webViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Open web app")).firstMatch
        try expect(entry, "installed landing page", app: app, seconds: 45)
        entry.tap()
        let skip = app.webViews.buttons["Skip"].firstMatch
        try expect(skip, "installed welcome tour", app: app)
        skip.tap()
        try expect(app.webViews.buttons["Add subject"].firstMatch, "guest agenda", app: app)
        app.terminate()
    }

    // The test controller closes the preview server before this test.
    @MainActor
    func testReopenWithoutServer() throws {
        continueAfterFailure = false
        let app = try launchFromHome()
        try expect(app.webViews.buttons["Add subject"].firstMatch, "saved offline entry", app: app, seconds: 45)
        XCTAssertFalse(app.webViews.buttons["Skip"].firstMatch.exists)
    }

    @MainActor
    private func launchFromHome() throws -> XCUIApplication {
        XCUIDevice.shared.press(.home)
        let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let icons = home.icons.matching(NSPredicate(format: "label IN %@", ["School Manager", "School"]))
        let icon = icons.firstMatch
        if !icon.waitForExistence(timeout: 5) || !icon.isHittable { home.swipeLeft() }
        try expect(icon, "installed icon", app: home)
        icon.tap()
        let web = XCUIApplication(bundleIdentifier: "com.apple.webapp")
        XCTAssertTrue(web.wait(for: .runningForeground, timeout: 30), "Expected a web app outside Safari")
        return web
    }

    @MainActor
    private func button(_ app: XCUIApplication, _ labels: [String]) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label IN %@", labels)).firstMatch
    }

    @MainActor
    private func expect(_ control: XCUIElement, _ step: String, app: XCUIApplication, seconds: Double = 25) throws {
        if !control.waitForExistence(timeout: seconds) {
            // Labels are from a fresh simulator without a signed-in user.
            // Keep the diagnostic limited to actions, never page or form data.
            // Reading separate query results by index races transient
            // Safari controls. Take one immutable accessibility snapshot.
            var queue = [try app.snapshot()]
            var labels = [String]()
            while !queue.isEmpty && labels.count < 15 {
                let item = queue.removeFirst()
                if item.elementType == .button && !item.label.isEmpty {
                    labels.append(String(item.label.prefix(24)))
                }
                if item.elementType != .keyboard { queue.append(contentsOf: item.children) }
            }
            XCTFail("Missing \(step). Visible buttons \(labels)")
            throw CocoaError(.fileReadUnknown)
        }
    }
}
#else
#error("Safari installation is restricted to iOS Simulator")
#endif
