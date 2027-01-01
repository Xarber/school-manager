import Loading from "@/components/Loading";
import { isDesktop } from "@/utils/desktop";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Action, ConfirmAction, Field, Note, Page, Section } from "@/components/SchoolControls";
import XCenterAccount from "@/components/XCenterAccount";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useAccountData } from "@/data/AccountDataContext";
import { DataManager } from "@/data/datamanager";
import { dbpaths } from "@/data/db";
import { useUserData } from "@/data/UserDataContext";
import { apiFetch } from "@/utils/apiFetch";
import { getSessionMetadataHeaders } from "@/utils/deviceInfo";
import { useSignOut } from "@/utils/useSignOut";
import { loginWithPasskey } from "@/utils/passkeyLogin";

function LoginPage() {
    const router = useRouter();
    const network = useNetworkContext();
    // The health check can time out while the service starts. Every login
    // request still verifies the selected server before sending credentials.
    const server = dbpaths.use;
    const account = useAccountData();
    const [email, setEmail] = useState("");
    const [code, setCode] = useState("");
    const [word, setWord] = useState("");
    const [message, setMessage] = useState("");
    const [loading, setLoading] = useState(false);
    const working = useRef(false);

    const emailAddress = email.trim().toLowerCase();
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailAddress);
    const submit = async (method: "send" | "verify" | "passkey") => {
        if (working.current || !server || server !== dbpaths.use || account.data.xcenter) return;
        working.current = true;
        setLoading(true);
        setMessage("");
        try {
            let session: { email: string; token: string } | null | undefined;
            if (method === "passkey") {
                if (Platform.OS === "web" && !isDesktop) {
                    router.push("/passkeys/login");
                    return;
                }
                session = await loginWithPasskey(server);
                if (!session) return;
            } else {
                const verify = method === "verify";
                const path = verify ? DataManager.db.authenticateOtp : DataManager.db.authenticate;
                const response = await apiFetch(server + path, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Accept-Language": i18n.locale,
                        ...getSessionMetadataHeaders(),
                    },
                    body: JSON.stringify({ email: emailAddress, code: verify ? code : undefined }),
                });
                const result = await response.json();
                if (server !== dbpaths.use) return;
                if (!network.serverReachable) network.refresh();
                setCode("");
                if (!response.ok || !result.success) {
                    setMessage(i18n.t(response.status === 429 ? "welcome.account.migration.limited"
                        : verify ? "welcome.account.error.otpinvalid" : "welcome.account.error.otpsendfail.title"));
                    return;
                }
                if (!verify) {
                    setWord(String(result.code));
                    return;
                }
                session = { token: result.token, email: emailAddress };
            }
            if (server !== dbpaths.use) return;
            if (!session.token || !await account.save({
                ...DataManager.accountData.default, active: true, username: session.email,
                token: session.token, origin: server,
            })) {
                setMessage(i18n.t("accountSync.sessionFailed"));
                return;
            }
            router.replace("/welcome/account/link");
        } catch {
            setMessage(i18n.t(method === "passkey" ? "passkeys.error.description" : "commonActions.unavailable"));
        } finally {
            working.current = false;
            setLoading(false);
        }
    };

    return (
        <Section title={i18n.t("welcome.account.migration.entry")} icon="swap-horizontal-outline">
            <Note>{i18n.t("welcome.account.migration.description")}</Note>
            <Field label={i18n.t("welcome.account.auth.input.email.title")} keyboardType="email-address"
                editable={!loading} autoCapitalize="none" autoComplete="email" autoCorrect={false} maxLength={254}
                value={email} onChangeText={value => {
                    setWord("");
                    setCode("");
                    setEmail(value);
                    setMessage("");
                }} />
            {!!word && (
                <>
                    <Note>{i18n.t("welcome.account.migration.word", { word })}</Note>
                    <Field label={i18n.t("welcome.account.auth.input.otp.title")} autoComplete="one-time-code"
                        keyboardType="number-pad" maxLength={6} editable={!loading}
                        value={code} onChangeText={value => setCode(value.replace(/\D/g, ""))} />
                </>
            )}
            {!!message && <Note alert>{message}</Note>}
            {!server ? (
                <Note alert>{i18n.t("commonActions.unavailable")}</Note>
            ) : (
                <>
                    <Action primary label={i18n.t(word ? "commonActions.next" : "welcome.account.migration.send")}
                        busy={loading} icon={word ? "checkmark-circle-outline" : "mail-outline"}
                        disabled={!valid || (!!word && code.length !== 6)}
                        onPress={() => submit(word ? "verify" : "send")} />
                    {!!word && <Action label={i18n.t("welcome.account.migration.resend")}
                        icon="refresh-outline" disabled={loading} onPress={() => submit("send")} />}
                    {!isDesktop && <Action label={i18n.t("welcome.account.auth.passkey")} icon="key-outline"
                        disabled={loading} onPress={() => submit("passkey")} />}
                </>
            )}
        </Section>
    );
}

