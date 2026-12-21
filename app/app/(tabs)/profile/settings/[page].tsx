import { apiFetch } from "@/utils/apiFetch";
import DeveloperReleaseNotes from "@/components/DeveloperReleaseNotes";
import { ChangelogScreen } from "@/components/ReleaseNotes";
import XCenterAccount from "@/components/XCenterAccount";
import { useAlert } from "@/components/alert/AlertContext";
import DashboardItem from "@/components/dashboardItem";
import { themeList } from "@/constants/colors";
import i18n, { translations } from "@/constants/i18n";
import { useLanguage } from "@/constants/LanguageContext";
import { useNetworkContext } from "@/constants/NetworkContext";
import createStyling, { defaultScreenSizes } from "@/constants/styling";
import { useTheme } from "@/constants/useThemes";
import { useAccountData } from "@/data/AccountDataContext";
import type { PasskeyData, SessionData } from "@/data/datamanager";
import { turnOffNotifications, turnOnNotifications } from "@/data/notifications";
import { useUserData } from "@/data/UserDataContext";
import { addPasskey } from "@/utils/passkeyLogin";
import { Feather, Ionicons, Octicons } from "@expo/vector-icons";
import { clearCachedRecords } from "@/data/outbox";
import { DataManager } from "@/data/datamanager";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, ScrollView, Switch, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { RadioButton } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function SettingsPage() {
    const params = useLocalSearchParams();
    const action = params.page as string;
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const accountData = useAccountData();

    if (action?.startsWith("changelog-")) return <ChangelogScreen version={action.slice("changelog-".length)} />;

    switch (action) {
        case "changelog": return <ChangelogScreen />;
        case "appearance": 
            return <View style={[commonStyle.dashboardSection, {flex: 1}]}><AppearanceTab /></View>;
        case "language":
            return <View style={[commonStyle.dashboardSection, {flex: 1}]}><LanguageTab /></View>;
        case "security":
            return accountData.data.active && !accountData.data.xcenter ? <View style={[commonStyle.dashboardSection, {flex: 1}]}><SecurityTab /></View> : <AllSettingsTab />;
        case "notifications":
            return <View style={[commonStyle.dashboardSection, {flex: 1}]}><NotificationsTab /></View>;
        case "applock":
            return <View style={[commonStyle.dashboardSection, {flex: 1}]}><AppLockTab /></View>;
        default: 
            return <AllSettingsTab />
    }
}

function LanguageTab() {
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const optimizationStyle = createStyling.createOptimizationStyles(theme);
    const { width } = useWindowDimensions();
    const wrapperScreenSize = (defaultScreenSizes.phone.width * 2 + 40);
    
    const language = useLanguage();
    const userData = useUserData();

    const languages = Object.keys(translations).map(locale=>({locale, name: i18n.t(`languages.${locale}`)}));

    const safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;

    return (
        <>
            <Stack.Screen options={{headerTitle: i18n.t("profile.settings.language.stack.title")}} />
            <View style={[commonStyle.dashboardSection, optimizationStyle.container, { flex: 1 }]}>
                {(width > wrapperScreenSize) && <View style={[optimizationStyle.item, {justifyContent: "center", gap: 5, alignItems: "center", height: "100%"}]}>
                    <Ionicons name="chatbox-outline" size={50} color={theme.text} />
                    <Text style={commonStyle.headerText}>{i18n.t("profile.settings.language.header.title")}</Text>
                    <Text style={commonStyle.text}>{i18n.t("profile.settings.language.header.description")}</Text>
                </View>}
                <View style={optimizationStyle.item}>
                    <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomInset }}>
                        <View style={commonStyle.dashboardSection}>
                            <Text style={commonStyle.headerText}>{i18n.t("profile.settings.language.header.text")}</Text>
                            <RadioButton.Group onValueChange={(v)=>{userData.save({...userData.data, settings: {...userData.data.settings, language: v}})}} value={userData.data.settings?.language ?? "system"}>
                                <RadioButton.Item label={i18n.t("profile.settings.language.system.text")} value="system" labelStyle={commonStyle.text} />
                                {languages.map((l, i)=>
                                    <RadioButton.Item key={i} label={l.name} value={l.locale} labelStyle={commonStyle.text} />
                                )}
                            </RadioButton.Group>
                        </View>
                    </ScrollView>
                </View>
            </View>
        </>
    )
}

