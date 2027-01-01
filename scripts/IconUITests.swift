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
        if app.state != .runningForeground { app.activate() }
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 15), "The preview did not regain focus")
        XCTAssertTrue(app.staticTexts["Draft probe"].waitForExistence(timeout: 20), "Missing keyboard check")
        let draft = app.descendants(matching: .any)["chat-draft"].firstMatch
        XCTAssertTrue(draft.waitForExistence(timeout: 20), "Missing message composer")
        XCTAssertEqual(draft.label, "Messaggio")
        XCTAssertTrue(draft.isHittable, "The message field is covered")
        let keyboard = app.keyboards.firstMatch
        let open = app.staticTexts["Keyboard open"]
        draft.tap()
        // On iPad the field was visible but the keyboard stayed closed.
        // Select it again only while both the app and UIKit still report
        // no keyboard. Never repeat typing or sending.
        if !keyboard.waitForExistence(timeout: 12) && !open.exists {
            XCTAssertEqual(app.state, .runningForeground)
            XCTAssertTrue(app.staticTexts["Draft probe"].exists && draft.isHittable)
            XCTAssertEqual(draft.label, "Messaggio")
            print("Icon preview requested message focus a second time before typing")
            draft.coordinate(withNormalizedOffset: CGVector(dx: 0.25, dy: 0.5)).tap()
        }
        XCTAssertTrue(keyboard.waitForExistence(timeout: 20), "No software keyboard after focusing Message")
        XCTAssertTrue(open.waitForExistence(timeout: 20),
                      "The keyboard appeared but the app did not report it")
        draft.typeText("2048")
        checkDraft("2048", in: draft, confirmedBy: app.staticTexts["Draft ready"])
        XCTAssertEqual(draft.label, "Messaggio")
        let send = app.buttons["Invia"].firstMatch
        XCTAssertTrue(keyboard.exists && send.isHittable)
        XCTAssertLessThanOrEqual(send.frame.maxY, keyboard.frame.minY, "The keyboard overlaps Send")
        send.tap()

        XCTAssertTrue(app.staticTexts["Feed probe"].waitForExistence(timeout: 20))
        let editor = app.descendants(matching: .any)["school-post-draft"].firstMatch
        let post = app.buttons["Pubblica"].firstMatch
        XCTAssertTrue(editor.isHittable && editor.frame.minY > app.frame.midY)
        XCTAssertFalse(post.exists, "The empty school editor has a Post button")
        let reply = app.buttons["Rispondi · @music.club"].firstMatch
        XCTAssertTrue(reply.waitForExistence(timeout: 10))
        reply.tap()
        XCTAssertTrue(app.staticTexts["Reply open"].waitForExistence(timeout: 20))
        XCTAssertEqual(editor.label, "Che succede?")
        XCTAssertEqual(editor.value as? String, "@music.club ")
        editor.typeText("3402")
        checkDraft("@music.club 3402", in: editor, confirmedBy: app.staticTexts["Reply ready"])
        XCTAssertEqual(editor.label, "Che succede?")
        XCTAssertTrue(keyboard.exists && post.isHittable)
        XCTAssertLessThanOrEqual(post.frame.maxY, keyboard.frame.minY, "The keyboard overlaps Post")
        print("Icon preview school Post bottom and keyboard top", post.frame.maxY, keyboard.frame.minY)
        post.tap()

        XCTAssertTrue(app.staticTexts["Class probe"].waitForExistence(timeout: 20))
        XCTAssertTrue(editor.isHittable && editor.frame.minY > app.frame.midY)
        XCTAssertFalse(post.exists, "The empty class editor has a Post button")
        editor.tap()
        if !keyboard.waitForExistence(timeout: 8) && editor.isHittable { editor.tap() }
        XCTAssertTrue(keyboard.waitForExistence(timeout: 15))
        editor.typeText("3721")
        checkDraft("3721", in: editor, confirmedBy: app.staticTexts["Class ready"])
        XCTAssertEqual(editor.label, "Scrivi alla classe")
        XCTAssertTrue(post.isHittable && keyboard.exists)
        XCTAssertLessThanOrEqual(post.frame.maxY, keyboard.frame.minY, "The keyboard overlaps the class Post button")
        print("Icon preview class Post bottom and keyboard top", post.frame.maxY, keyboard.frame.minY)
        app.buttons["Avvisi"].firstMatch.tap()
        let notice = app.buttons["Laboratorio"].firstMatch
        XCTAssertTrue(notice.waitForExistence(timeout: 10))
        notice.tap()
        XCTAssertTrue(app.staticTexts["Notice open"].waitForExistence(timeout: 15))
        XCTAssertTrue(app.staticTexts["Domani ci troviamo in laboratorio 2. Portate gli appunti di lunedì."].firstMatch.exists)
        app.buttons["Post"].firstMatch.tap()
        checkDraft("3721", in: editor, confirmedBy: app.staticTexts["Class ready"])
        post.tap()

        XCTAssertTrue(app.staticTexts["Answer probe"].waitForExistence(timeout: 15))
        let answer = app.descendants(matching: .any)["notice-answer"].firstMatch
        let board = app.descendants(matching: .any)["notice-board"].firstMatch
        XCTAssertTrue(answer.waitForExistence(timeout: 10) && answer.isHittable)
        answer.tap()
        if !keyboard.waitForExistence(timeout: 8) && answer.isHittable { answer.tap() }
        XCTAssertTrue(app.staticTexts["Answer open"].waitForExistence(timeout: 15))
        answer.typeText("2406")
        checkDraft("2406", in: answer, confirmedBy: app.staticTexts["Answer ready"])
        XCTAssertTrue(keyboard.exists && answer.isHittable && board.exists)
        XCTAssertEqual(board.frame.height, 70, accuracy: 1)
        XCTAssertGreaterThanOrEqual(answer.frame.height, 50)
        XCTAssertGreaterThanOrEqual(answer.frame.minY, board.frame.minY - 1)
        XCTAssertLessThanOrEqual(answer.frame.maxY, board.frame.maxY + 1)
        XCTAssertLessThanOrEqual(board.frame.maxY, keyboard.frame.minY)
        print("Icon preview private draft inside the short board, height", answer.frame.height)
        app.buttons["Post"].firstMatch.tap()

        XCTAssertTrue(app.staticTexts["Schools ready"].waitForExistence(timeout: 20))
        let email = app.descendants(matching: .any)["school-address"].firstMatch
        XCTAssertTrue(email.waitForExistence(timeout: 10) && email.isHittable)
        XCTAssertEqual(email.label, "Email istituzionale")
        XCTAssertFalse(app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Not enrolled' OR label BEGINSWITH 'Suspended school'")).firstMatch.exists)
        email.tap()
        if !keyboard.waitForExistence(timeout: 8) && email.isHittable { email.tap() }
        XCTAssertTrue(keyboard.waitForExistence(timeout: 15))
        let address = "alex@campus.example"
        email.typeText(address)
        let entered = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", address), object: email)
        XCTAssertEqual(XCTWaiter.wait(for: [entered], timeout: 8), .completed, "The email field reordered the address")
        XCTAssertTrue(app.buttons["Invia codice di verifica"].isEnabled)
        email.typeText("\n")
        XCTAssertTrue(app.staticTexts["Schools checked"].waitForExistence(timeout: 20),
                      "The complete address did not reach the warning after Return")
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "@campus.example")).firstMatch.exists)
        let school = app.buttons["Evergreen Academy, Verona · school.example"].firstMatch
        XCTAssertTrue(school.waitForExistence(timeout: 10))
        if !school.isHittable { app.swipeUp() }
        XCTAssertTrue(school.isHittable)
        school.tap()
        print("School email accepted Return. The verified membership opened from the dark warning screen.")

        let code = app.descendants(matching: .any)["school-badge-code"].firstMatch
        XCTAssertTrue(code.waitForExistence(timeout: 15))
        XCTAssertEqual(code.label, "Codice sotto il QR")
        code.tap()
        if !keyboard.waitForExistence(timeout: 8) && code.isHittable { code.tap() }
        XCTAssertTrue(keyboard.waitForExistence(timeout: 15))
        code.typeText("scuo la01 clas se02 prov a003\n")

        let check = app.buttons["Check launcher icon"].firstMatch
        XCTAssertTrue(check.waitForExistence(timeout: 20), "The grouped school badge code did not submit")
        print("Manual school badge entry submitted on Return with groups preserved.")
        print("The keyboard stayed open for sending a message and posting a school reply")
        check.tap()

        // The confirmation may arrive after the preview has lost focus.
        // Check both owners and never tap the launcher control twice.
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let deadline = Date().addingTimeInterval(60)
        repeat {
            for source in [app, system] {
                guard let ok = iconAcknowledgement(in: source) else { continue }
                ok.tap()
                print("Icon preview acknowledged the system notice")
                return
            }
            RunLoop.current.run(until: Date().addingTimeInterval(0.5))
        } while Date() < deadline

        // Absence of an alert says nothing about the result. The host
        // still needs the file written from UIApplication.alternateIconName.
        print("Icon preview saw no icon notice. Checking UIKit readback.")
    }

    // On a slow simulator the edit can finish before XCTest sees the
    // updated label. Wait for the app, then check the native value too.
    // Replaying the edit would hide a dropped or duplicated character.
    @MainActor
    private func checkDraft(_ expected: String, in field: XCUIElement, confirmedBy label: XCUIElement,
                            file: StaticString = #filePath, line: UInt = #line) {
        let confirmed = label.waitForExistence(timeout: 30)
        let value = field.value as? String
        guard confirmed && value == expected else {
            XCTFail("\(field.identifier) had \(value?.count ?? 0) of \(expected.count) characters. " +
                    "Text matched \(value == expected). App confirmed \(confirmed).", file: file, line: line)
            return
        }
    }

    @MainActor
    private func iconAcknowledgement(in source: XCUIApplication) -> XCUIElement? {
        let icon = NSPredicate(format: "label CONTAINS[c] %@", "icon")
        for notice in [source.alerts.firstMatch, source.sheets.firstMatch] where notice.exists {
            guard notice.label.localizedCaseInsensitiveContains("icon") ||
                  notice.staticTexts.matching(icon).firstMatch.exists else { continue }
            let ok = notice.buttons["OK"].firstMatch
            if ok.exists && ok.isHittable { return ok }
        }

        // Some simulator views expose the text and button without an
        // alert container. Require the exact app and icon-change message
        // in that same view before considering its only acknowledgement.
        let changed = NSPredicate(format: "label CONTAINS[c] %@ AND label CONTAINS[c] %@",
                                  "changed the icon", "School Manager")
        guard source.staticTexts.matching(changed).firstMatch.exists else { return nil }
        let buttons = source.buttons.matching(NSPredicate(format: "label == %@", "OK"))
        guard buttons.count == 1 else { return nil }
        let ok = buttons.firstMatch
        return ok.isHittable ? ok : nil
    }
}
#endif
