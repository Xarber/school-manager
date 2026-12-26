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

        let items = browser.descendants(matching: .any)
        let addToHome = items.matching(NSPredicate(
            format: "label BEGINSWITH[c] %@ OR identifier == %@",
            "Add to Home Screen", "com.apple.UIKit.activity.AddToHomeScreen"
        )).firstMatch
        let anchor = items.matching(NSPredicate(
            format: "label IN %@", ["Copy", "Add Bookmark", "Add to Reading List", "Print"]
        )).firstMatch
        let popover = browser.popovers.firstMatch
        let sheet = browser.sheets.firstMatch

        // On iPad the activity list is a popover. Swiping the web page
        // behind it dismisses the picker, even though Share was tapped.
        _ = addToHome.waitForExistence(timeout: 6)
        try trace(browser, "share")
        for attempt in 0..<4 where !addToHome.exists || !addToHome.isHittable {
            if anchor.exists && anchor.isHittable {
                anchor.swipeUp()
            } else if popover.exists {
                popover.swipeUp()
            } else if sheet.exists {
                sheet.swipeUp()
            } else if attempt == 0 && share.isHittable {
                share.tap()
                _ = addToHome.waitForExistence(timeout: 4)
            } else {
                break
            }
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
        // Let Safari finish creating the Web Clip before using Home.
        if #available(iOS 18.0, *) {
            XCTAssertTrue(add.waitForNonExistence(timeout: 20), "Safari did not complete installation")
        }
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
        let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let icons = home.icons.matching(NSPredicate(
            format: "label == %@ OR label BEGINSWITH %@ OR label BEGINSWITH %@",
            "School", "School Manager", "School,"
        ))
        let icon = icons.firstMatch
        // Installation may take the user straight to the new icon on
        // page two. Inspect that page before returning to page one.
        if !icon.waitForExistence(timeout: 8) || !icon.isHittable {
            XCUIDevice.shared.press(.home)
            _ = home.icons.firstMatch.waitForExistence(timeout: 12)
        }
        try trace(home, "home")
        for _ in 0..<2 where !icon.exists || !icon.isHittable {
            home.swipeLeft()
            _ = icon.waitForExistence(timeout: 4)
            try trace(home, "next page")
        }
        try expect(icon, "installed icon", app: home)
        XCTAssertTrue(icon.isHittable, "The installed icon was not visible")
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
    private func trace(_ app: XCUIApplication, _ stage: String) throws {
        // Only system controls of a blank simulator. Never include a
        // text field, keyboard, form value, web page or account contact.
        var queue = [try app.snapshot()]
        var labels = [String]()
        while !queue.isEmpty && labels.count < 36 {
            let item = queue.removeFirst()
            if [.button, .icon, .cell, .menuItem].contains(item.elementType) && !item.label.isEmpty {
                labels.append(String(item.label.prefix(30)))
            }
            if ![.keyboard, .webView, .textField, .secureTextField].contains(item.elementType) {
                queue.append(contentsOf: item.children)
            }
        }
        print("Safari preview \(stage) \(labels)")
    }

    @MainActor
    private func expect(_ control: XCUIElement, _ step: String, app: XCUIApplication, seconds: Double = 25) throws {
        if !control.waitForExistence(timeout: seconds) {
            try trace(app, step)
            XCTFail("Missing \(step)")
            throw CocoaError(.fileReadUnknown)
        }
    }
}
#else
#error("Safari installation is restricted to iOS Simulator")
#endif
