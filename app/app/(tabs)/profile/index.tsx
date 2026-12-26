import Loading from "@/components/Loading";
import { Image, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import { useManagedProfile } from "@/utils/useManagedProfile";
import { Disclosure, OptionLine } from "@/components/OptionList";
import { Action, Note, Page, Section } from "@/components/SchoolControls";
import ClassDirectory, { useClassDirectory } from "@/components/ClassDirectory";

function ProfileSummary() {
    const theme = useTheme();
    const { data: account } = useAccountData();
    const { data: user } = useUserData();
    const { profile, reauthorize, error } = useManagedProfile();
    const name = profile?.name || [user.userInfo?.name, user.userInfo?.surname].filter(Boolean).join(" ");
    return (
        <Section>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                {profile?.photo ? (
                    <Image accessible={false} source={profile.photo} style={{ width: 58, height: 58, borderRadius: 29 }} />
                ) : <Ionicons accessible={false} name="person-circle-outline" color={theme.link} size={52} />}
                <View style={{ flex: 1, gap: 4 }}>
                    <Note strong>{name || i18n.t(account.active ? "profile.data.title" : "profile.data.local")}</Note>
                    {!!profile?.username && <Note>@{profile.username.replace(/^@/, "")}</Note>}
                </View>
            </View>
            {!!error && <Note alert>{i18n.t("accountSync.profileFailed")}</Note>}
            {!account.active ? (
                <Action label={i18n.t("commonActions.signIn")} icon="log-in-outline" primary
                    onPress={() => router.push("/welcome/account/login")} />
            ) : !account.xcenter ? (
                <>
                    <Action label={i18n.t("welcome.account.migration.entry")} primary icon="swap-horizontal-outline"
                        onPress={() => router.push("/welcome/account/link")} />
                    <OptionLine title={i18n.t("profile.panel.logout.title")} icon="log-out-outline"
                        onPress={() => router.push("/welcome/account/logout")} />
                </>
            ) : null}
            <OptionLine icon="person-outline" title={i18n.t("profile.data.title")}
                onPress={() => router.push("/profile/profiledata")} />
            <OptionLine icon="settings-outline" title={i18n.t("profile.panel.settings.title")}
                detail={reauthorize ? i18n.t("accountSync.manage") : undefined}
                onPress={() => router.push("/profile/settings/all")} />
        </Section>
    );
}

export default function ProfileTab() {
    const user = useUserData();
    const account = useAccountData();
    const directory = useClassDirectory();
    const admin = user.data.userInfo?.role === "admin";
    return (
        <Page title={i18n.t("profile.stack.title")} refresh={directory} wide>
            {account.loading || (user.loading && !directory.refreshing) ? <Loading /> : (
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 16 }}>
                    <View style={{ flexGrow: 1, flexBasis: 360, maxWidth: "100%", gap: 16 }}>
                        <ProfileSummary />
                    </View>
                    <View style={{ flexGrow: 1.4, flexBasis: 400, maxWidth: "100%", gap: 16 }}>
                        <ClassDirectory directory={directory} />
                        {account.data.active && account.data.xcenter && (
                            <Section>
                                <OptionLine icon="chatbubble-ellipses-outline" title={i18n.t("chat.title")}
                                    onPress={() => router.push("/profile/chat")} />
                                <OptionLine icon="business-outline" title={i18n.t("school.title")}
                                    onPress={() => router.push("/profile/schools")} />
                                <Disclosure title={i18n.t("profile.more")} icon="ellipsis-horizontal-circle-outline">
                                    <OptionLine icon="people-outline" title={i18n.t("family.title")}
                                        onPress={() => router.push("/profile/family")} />
                                    <OptionLine icon="key-outline" title={i18n.t(admin ? "management.adminTitle" : "management.access")}
                                        onPress={() => router.push("/profile/access")} />
                                    <OptionLine icon="bulb-outline" title={i18n.t("management.feedback")}
                                        onPress={() => router.push("/profile/feedback")} />
                                </Disclosure>
                            </Section>
                        )}
                    </View>
                </View>
            )}
        </Page>
    );
}