type SessionActions = { signOut: () => Promise<void> };

export function LoggedInPage({ signOut }: SessionActions) {
    const router = useRouter();
    const account = useAccountData();
    const user = useUserData();
    if (account.loading) return <Loading />;
    if (!account.data.xcenter) return <XCenterAccount onSignOut={signOut} />;
    const info = user.data.userid === account.data.userid ? user.data.userInfo : null;
    const name = [info?.name, info?.surname].filter(Boolean).join(" ");
    return (
        <Section title={i18n.t("welcome.account.auth.success.title")} icon="checkmark-circle-outline">
            {!!name && <Note strong>{name}</Note>}
            <Action label={i18n.t("commonActions.next")} icon="arrow-forward-outline" primary
                onPress={() => router.dismissTo("/(tabs)/profile")} />
        </Section>
    );
}

function LogoutPage({ signOut }: SessionActions) {
    const router = useRouter();
    const account = useAccountData();
    const [busy, setBusy] = useState(false);
    const logout = async () => {
        setBusy(true);
        try {
            await signOut();
        } finally {
            setBusy(false);
        }
    };
    return (
        <Section title={i18n.t("profile.panel.logout.title")} icon="log-out-outline">
            {account.data.active ? (
                <ConfirmAction label={i18n.t("welcome.account.logout.continue")} danger busy={busy}
                    icon="log-out-outline" prompt={i18n.t("welcome.account.logout.description")} onPress={logout} />
            ) : <Action label={i18n.t("commonActions.close")} onPress={() => router.dismissTo("/(tabs)/profile")} />}
        </Section>
    );
}

export default function AccountScreen() {
    const { action } = useLocalSearchParams<{ action: string }>();
    const account = useAccountData();
    const router = useRouter();
    const { signOut, warning } = useSignOut(() => {
        if (action === "logout") router.dismissTo("/(tabs)/profile");
    });
    const onSignedIn = () => router.replace("/welcome/account/loggedin");
    const link = action === "link" && account.data.active && !account.data.xcenter;
    const verify = (action === "migrate" || action === "link") && !link && !account.data.xcenter;

    return (
        <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
            <Page title={i18n.t(action === "logout" ? "welcome.account.stack.title" : "welcome.account.title")}>
                {warning && <Note alert>{warning}</Note>}
                {account.loading ? <Loading /> : action === "logout" ? <LogoutPage signOut={signOut} />
                    : action === "loggedin" ? <LoggedInPage signOut={signOut} />
                    : verify ? <LoginPage /> : (
                        <>
                            {link && (
                                <Section title={i18n.t("welcome.account.migration.linkTitle")} icon="link-outline">
                                    <Note>{i18n.t("welcome.account.migration.linkDescription")}</Note>
                                </Section>
                            )}
                            <XCenterAccount migrate={link} onSignedIn={onSignedIn} onSignOut={signOut}>
                                <Action icon="swap-horizontal-outline" onPress={() => router.replace("/welcome/account/migrate")}
                                    label={i18n.t(link ? "welcome.account.migration.verifyAgain" : "welcome.account.migration.entry")} />
                            </XCenterAccount>
                        </>
                    )}
            </Page>
        </SafeAreaView>
    );
}
