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
        // The Start Page can expose several web views of its own. Safari
        // sometimes drops the initial URL while dismissing its welcome sheet.
        if !open.waitForExistence(timeout: 5) {
            let startPage = browser.descendants(matching: .any).matching(NSPredicate(
                format: "label IN %@", ["Start Page", "Customize Start Page"]
            )).firstMatch
            if browser.webViews.count == 0 || startPage.exists {
                try trace(browser, "reopen after Safari setup")
                browser.open(page)
            }
        }
        try expect(open, "landing page", app: browser, seconds: 45)

        let items = browser.descendants(matching: .any)
        let addToHome = items.matching(NSPredicate(
            format: "label BEGINSWITH[c] %@ OR identifier == %@",
            "Add to Home Screen", "com.apple.UIKit.activity.AddToHomeScreen"
        )).firstMatch
        let more = items.matching(NSPredicate(format: "label == %@", "View More")).firstMatch
        let anchor = items.matching(NSPredicate(
            format: "label IN %@", ["Copy", "Add Bookmark", "Add to Bookmarks", "Add to Reading List", "Print"]
        )).firstMatch
        let popover = browser.popovers.firstMatch
        let sheet = browser.sheets.firstMatch

        // Safari also exposes unrelated sheets during first launch. Only
        // an actual sharing action confirms that Share opened the menu.
        // Resolve Share again after a missed tap, as the compact toolbar
        // can replace the original button during the transition.
        for attempt in 0..<3 {
            if attempt == 0 || (!addToHome.exists && !anchor.exists && !more.exists) {
                let share = try shareAction(in: browser)
                share.tap()
            }
            if more.waitForExistence(timeout: 12) && more.isHittable { more.tap() }
            if addToHome.waitForExistence(timeout: 6) || anchor.exists { break }
            try trace(browser, "share attempt \(attempt + 1)")
        }
        for _ in 0..<4 where !addToHome.exists || !addToHome.isHittable {
            // The action list can populate while its popover expands.
            if more.exists && more.isHittable {
                more.tap()
            } else if anchor.exists && anchor.isHittable {
                anchor.swipeUp()
            } else if popover.exists {
                popover.swipeUp()
            } else if sheet.exists {
                sheet.swipeUp()
            } else { break }
            _ = addToHome.waitForExistence(timeout: 4)
        }
        try expect(addToHome, "Add to Home Screen", app: browser)
        addToHome.tap()

        let standalone = browser.switches["Open as Web App"].firstMatch
        if standalone.waitForExistence(timeout: 5) && standalone.value as? String == "0" {
            standalone.tap()
        }
        try trace(browser, "confirm")
        try confirmInstallation(in: browser)
        // Safari can keep its last accessibility tree when SpringBoard
        // takes focus. Verify the resulting icon and launch, not a stale
        // off-screen button that may still exist in the suspended app.
        let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        if !home.wait(for: .runningForeground, timeout: 10) && browser.state == .runningForeground {
            try trace(browser, "after confirmation")
            if standalone.exists, let add = activeConfirmation(in: browser) {
                add.tap()
                _ = home.wait(for: .runningForeground, timeout: 8)
            }
        }
        var app = try launchFromHome()
        var entry = installedButton("Open web app", in: app)
        if !entry.waitForExistence(timeout: 30) {
            // A fresh Web.app window can draw the page before it publishes
            // any controls. Reopen the same installation once, without
            // visiting the URL or changing browser storage.
            try trace(app, "first launch")
            app.terminate()
            app = try launchFromHome()
            entry = installedButton("Open web app", in: app)
        }
        try expect(entry, "installed landing page", app: app, seconds: 45)
        // Safari and the Home Screen window prepare separate copies. Do
        // not terminate the app merely because its first page has drawn.
        let offline = app.descendants(matching: .any).matching(NSPredicate(
            format: "label CONTAINS %@", "Ready offline without an account"
        )).firstMatch
        try expect(offline, "saved offline files", app: app, seconds: 90)
        print("Safari preview confirmed the installed window's offline files")
        entry.tap()
        let skip = installedButton("Skip", in: app)
        try expect(skip, "installed welcome tour", app: app)
        skip.tap()
        try expect(installedButton("Add subject", in: app), "guest agenda", app: app)
        // Give the newly installed window its normal background transition.
        // The controller will stop the server before either cold launch.
        try backgroundWebApp(app)
        app.terminate()
        XCTAssertTrue(app.wait(for: .notRunning, timeout: 15))
    }

    // The test controller closes the preview server before this test.
    @MainActor
    func testReopenWithoutServer() throws {
        continueAfterFailure = false
        for stage in ["after backgrounding", "after force quit"] {
            var app = try launchFromHome()
            var agenda = installedButton("Add subject", in: app)
            // Web.app can display the agenda while XCTest sees only the
            // enclosing web views. Reattach to the same installed window
            // once. The server stays down and both assertions still apply.
            if !agenda.waitForExistence(timeout: 25), app.state == .runningForeground,
               app.webViews.count > 0, app.buttons.count == 0 {
                print("Safari preview found no controls \(stage). Refocusing the installed window.")
                try backgroundWebApp(app)
                app = try launchFromHome()
                agenda = installedButton("Add subject", in: app)
            }
            try expect(agenda, "saved offline entry " + stage, app: app, seconds: 45)
            XCTAssertFalse(installedButton("Skip", in: app).exists)
            print("Safari preview reopened the offline agenda " + stage)
            // Kill Web.app directly this time. The next launch has to work
            // without a background transition or another online request.
            if stage == "after backgrounding" {
                app.terminate()
                XCTAssertTrue(app.wait(for: .notRunning, timeout: 15))
            }
        }
    }

    @MainActor
    private func installedButton(_ title: String, in app: XCUIApplication) -> XCUIElement {
        // The standalone process has no Safari toolbar. Its buttons can
        // appear directly in the window, outside an exposed web view.
        let predicate = NSPredicate(format: "label BEGINSWITH %@", title)
        return app.buttons.matching(predicate).firstMatch
    }

    @MainActor
    private func backgroundWebApp(_ app: XCUIApplication) throws {
        let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        XCUIDevice.shared.press(.home)
        // The installed window may be suspended before XCTest reports the
        // first transition. Observe both states while SpringBoard settles.
        let deadline = ProcessInfo.processInfo.systemUptime + 30
        while ProcessInfo.processInfo.systemUptime < deadline {
            if app.state == .runningBackgroundSuspended || app.wait(for: .runningBackground, timeout: 1) {
                if home.wait(for: .runningForeground, timeout: 5) { return }
            }
            if app.state == .notRunning { break }
        }
        print("Safari preview Home transition app=\(app.state.rawValue) home=\(home.state.rawValue)")
        XCTFail("Could not confirm the background transition to Home")
        throw CocoaError(.fileReadUnknown)
    }

    @MainActor
    private func launchFromHome() throws -> XCUIApplication {
        let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        // The test runner also installs an icon named SchoolPreviewTests.
        // Match only the manifest titles, even when both share one page.
        let titles = ["School", "School Manager"]
        let icons = home.icons.matching(NSPredicate(
            format: "label IN %@ OR identifier IN %@", titles, titles
        ))
        let icon = icons.firstMatch
        // After the first launch iPad also shows a recent app in the Dock.
        // Require exactly one installation on the visible Home Screen grid.
        func gridIcons() -> [XCUIElement] {
            let dock = home.frame.maxY - home.frame.height * 0.1
            return icons.allElementsBoundByIndex.filter { $0.isHittable && $0.frame.midY < dock }
        }
        // Installation may take the user straight to the new icon on
        // page two. Inspect that page before returning to page one.
        if !icon.waitForExistence(timeout: 8) || gridIcons().isEmpty {
            XCUIDevice.shared.press(.home)
            _ = home.icons.firstMatch.waitForExistence(timeout: 12)
        }
        try trace(home, "home")
        for _ in 0..<2 where gridIcons().isEmpty {
            home.swipeLeft()
            _ = icon.waitForExistence(timeout: 4)
            try trace(home, "next page")
        }
        try expect(icon, "installed icon", app: home)
        let installed = gridIcons()
        XCTAssertEqual(installed.count, 1, "Expected one School Manager icon outside the Dock")
        try XCTUnwrap(installed.first).tap()
        let web = XCUIApplication(bundleIdentifier: "com.apple.webapp")
        XCTAssertTrue(web.wait(for: .runningForeground, timeout: 30), "Expected a web app outside Safari")
        return web
    }

    @MainActor
    private func shareAction(in browser: XCUIApplication) throws -> XCUIElement {
        // The iPad toolbar exposes a button. Compact Safari uses a menu
        // item under More and has a separate Page Menu for site settings.
        let actions = browser.descendants(matching: .any).matching(NSPredicate(
            format: "label IN %@ OR identifier == %@", ["Share", "Share…", "Share..."], "Share"
        ))
        func visible() -> XCUIElement? {
            actions.allElementsBoundByIndex.first(where: { $0.isHittable })
        }
        if let share = visible() { return share }

        // The first compact toolbar can be dimmed by Safari's tip about
        // bookmarks and the Share menu. A tap in the empty left margin of
        // the isolated landing page dismisses it without opening the app.
        try trace(browser, "toolbar")
        let page = browser.webViews.firstMatch
        if page.exists {
            page.coordinate(withNormalizedOffset: CGVector(dx: 0.025, dy: 0.28)).tap()
        }
        for label in ["More", "More Options", "Page Menu"] {
            let menu = browser.buttons.matching(NSPredicate(format: "label == %@ OR identifier == %@", label, label)).firstMatch
            guard menu.waitForExistence(timeout: 3) else { continue }
            // A tap during toolbar expansion can leave the menu closed.
            for _ in 0..<2 where menu.exists {
                if menu.isHittable {
                    menu.tap()
                } else if browser.frame.contains(menu.frame) && !menu.frame.isEmpty {
                    menu.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
                } else { break }
                _ = actions.firstMatch.waitForExistence(timeout: 6)
                if let share = visible() { return share }
                try trace(browser, label)
            }
        }
        try trace(browser, "missing share")
        XCTFail("Missing Safari share action")
        throw CocoaError(.fileReadUnknown)
    }

    // Safari can keep the disabled button behind the iPad sheet in its
    // accessibility tree. Resolve the visible control in the current window
    // on every attempt. Never guess which of two enabled actions to invoke.
    @MainActor
    private func activeConfirmation(in browser: XCUIApplication) -> XCUIElement? {
        let actions = browser.buttons.matching(NSPredicate(format: "label == %@", "Add"))
            .allElementsBoundByIndex.filter { $0.exists && $0.isEnabled && $0.isHittable }
        return actions.count == 1 ? actions.first : nil
    }

    @MainActor
    private func confirmInstallation(in browser: XCUIApplication) throws {
        let deadline = Date().addingTimeInterval(30)
        repeat {
            if let action = activeConfirmation(in: browser) {
                action.tap()
                return
            }
            RunLoop.current.run(until: Date().addingTimeInterval(0.25))
        } while Date() < deadline
        try trace(browser, "missing confirmation")
        XCTFail("Expected one enabled, hittable Add button")
        throw CocoaError(.fileReadUnknown)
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
        print("Safari preview \(stage) windows=\(app.windows.count) webViews=\(app.webViews.count) buttons=\(app.buttons.count) \(labels)")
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
