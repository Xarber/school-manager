import Loading from "@/components/Loading";
import { Platform, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import i18n from "@/constants/i18n";
import { useAccountData } from "@/data/AccountDataContext";
import { useAlert } from "@/components/alert/AlertContext";
import { OptionLine } from "@/components/OptionList";
import { Note, Page, Section } from "@/components/SchoolControls";
import LegacySecurity from "@/components/LegacySecurity";
import { isDesktop } from "@/utils/desktop";
import ScreenshotStudio from "@/components/ScreenshotStudio";
import DeveloperIdeas from "@/components/DeveloperIdeas";
import DeveloperGate from "@/components/DeveloperGate";
import DeveloperOptions, { DeveloperEntry } from "@/components/DeveloperOptions";
import ServerSwitcher from "@/components/ServerSwitcher";
import DeveloperReleaseNotes from "@/components/DeveloperReleaseNotes";
import { ChangelogScreen } from "@/components/ReleaseNotes";
import XCenterAccount from "@/components/XCenterAccount";
import { useSignOut } from "@/utils/useSignOut";
import AppearanceSettings, { LanguageSettings } from "@/components/AppearanceSettings";
import { HandoffOption } from "@/components/AppleHandoff";
import LockSettings from "@/components/LockSettings";
import UpdateSettings from "@/components/UpdateControls";
import NotificationSettings from "@/components/NotificationSettings";
import { clearCachedRecords } from "@/data/outbox";
import { DataManager } from "@/data/datamanager";

export default function SettingsPage() {
    const params = useLocalSearchParams();
    const action = params.page as string;
    const accountData = useAccountData();

    if (action?.startsWith("changelog-")) return <ChangelogScreen version={action.slice("changelog-".length)} />;

    if (action?.startsWith("technical-")) {
        return <DeveloperGate><DeveloperReleaseNotes version={action.slice("technical-".length)} /></DeveloperGate>;
    }
    switch (action) {
        case "screenshots": return <DeveloperGate><ScreenshotStudio /></DeveloperGate>;
        case "ideas": return <DeveloperGate><DeveloperIdeas /></DeveloperGate>;
        case "developer": return <DeveloperGate><DeveloperOptions /></DeveloperGate>;
        case "servers": return <DeveloperGate><ServerSwitcher /></DeveloperGate>;
        case "technical": return <DeveloperGate><DeveloperReleaseNotes /></DeveloperGate>;
        case "changelog": return <ChangelogScreen />;
        case "appearance": return <AppearanceSettings />;
        case "language": return <LanguageSettings />;
        case "security":
            return accountData.data.active && !accountData.data.xcenter ? <LegacySecurity /> : <AllSettingsTab />;
        case "updates": return <UpdateSettings />;
        case "notifications":
            return <NotificationSettings />;
        case "applock":
            return <LockSettings />;
        default: return <AllSettingsTab />;
    }
}

const general = (key: string) => i18n.t("profile.settings.general." + key + ".title");

function AllSettingsTab() {
    const { data: account, loading } = useAccountData();
    const { signOut, warning } = useSignOut();
    const alert = useAlert();
    const legacy = account.active && !account.xcenter;

    function clearCache() {
        alert.show({
            title: i18n.t("accountSync.clear"),
            message: i18n.t("accountSync.clearDetail"),
            actions: [
                { title: i18n.t("commonActions.cancel"), onPress: alert.hide },
                { title: i18n.t("commonActions.confirm"), onPress: async () => {
                    alert.hide();
                    try {
                        await clearCachedRecords(account, DataManager.appkey);
                        alert.show({ title: i18n.t("accountSync.cleared"), message: "" });
                    } catch {
                        alert.show({ title: i18n.t("commonActions.error"), message: "" });
                    }
                } },
            ],
        });
    }

    return (
        <Page title={i18n.t("profile.settings.stack.title")} wide>
            {loading ? <Loading /> : (
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 16 }}>
                    <View style={{ flexGrow: 1.2, flexBasis: 390, maxWidth: "100%", gap: 12 }}>
                        {warning && <Note alert>{warning}</Note>}
                        {!legacy && <XCenterAccount onSignOut={signOut} />}
                        <Section>
                            <OptionLine icon="person-circle-outline" title={general("profile")}
                                onPress={() => router.push("/profile/profiledata")} />
                            {!account.xcenter && <OptionLine title={i18n.t("welcome.account.migration.entry")}
                                icon="swap-horizontal-outline" onPress={() =>
                                    router.push(legacy ? "/welcome/account/link" : "/welcome/account/migrate")} />}
                            {legacy && <OptionLine icon="shield-checkmark-outline" title={general("security")}
                                onPress={() => router.push("/profile/settings/security")} />}
                            {Platform.OS !== "web" && <OptionLine icon="lock-closed-outline" title={general("applock")}
                                onPress={() => router.push("/profile/settings/applock")} />}
                            <HandoffOption />
                            {account.active && <OptionLine icon="trash-outline" title={i18n.t("accountSync.clear")}
                                onPress={clearCache} />}
                        </Section>
                    </View>
                    <View style={{ flexGrow: 1, flexBasis: 340, maxWidth: "100%", gap: 16 }}>
                        <Section title={i18n.t("profile.settings.general.title")}>
                            <OptionLine icon="color-palette-outline" title={general("appearance")}
                                onPress={() => router.push("/profile/settings/appearance")} />
                            <OptionLine icon="language-outline" title={general("language")}
                                onPress={() => router.push("/profile/settings/language")} />
                            <OptionLine icon="notifications-outline" title={general("notifications")}
                                onPress={() => router.push("/profile/settings/notifications")} />
                        </Section>
                        <Section title={i18n.t("introduction.settings")}>
                            <OptionLine icon="play-circle-outline" title={i18n.t("introduction.replay")}
                                onPress={() => router.push({ pathname: "/", params: { tour: "1" } })} />
                            <OptionLine icon="school-outline" title={i18n.t("sampleClass.try")}
                                onPress={() => router.push("/sample-class")} />
                            <OptionLine icon="arrow-up-circle-outline" title={i18n.t("updates.title")}
                                onPress={() => router.push("/profile/settings/updates")} />
                            {Platform.OS === "web" && !isDesktop && (
                                <OptionLine icon="globe-outline" title={i18n.t("introduction.landing.return")}
                                    onPress={() => router.push({ pathname: "/", params: { landing: "1" } })} />
                            )}
                        </Section>
                        <DeveloperEntry />
                    </View>
                </View>
            )}
        </Page>
    );
}