type DeviceSession = SessionData & { current: boolean };

function SecurityTab() {
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const modalStyle = createStyling.createModalStyles(theme);
    const optimizationStyle = createStyling.createOptimizationStyles(theme);
    const { width } = useWindowDimensions();
    const wrapperScreenSize = (defaultScreenSizes.phone.width * 2 + 40);

    const network = useNetworkContext();
    const accountData = useAccountData();
    const alert = useAlert();
    const router = useRouter();
    const [passkeys, setPasskeys] = useState<PasskeyData[]>([]);
    const [loading, setLoading] = useState(true);
    const [adding, setAdding] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editingName, setEditingName] = useState("");
    const [renamingId, setRenamingId] = useState<string | null>(null);
    const [sessions, setSessions] = useState<DeviceSession[]>([]);
    const [sessionsLoading, setSessionsLoading] = useState(true);
    const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);

    const safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom === 0 ? 20 : safeAreaInsets.bottom;

    async function loadPasskeys() {
        if (!network.serverPath || !accountData.data.active) {
            setLoading(false);
            return;
        }

        try {
            const response = await apiFetch(`${network.serverPath}/api/passkeys/get`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${accountData.data.token}`,
                },
            });
            const body = await response.json();

            if (!response.ok || !body.success || !Array.isArray(body.data)) {
                throw new Error(body.error ?? "Could not load passkeys");
            }

            setPasskeys(body.data);
        } catch (error) {
            console.error("Could not load passkeys", error);
            alert.show({
                title: i18n.t("profile.settings.security.passkeys.error.title"),
                message: error instanceof Error
                    ? error.message
                    : i18n.t("profile.settings.security.passkeys.error.description"),
            });
        } finally {
            setLoading(false);
        }
    }

    async function loadSessions() {
        if (!network.serverPath || !accountData.data.active) {
            setSessionsLoading(false);
            return;
        }

        try {
            const response = await apiFetch(`${network.serverPath}/api/account/sessions`, {
                method: "POST",
                headers: { Authorization: `Bearer ${accountData.data.token}` },
            });
            const body = await response.json();
            if (!response.ok || !body.success || !Array.isArray(body.data)) {
                throw new Error(body.error ?? "Could not load signed-in devices");
            }
            setSessions(body.data);
        } catch (error) {
            console.error("Could not load signed-in devices", error);
        } finally {
            setSessionsLoading(false);
        }
    }

    useEffect(() => {
        const timeout = setTimeout(() => {
            void loadPasskeys();
            void loadSessions();
        }, 0);

        return () => clearTimeout(timeout);
        // loadPasskeys intentionally reloads only when the active API or account changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [network.serverPath, accountData.data.active]);

    async function revokeSession(session: DeviceSession) {
        if (!network.serverPath || revokingSessionId) return;

        setRevokingSessionId(session.tokenId);
        try {
            const response = await apiFetch(`${network.serverPath}/api/account/sessions/revoke`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${accountData.data.token}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ sessionId: session.tokenId }),
            });
            const body = await response.json();
            if (!response.ok || !body.success) throw new Error(body.error ?? "Could not revoke this device");

            if (body.current) {
                await accountData.save({ ...accountData.data, active: false, token: "" });
                router.replace("/welcome/account/login");
                return;
            }
            setSessions(current => current.filter(item => item.tokenId !== session.tokenId));
        } catch (error) {
            console.error("Could not revoke signed-in device", error);
            alert.show({
                title: i18n.t("profile.settings.security.sessions.error.title"),
                message: error instanceof Error ? error.message : i18n.t("profile.settings.security.sessions.error.description"),
            });
        } finally {
            setRevokingSessionId(null);
        }
    }

    function confirmRevokeSession(session: DeviceSession) {
        alert.show({
            title: i18n.t("profile.settings.security.sessions.revoke.title"),
            message: i18n.t("profile.settings.security.sessions.revoke.description", { name: session.deviceName }),
            actions: [
                { title: i18n.t("profile.settings.security.passkeys.actions.cancel"), onPress: alert.hide },
                {
                    title: i18n.t("profile.settings.security.sessions.revoke.confirm"),
                    onPress: () => { alert.hide(); void revokeSession(session); },
                },
            ],
        });
    }

    async function handleAddPasskey() {
        if (!network.serverPath || !accountData.data.active || adding) return;

        if (Platform.OS === "web") {
            router.push("/passkeys/add");
            return;
        }

        setAdding(true);
        try {
            const success = await addPasskey(network.serverPath, accountData.data.token);
            if (!success) return;

            await loadPasskeys();
            alert.show({
                title: i18n.t("profile.settings.security.passkeys.add.success.title"),
                message: i18n.t("profile.settings.security.passkeys.add.success.description"),
                actions: [{
                    title: i18n.t("profile.settings.security.passkeys.actions.ok"),
                    onPress: alert.hide,
                }],
            });
        } catch (error) {
            console.error("Could not add passkey", error);
            alert.show({
                title: i18n.t("profile.settings.security.passkeys.error.title"),
                message: error instanceof Error
                    ? error.message
                    : i18n.t("profile.settings.security.passkeys.error.description"),
            });
        } finally {
            setAdding(false);
        }
    }

    async function deletePasskey(passkeyId: string) {
        if (!network.serverPath || !accountData.data.active) return;

        setDeletingId(passkeyId);
        try {
            const response = await apiFetch(`${network.serverPath}/api/passkeys/delete`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${accountData.data.token}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ passkeyId }),
            });
            const body = await response.json();

            if (!response.ok || !body.success) {
                throw new Error(body.error ?? "Could not remove passkey");
            }

            setPasskeys(current => current.filter(passkey => passkey._id !== passkeyId));
        } catch (error) {
            console.error("Could not remove passkey", error);
            alert.show({
                title: i18n.t("profile.settings.security.passkeys.error.title"),
                message: error instanceof Error
                    ? error.message
                    : i18n.t("profile.settings.security.passkeys.error.description"),
            });
        } finally {
            setDeletingId(null);
        }
    }

    async function renamePasskey(passkeyId: string) {
        if (!network.serverPath || !accountData.data.active || renamingId) return;

        setRenamingId(passkeyId);
        try {
            const response = await apiFetch(`${network.serverPath}/api/passkeys/rename`, {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${accountData.data.token}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ passkeyId, name: editingName }),
            });
            const body = await response.json();

            if (!response.ok || !body.success || typeof body.name !== "string") {
                throw new Error(body.error ?? "Could not rename passkey");
            }

            setPasskeys(current => current.map(passkey =>
                passkey._id === passkeyId ? { ...passkey, name: body.name } : passkey
            ));
            setEditingId(null);
            setEditingName("");
        } catch (error) {
            console.error("Could not rename passkey", error);
            alert.show({
                title: i18n.t("profile.settings.security.passkeys.error.title"),
                message: error instanceof Error
                    ? error.message
                    : i18n.t("profile.settings.security.passkeys.error.description"),
            });
        } finally {
            setRenamingId(null);
        }
    }

    function confirmDelete(passkey: PasskeyData) {
        alert.show({
            title: i18n.t("profile.settings.security.passkeys.delete.title"),
            message: i18n.t("profile.settings.security.passkeys.delete.description", { name: passkey.name }),
            actions: [
                {
                    title: i18n.t("profile.settings.security.passkeys.actions.cancel"),
                    onPress: alert.hide,
                },
                {
                    title: i18n.t("profile.settings.security.passkeys.actions.delete"),
                    onPress: () => {
                        alert.hide();
                        void deletePasskey(passkey._id);
                    },
                },
            ],
        });
    }

    return (
        <>
            <Stack.Screen options={{headerTitle: i18n.t("profile.settings.security.stack.title")}} />
            <View style={[commonStyle.dashboardSection, optimizationStyle.container, { flex: 1 }]}>
                {(width > wrapperScreenSize) && <View style={[optimizationStyle.item, {justifyContent: "center", gap: 5, alignItems: "center", height: "100%"}]}>
                    <Feather name="shield" size={50} color={theme.text} />
                    <Text style={commonStyle.headerText}>{i18n.t("profile.settings.security.header.title")}</Text>
                    <Text style={commonStyle.text}>{i18n.t("profile.settings.security.header.description")}</Text>
                </View>}
                <View style={optimizationStyle.item}>
                    <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomInset }}>
                        <View style={[commonStyle.dashboardSection, { gap: 12 }]}>
                            <Text style={commonStyle.headerText}>{i18n.t("profile.settings.security.passkeys.title")}</Text>
                            <Text style={commonStyle.text}>{i18n.t("profile.settings.security.passkeys.description")}</Text>

                            <TouchableOpacity
                                disabled={adding || !network.serverPath || !accountData.data.active}
                                onPress={handleAddPasskey}
                                style={[modalStyle.cardEditField, {
                                    flexDirection: "row",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    height: 40,
                                    gap: 8,
                                    opacity: adding ? 0.6 : 1,
                                }]}
                            >
                                {adding
                                    ? <ActivityIndicator size="small" color={theme.primary} />
                                    : <Ionicons name="add" size={22} color={theme.primary} />}
                                <Text style={[modalStyle.cardEditFieldText, { color: theme.primary }]}>
                                    {i18n.t("profile.settings.security.passkeys.add.button")}
                                </Text>
                            </TouchableOpacity>

                            {loading ? (
                                <ActivityIndicator size="small" color={theme.primary} />
                            ) : passkeys.length === 0 ? (
                                <View style={commonStyle.dashboardSectionContainer}>
                                    <Text style={commonStyle.text}>{i18n.t("profile.settings.security.passkeys.empty")}</Text>
                                </View>
                            ) : (
                                <View style={commonStyle.dashboardSectionContainer}>
                                    {passkeys.map(passkey => (
                                        <View key={passkey._id} style={[commonStyle.dashboardSectionItem, { flexDirection: "row", alignItems: "center" }]}>
                                            <Octicons name="key" size={24} color={theme.primary} />
                                            <View style={{ flex: 1, marginHorizontal: 12, gap: 3 }}>
                                                {editingId === passkey._id ? (
                                                    <TextInput
                                                        autoFocus
                                                        value={editingName}
                                                        onChangeText={setEditingName}
                                                        maxLength={100}
                                                        selectTextOnFocus
                                                        style={[modalStyle.cardEditFieldInput, { color: theme.text }]}
                                                        placeholder={i18n.t("profile.settings.security.passkeys.rename.placeholder")}
                                                        placeholderTextColor={theme.disabled}
                                                    />
                                                ) : (
                                                    <Text style={commonStyle.text}>{passkey.name}</Text>
                                                )}
                                                <Text style={[commonStyle.text, { fontSize: 12, opacity: 0.7 }]}>
                                                    {i18n.t("profile.settings.security.passkeys.item.created", {
                                                        date: new Date(passkey.createdAt).toLocaleDateString(),
                                                    })}
                                                </Text>
                                                {passkey.lastUsedAt && (
                                                    <Text style={[commonStyle.text, { fontSize: 12, opacity: 0.7 }]}>
                                                        {i18n.t("profile.settings.security.passkeys.item.lastUsed", {
                                                            date: new Date(passkey.lastUsedAt).toLocaleDateString(),
                                                        })}
                                                    </Text>
                                                )}
                                            </View>
                                            {editingId === passkey._id ? (
                                                <>
                                                    <TouchableOpacity
                                                        disabled={renamingId === passkey._id}
                                                        onPress={() => void renamePasskey(passkey._id)}
                                                        accessibilityLabel={i18n.t("profile.settings.security.passkeys.actions.save")}
                                                        style={{ padding: 8 }}
                                                    >
                                                        {renamingId === passkey._id
                                                            ? <ActivityIndicator size="small" color={theme.primary} />
                                                            : <Ionicons name="checkmark" size={22} color={theme.primary} />}
                                                    </TouchableOpacity>
                                                    <TouchableOpacity
                                                        disabled={renamingId === passkey._id}
                                                        onPress={() => { setEditingId(null); setEditingName(""); }}
                                                        accessibilityLabel={i18n.t("profile.settings.security.passkeys.actions.cancel")}
                                                        style={{ padding: 8 }}
                                                    >
                                                        <Ionicons name="close" size={22} color={theme.text} />
                                                    </TouchableOpacity>
                                                </>
                                            ) : (
                                                <TouchableOpacity
                                                    onPress={() => { setEditingId(passkey._id); setEditingName(passkey.name); }}
                                                    accessibilityLabel={i18n.t("profile.settings.security.passkeys.actions.rename")}
                                                    style={{ padding: 8 }}
                                                >
                                                    <Ionicons name="pencil-outline" size={21} color={theme.primary} />
                                                </TouchableOpacity>
                                            )}
                                            <TouchableOpacity
                                                disabled={deletingId === passkey._id}
                                                onPress={() => confirmDelete(passkey)}
                                                accessibilityLabel={i18n.t("profile.settings.security.passkeys.actions.delete")}
                                                style={{ padding: 8 }}
                                            >
                                                {deletingId === passkey._id
                                                    ? <ActivityIndicator size="small" color={theme.caution} />
                                                    : <Ionicons name="trash-outline" size={21} color={theme.caution} />}
                                            </TouchableOpacity>
                                        </View>
                                    ))}
                                </View>
                            )}

                            <Text style={[commonStyle.headerText, { marginTop: 12 }]}>{i18n.t("profile.settings.security.sessions.title")}</Text>
                            <Text style={commonStyle.text}>{i18n.t("profile.settings.security.sessions.description")}</Text>
                            {sessionsLoading ? (
                                <ActivityIndicator size="small" color={theme.primary} />
                            ) : sessions.length === 0 ? (
                                <View style={commonStyle.dashboardSectionContainer}>
                                    <Text style={commonStyle.text}>{i18n.t("profile.settings.security.sessions.empty")}</Text>
                                </View>
                            ) : (
                                <View style={commonStyle.dashboardSectionContainer}>
                                    {sessions.map(session => (
                                        <View key={session.tokenId} style={[commonStyle.dashboardSectionItem, { flexDirection: "row", alignItems: "center" }]}>
                                            <Ionicons name={session.current ? "phone-portrait-outline" : "desktop-outline"} size={24} color={theme.primary} />
                                            <View style={{ flex: 1, marginHorizontal: 12, gap: 3 }}>
                                                <Text style={commonStyle.text}>{session.current ? i18n.t("profile.settings.security.sessions.current", { name: session.deviceName }) : session.deviceName}</Text>
                                                <Text style={[commonStyle.text, { fontSize: 12, opacity: 0.7 }]}>
                                                    {i18n.t("profile.settings.security.sessions.item.lastUsed", {
                                                        date: new Date(session.lastUsedAt).toLocaleString(),
                                                        version: session.appVersion ? ` · v${session.appVersion}` : "",
                                                    })}
                                                </Text>
                                            </View>
                                            <TouchableOpacity
                                                disabled={revokingSessionId === session.tokenId}
                                                onPress={() => confirmRevokeSession(session)}
                                                accessibilityLabel={i18n.t("profile.settings.security.sessions.revoke.confirm")}
                                                style={{ padding: 8 }}
                                            >
                                                {revokingSessionId === session.tokenId
                                                    ? <ActivityIndicator size="small" color={theme.caution} />
                                                    : <Ionicons name="log-out-outline" size={21} color={theme.caution} />}
                                            </TouchableOpacity>
                                        </View>
                                    ))}
                                </View>
                            )}
                        </View>
                    </ScrollView>
                </View>
            </View>
        </>
    )
}

function NotificationsTab() {
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const modalStyle = createStyling.createModalStyles(theme);
    const optimizationStyle = createStyling.createOptimizationStyles(theme);
    const { width } = useWindowDimensions();
    const wrapperScreenSize = (defaultScreenSizes.phone.width * 2 + 40);

    const accountData = useAccountData();
    const userData = useUserData();
    const alert = useAlert();
    const [loading, setLoading] = useState(false);

    const notificationsEnabled = (userData.data.pushtokens ?? []).find((token: string) => token === accountData.data.pushToken) !== undefined;

    const safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;

    return (
        <>
            <Stack.Screen options={{headerTitle: i18n.t("profile.settings.notifications.stack.title")}} />
            <View style={[commonStyle.dashboardSection, optimizationStyle.container, { flex: 1 }]}>
                {(width > wrapperScreenSize) && <View style={[optimizationStyle.item, {justifyContent: "center", gap: 5, alignItems: "center", height: "100%"}]}>
                    <Ionicons name="chatbox-outline" size={50} color={theme.text} />
                    <Text style={commonStyle.headerText}>{i18n.t("profile.settings.notifications.header.title")}</Text>
                    <Text style={commonStyle.text}>{i18n.t("profile.settings.notifications.header.description")}</Text>
                </View>}
                <View style={optimizationStyle.item}>
                    <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomInset }}>
                        <View style={commonStyle.dashboardSection}>
                            <Text style={commonStyle.headerText}>{i18n.t("profile.settings.notifications.header.text")}</Text>
                            <View style={[modalStyle.cardEditField, {flexDirection: "row", justifyContent: "space-between"}]}>
                                    <Text style={modalStyle.cardEditFieldText}>{i18n.t("profile.settings.notifications.switch")}</Text>
                                    {loading ? <ActivityIndicator size="small" color={theme.text} /> : (
                                        <Switch value={notificationsEnabled} onValueChange={(value)=>{
                                            setLoading(true);
                                            if (value === true) turnOnNotifications({accountData, userData}).finally(()=>setLoading(false)).catch(e=>{
                                                alert.show({
                                                    title: i18n.t("welcome.notifications.error.title"),
                                                    message: i18n.t("welcome.notifications.error.description"),
                                                    actions: [
                                                        {
                                                            title: i18n.t("welcome.notifications.error.ok"),
                                                            onPress: ()=>{
                                                                alert.hide();
                                                            }
                                                        }
                                                    ]
                                                });
                                            });
                                            else turnOffNotifications({accountData, userData}).finally(()=>setLoading(false))
                                        }}/>
                                    )}
                            </View>
                            <Text style={[commonStyle.card, commonStyle.text]}>{i18n.t("profile.settings.notifications.description")}</Text>
                        </View>
                    </ScrollView>
                </View>
            </View>
        </>
    )
}

function AppLockTab() {
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const modalStyle = createStyling.createModalStyles(theme);
    const optimizationStyle = createStyling.createOptimizationStyles(theme);
    const { width } = useWindowDimensions();
    const wrapperScreenSize = (defaultScreenSizes.phone.width * 2 + 40);

    const accountData = useAccountData();
    const userData = useUserData();
    const alert = useAlert();
    const [loading, setLoading] = useState(false);
    const [persistLoading, setPersistLoading] = useState(false);
    const [restartRequired, setRestartRequired] = useState(false);

    const appLockEnabled = userData.data.settings?.appLock ?? false;
    const appLockPersist = userData.data.settings?.appLockPersist ?? false;

    const safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;

    return (
        <>
            <Stack.Screen options={{headerTitle: i18n.t("profile.settings.applock.stack.title")}} />
            <View style={[commonStyle.dashboardSection, optimizationStyle.container, { flex: 1 }]}>
                {(width > wrapperScreenSize) && <View style={[optimizationStyle.item, {justifyContent: "center", gap: 5, alignItems: "center", height: "100%"}]}>
                    <Ionicons name="lock-closed" size={50} color={theme.text} />
                    <Text style={commonStyle.headerText}>{i18n.t("profile.settings.applock.header.title")}</Text>
                    <Text style={commonStyle.text}>{i18n.t("profile.settings.applock.header.description")}</Text>
                </View>}
                <View style={optimizationStyle.item}>
                    <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomInset }}>
                        <View style={commonStyle.dashboardSection}>
                            <Text style={commonStyle.headerText}>{i18n.t("profile.settings.applock.header.text")}</Text>
                            <View style={[modalStyle.cardEditField, {flexDirection: "row", justifyContent: "space-between"}]}>
                                <Text style={modalStyle.cardEditFieldText}>{i18n.t("profile.settings.applock.switch")}</Text>
                                {loading ? <ActivityIndicator size="small" color={theme.text} /> : (
                                    <Switch value={appLockEnabled} onValueChange={(value)=>{
                                        setLoading(true);
                                        userData.save({...userData.data, settings: {...userData.data.settings, appLock: value}}).finally(()=>{setLoading(false)});
                                    }}/>
                                )}
                            </View>
                            {
                                appLockEnabled && (
                                    <View style={[modalStyle.cardEditField, {flexDirection: "row", justifyContent: "space-between"}]}>
                                        <Text style={modalStyle.cardEditFieldText}>{i18n.t("profile.settings.applock.persistswitch")}</Text>
                                        {persistLoading ? <ActivityIndicator size="small" color={theme.text} /> : (
                                            <Switch value={appLockPersist} onValueChange={(value)=>{
                                                setPersistLoading(true);
                                                //setRestartRequired(true);
                                                userData.save({...userData.data, settings: {...userData.data.settings, appLockPersist: value}}).finally(()=>{setPersistLoading(false)});
                                            }}/>
                                        )}
                                    </View>
                                )
                            }
                            <Text style={[commonStyle.card, commonStyle.text]}>{i18n.t("profile.settings.applock.description")}</Text>
                            {restartRequired && (
                                <View style={modalStyle.cardWarn}>
                                    <View style={modalStyle.cardWarnIcon}>
                                        <Ionicons name="warning-outline" size={30} color={theme.text} />
                                    </View>
                                    <Text style={modalStyle.cardWarnText}>{i18n.t("profile.settings.restartrequired")}</Text>
                                </View>
                            )}
                        </View>
                    </ScrollView>
                </View>
            </View>
        </>
    )
}

function AppearanceTab() {
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const userData = useUserData();
    const optimizationStyle = createStyling.createOptimizationStyles(theme);
    const { width } = useWindowDimensions();
    const wrapperScreenSize = (defaultScreenSizes.phone.width * 2 + 40);

    const safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;

    let themes = themeList.all;
    const alert = useAlert();
    const hiddenthemes = themeList.hidden;
    const specialthemes = themeList.special;
    let displayedSpecialThemes = themeList.special.filter(theme => {
        if (userData.data.settings.theme == theme) return true;
        switch (theme) {
            case 'redgradient':
                return userData.data.name == "Angelica Polidoro"
        }
    });

    let contrastPaletteValues = Object.values(theme.contrastPalette);
    const contrastColor = contrastPaletteValues[0] ?? theme.text;

    if (!themes.includes(userData.data.settings.theme) && !hiddenthemes.includes(userData.data.settings.theme) && !specialthemes.includes(userData.data.settings.theme)) userData.save({...userData.data, settings: {...userData.data.settings, theme: "system"}});
    else if (hiddenthemes.includes(userData.data.settings.theme)) return (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center"}}>
            <ActivityIndicator size="small" color={contrastColor} />
        </View>
    )

    return (
        <>
            <Stack.Screen options={{headerTitle: i18n.t("profile.settings.appearance.stack.title")}} />
            {(specialthemes.includes("exams") && userData.data.settings.theme != "exams") && <TouchableOpacity style={{ position: "absolute", top: 0, left: 0, width: 30, height: 30, zIndex: 999 }} onPress={()=>{
                userData.save({...userData.data, settings: {...userData.data.settings, theme: "exams"}}).then(()=>{
                    alert.show({
                        title: i18n.t("profile.settings.appearance.exams.title"),
                        message: i18n.t("profile.settings.appearance.exams.message"),
                    });
                })
            }}></TouchableOpacity>}
            <View style={[commonStyle.dashboardSection, optimizationStyle.container, { flex: 1 }]}>
                {(width > wrapperScreenSize) && <View style={[optimizationStyle.item, {justifyContent: "center", gap: 5, alignItems: "center", height: "100%"}]}>
                    <Ionicons name="color-palette-outline" size={50} color={theme.text} />
                    <Text style={commonStyle.headerText}>{i18n.t("profile.settings.appearance.header.title")}</Text>
                    <Text style={commonStyle.text}>{i18n.t("profile.settings.appearance.header.description")}</Text>
                </View>}
                <View style={optimizationStyle.item}>
                    <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomInset }}>
                        <View style={commonStyle.dashboardSection}>
                            <Text style={commonStyle.headerText}>{i18n.t("profile.settings.appearance.header.text")}</Text>
                            <RadioButton.Group onValueChange={(v)=>{userData.save({...userData.data, settings: {...userData.data.settings, theme: v}})}} value={userData.data.settings.theme}>
                                {themes.map((t, i)=>
                                    <RadioButton.Item key={t} style={{ display: "flex" }} label={i18n.t(`profile.settings.appearance.${t}.text`)} value={t} labelStyle={commonStyle.text} />
                                )}
                                {displayedSpecialThemes.map((t, i)=>
                                    <RadioButton.Item key={t} style={{ display: "flex" }} label={i18n.t(`profile.settings.appearance.${t}.text`)} value={t} labelStyle={commonStyle.text} />
                                )}
                            </RadioButton.Group>
                        </View>
                    </ScrollView>
                </View>
            </View>
        </>
    )
}

function AllSettingsTab() {
    const theme = useTheme();
    const commonStyle = createStyling.createCommonStyles(theme);
    const router = useRouter();
    const alert = useAlert();
    const optimizationStyle = createStyling.createOptimizationStyles(theme);
    const { width } = useWindowDimensions();
    const wrapperScreenSize = (defaultScreenSizes.phone.width * 2 + 40);
    const accountData = useAccountData();

    const safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;

    return (
        <>
            <Stack.Screen options={{headerTitle: i18n.t("profile.settings.stack.title")}} />
            <View style={[commonStyle.dashboardSection, optimizationStyle.container, { flex: 1 }]}>
                {(width > wrapperScreenSize) && <View style={[optimizationStyle.item, {justifyContent: "center", gap: 5, alignItems: "center", height: "100%"}]}>
                    <Ionicons name="settings-outline" size={50} color={theme.text} />
                    <Text style={commonStyle.headerText}>{i18n.t("profile.settings.general.header.title")}</Text>
                    <Text style={commonStyle.text}>{i18n.t("profile.settings.general.header.description")}</Text>
                </View>}
                <View style={optimizationStyle.item}>
                    <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottomInset }}>
                        <XCenterAccount />
                        <DashboardItem title={i18n.t("introduction.settings")} items={[
                            { title: i18n.t("introduction.replay"), onPress: () => router.push({ pathname: "/", params: { tour: "1" } }) },
                            { title: i18n.t("releaseNotes.history"), onPress: () => router.push("/profile/settings/changelog") },
                            ...(Platform.OS === "web" ? [{ title: i18n.t("introduction.landing.return"), onPress: () => router.push({ pathname: "/", params: { landing: "1" } }) }] : []),
                        ]} />
                        <DashboardItem title={i18n.t("profile.settings.general.title")} items={[
                            { title: i18n.t("profile.settings.general.profile.title"), description: i18n.t("profile.settings.general.profile.description"), onPress: () => {
                                router.push("/profile/profiledata");
                            } },
                            (accountData.data.active && !accountData.data.xcenter && { title: i18n.t("profile.settings.general.security.title"), description: i18n.t("profile.settings.general.security.description"), onPress: () => {
                                router.push("/profile/settings/security");
                            } }),
                            { title: i18n.t("profile.settings.general.applock.title"), description: i18n.t("profile.settings.general.applock.description"), onPress: () => {
                                router.push("/profile/settings/applock");
                            } },
                            { title: i18n.t("profile.settings.general.appearance.title"), description: i18n.t("profile.settings.general.appearance.description"), onPress: () => {
                                router.push("/profile/settings/appearance");
                            } },
                            { title: i18n.t("profile.settings.general.language.title"), description: i18n.t("profile.settings.general.language.description"), onPress: () => {
                                router.push("/profile/settings/language");
                            } },
                            { title: i18n.t("profile.settings.general.notifications.title"), description: i18n.t("profile.settings.general.notifications.description"), onPress: () => {
                                router.push("/profile/settings/notifications");
                            } },
                        ]} noItemsText={i18n.t("profile.settings.general.noitems.text")} />
                        {accountData.data.active && (
                            <DashboardItem title={i18n.t("profile.settings.data.title")} items={[{
                                title: i18n.t("accountSync.clear"),
                                description: i18n.t("accountSync.clearDetail"),
                                onPress: () => alert.show({
                                    title: i18n.t("accountSync.clear"),
                                    message: i18n.t("accountSync.clearDetail"),
                                    actions: [
                                        { title: i18n.t("commonActions.cancel"), onPress: alert.hide },
                                        { title: i18n.t("commonActions.confirm"), onPress: async () => {
                                            alert.hide();
                                            try {
                                                await clearCachedRecords(accountData.data, DataManager.appkey);
                                                alert.show({ title: i18n.t("accountSync.cleared"), message: "" });
                                            } catch {
                                                alert.show({ title: i18n.t("commonActions.error"), message: "" });
                                            }
                                        } },
                                    ],
                                }),
                            }]} />
                        )}
                        <DeveloperReleaseNotes />
                    </ScrollView>
                </View>
            </View>
        </>
    );
}
