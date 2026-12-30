// SPDX-License-Identifier: AGPL-3.0-only
import AppIntents
import Foundation

// The app and its shortcuts share the main target. The launch request
// can arrive before React starts observing Settings on a cold launch.
@available(iOS 16.0, *)
private func requestSchoolAction(_ action: String) {
    let now = Int64(Date().timeIntervalSince1970 * 1000)
    UserDefaults.standard.set("\(now):\(action)", forKey: "SchoolManagerAssistantAction")
}

@available(iOS 16.0, *)
struct SchoolCalendarIntent: AppIntent {
    static var title: LocalizedStringResource { "Open school calendar" }
    static var authenticationPolicy: IntentAuthenticationPolicy { .requiresAuthentication }
    static var openAppWhenRun: Bool { true }
    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    func perform() async throws -> some IntentResult {
        requestSchoolAction("calendar")
        return .result()
    }
}

@available(iOS 16.0, *)
struct SchoolHomeworkIntent: AppIntent {
    static var title: LocalizedStringResource { "New homework draft" }
    static var authenticationPolicy: IntentAuthenticationPolicy { .requiresAuthentication }
    static var openAppWhenRun: Bool { true }
    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    func perform() async throws -> some IntentResult {
        requestSchoolAction("homework")
        return .result()
    }
}

@available(iOS 16.0, *)
struct SchoolStudyIntent: AppIntent {
    static var title: LocalizedStringResource { "Plan a study session" }
    static var authenticationPolicy: IntentAuthenticationPolicy { .requiresAuthentication }
    static var openAppWhenRun: Bool { true }
    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    func perform() async throws -> some IntentResult {
        requestSchoolAction("study")
        return .result()
    }
}

@available(iOS 16.0, *)
struct SchoolSearchIntent: AppIntent {
    static var title: LocalizedStringResource { "Open school search" }
    static var authenticationPolicy: IntentAuthenticationPolicy { .requiresAuthentication }
    static var openAppWhenRun: Bool { true }
    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { .foreground(.immediate) }

    func perform() async throws -> some IntentResult {
        requestSchoolAction("search")
        return .result()
    }
}

@available(iOS 16.0, *)
struct SchoolShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: SchoolCalendarIntent(),
            phrases: ["Show my calendar in \(.applicationName)"],
            shortTitle: "Open school calendar",
            systemImageName: "calendar"
        )
        AppShortcut(
            intent: SchoolHomeworkIntent(),
            phrases: ["Add homework in \(.applicationName)"],
            shortTitle: "New homework draft",
            systemImageName: "square.and.pencil"
        )
        AppShortcut(
            intent: SchoolStudyIntent(),
            phrases: ["Plan a study session in \(.applicationName)"],
            shortTitle: "Plan a study session",
            systemImageName: "timer"
        )
        AppShortcut(
            intent: SchoolSearchIntent(),
            phrases: ["Open search in \(.applicationName)"],
            shortTitle: "Open school search",
            systemImageName: "magnifyingglass"
        )
    }
}
