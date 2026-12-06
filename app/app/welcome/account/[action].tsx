import XCenterAccount from "@/components/XCenterAccount";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
    ActivityIndicator,
    Image,
    Keyboard,
    Pressable,
    Platform,
    ScrollView,
    Text,
    TextInput,
    TouchableOpacity,
    View
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { loginWithPasskey } from "@/utils/passkeyLogin";

import welcomeImage from "@/assets/images/welcome.png";
import { KeyboardShift } from "@/components/keyboardShift";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import createStyling from "@/constants/styling";
import { useTheme } from "@/constants/useThemes";
import { useAccountData } from "@/data/AccountDataContext";
import { DataManager } from "@/data/datamanager";
import { useDebugData } from "@/data/DebugDataContext";
import { useUserData } from "@/data/UserDataContext";
import { getSessionMetadataHeaders } from "@/utils/deviceInfo";
import { Ionicons } from "@expo/vector-icons";
import AlertElement from "@/components/alert/alertElement";

interface AlertProps {
    title: string;
    message: string;
    dismissable?: boolean;
    children?: React.ReactNode;
    actions?: {
        title: string;
        onPress?: () => void;
    }[];
}

interface RootAlertProps {
    title: string;
    message: string;
    dismissable?: boolean;
    children?: React.ReactNode;
    actions?: {
        title: string;
        onPress?: () => void;
    }[];
    hide: any
}

interface AccountProps {
    alert: {
        show: Function,
        hide: Function
    }
}

export function validateEmail(email: string) {
    return !!String(email)
      .toLowerCase()
      .match(
        /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/
      );
}

async function sendOtp(email: string, setotpsent: Function, setloading: Function, setemailcode: Function, alert: {show: (props: AlertProps)=>void, hide: Function}, serverpath: string) {
    setloading(true);

    const status = await fetch(serverpath + DataManager.db.authenticate, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Accept-Language': i18n.locale,
            ...getSessionMetadataHeaders(),
        },
        body: JSON.stringify({ email })
    })
    .then(response => {
        return response.json()
    });

    if (status.success) {
        setloading(false);
        setotpsent(true);
        setemailcode(status.code.toString());
    } else {
        setloading(false);
        alert.show({title: i18n.t("welcome.account.error.otpsendfail.title"), message: status.message});
    }
}

async function verifyOtp(email: string, otpcode: string, reset: Function, alert: {show: (props: AlertProps)=>void, hide: Function}, serverpath: string) {

    const status = await fetch(serverpath + DataManager.db.authenticateOtp, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Accept-Language': i18n.locale,
            ...getSessionMetadataHeaders(),
        },
        body: JSON.stringify({ email, code: otpcode })
    })
    .then(response => {
        return response.json()
    });

    if (status.success) {
        return status;
    } else {
        switch (status.error) {
            case "Invalid or expired code":
                alert.show({title: i18n.t("welcome.account.error.generic.title"), message: i18n.t("welcome.account.error.otpinvalid")});
                reset(false);
                break;
            case "Login failed":
                alert.show({title: i18n.t("welcome.account.error.generic.title"), message: i18n.t("welcome.account.error.generic.description")});
                break;
            default:
                alert.show({title: i18n.t("welcome.account.error.otpverifyfail.title"), message: (status.message || status.error)});
                break;
        }
    }
}

function LoginPage({alert}: AccountProps) {
    const router = useRouter();
    const network = useNetworkContext();

    const theme = useTheme();
    const styles = createStyling.createCommonStyles(theme);
    const welcomeStyles = createStyling.createWelcomescreenStyles(theme);

    const [email, setEmail] = useState("");
    const [otpcode, setOtpcode] = useState("");
    const [otpsent, setOtpsent] = useState(false);
    const [emailcode, setEmailcode] = useState("");
    const [emailResent, setEmailResent] = useState(false);

    const accountData = useAccountData();
    const [loading, setLoading] = useState(false);
    let safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;

    const reset = (full: boolean = true) => {
        if (full) setOtpsent(false);
        setLoading(false);
        setOtpcode("");
    }

    return (
        <KeyboardShift extraPadding={-safeAreaInsets.bottom + 20}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} contentContainerStyle={{ flex: 1 }}>
                <View style={[welcomeStyles.container, { flex: 1 }]}>
                    <View style={[welcomeStyles.bottomView, { flex: 1 }]}>
                        <View style={welcomeStyles.bottomViewHeader}>
                            <Text style={welcomeStyles.bottomViewHeaderTitle}>{i18n.t("welcome.account.auth.title")}</Text>
                        </View>
                        <View style={welcomeStyles.bottomViewBody}>
                            <Text style={welcomeStyles.bottomViewBodyText}>{i18n.t("welcome.account.auth.description")}</Text>
                            <View style={welcomeStyles.bottomViewBodyForm}>
                                <View style={welcomeStyles.bottomViewBodyFormField}>
                                    <Text style={welcomeStyles.bottomViewBodyFormFieldText}>{i18n.t("welcome.account.auth.input.email.title")}</Text>
                                    <TextInput autoCapitalize="none" keyboardType="email-address" style={welcomeStyles.bottomViewBodyFormFieldInput} value={email} onChangeText={(text)=>{reset(); setEmail(text);}} placeholderTextColor={theme.disabled} placeholder={i18n.t("welcome.account.auth.input.email.placeholder")} />
                                </View>
                                <View style={(!otpsent || !network.serverReachable) ? {display: "none"} : welcomeStyles.bottomViewBodyFormField}>
                                    <Text style={welcomeStyles.bottomViewBodyFormFieldText}>{i18n.t("welcome.account.auth.input.otp.title")}</Text>
                                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10}}>
                                        <TextInput autoFocus autoCapitalize="none" maxLength={6} keyboardType="number-pad" style={[welcomeStyles.bottomViewBodyFormFieldInput, {flex: 1}]} value={otpcode} onChangeText={setOtpcode} placeholderTextColor={theme.disabled} placeholder={i18n.t("welcome.account.auth.input.otp.placeholder")} />
                                        <TouchableOpacity onPress={()=>{reset();sendOtp(email, setOtpsent, setLoading, setEmailcode, alert as any, (network.serverPath as string));setEmailResent(true);}}>
                                            <Ionicons name="sync-circle-outline" size={20} color={theme.text} />
                                        </TouchableOpacity>
                                    </View>
                                    <View style={{ display: (emailcode.length > 3 && emailResent) ? "flex" : "none", flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10}}>
                                        <Ionicons name="information-circle" size={20} color={theme.text} />
                                        <Text style={[welcomeStyles.bottomViewBodyFormFieldText, {flex: 1, fontSize: 12}]}>{i18n.t("welcome.account.auth.input.otp.hint", {code: emailcode})}</Text>
                                    </View>
                                </View>
                            </View>
                            <View style={{ flex: 1, justifyContent: "center", alignItems: "center"}}>
                                {network.ready && !network.isOnline ? (
                                    <View style={{ flex: 1, justifyContent: "center", alignItems: "center"}}>
                                        <Ionicons name="alert-circle" size={40} color={theme.text} />
                                        <Text style={welcomeStyles.bottomViewBodyText}>{i18n.t("welcome.account.networkunavailable")}</Text>
                                    </View>
                                ) : (network.ready && !network.serverReachable && (
                                    <View style={{ flex: 1, justifyContent: "center", alignItems: "center"}}>
                                        <Ionicons name="alert-circle" size={40} color={theme.text} />
                                        <Text style={welcomeStyles.bottomViewBodyText}>{i18n.t("welcome.account.serverunreachable")}</Text>
                                    </View>
                                ))}
                            </View>
                        </View>
                    </View>
                </View>
            </ScrollView>
            <View style={[welcomeStyles.actions, {padding: 20, paddingBottom: bottomInset, paddingTop: 10}]}>
                <TouchableOpacity
                    disabled={
                        loading ||
                        !network.ready ||
                        !network.isOnline ||
                        !network.serverReachable ||
                        !network.serverPath
                    }
                    onPress={async () => {
                        if (!network.serverPath) return;

                        if (Platform.OS === "web") {
                            router.push("/passkeys/login");
                            return;
                        }

                        setLoading(true);

                        try {
                            const result = await loginWithPasskey(network.serverPath);

                            if (!result) return;

                            await accountData.save({
                                ...DataManager.accountData.default,
                                active: true,
                                username: result.email,
                                token: result.token,
                            });

                            router.replace("/welcome/account/link");
                        } catch (error) {
                            console.error("Passkey login failed:", error);

                            // Use your existing alert API here if desired.
                        } finally {
                            setLoading(false);
                        }
                    }}
                    activeOpacity={0.7}
                >
                    <Text
                        style={{
                        textAlign: "center",
                        fontWeight: "bold",
                        color: theme.primary,
                        opacity: loading ? 0.5 : 1,
                        }}
                    >
                        {i18n.t("welcome.account.auth.passkey")}
                    </Text>
                </TouchableOpacity>
                <TouchableOpacity disabled={!validateEmail(email) || loading || !network.ready || !network.serverReachable} style={(!validateEmail(email) || !network.serverReachable) ? {...welcomeStyles.actionsButton, backgroundColor: theme.disabled} : welcomeStyles.actionsButton} onPress={() => {
                    if (!otpsent) {
                        sendOtp(email, setOtpsent, setLoading, setEmailcode, alert as any, (network.serverPath as string));
                    } else {
                        setLoading(true);
                        verifyOtp(email, otpcode, reset, alert as any, (network.serverPath as string)).then(status => {
                            setLoading(false);
                            if (!status?.success) return;
                            accountData.save({
                                ...DataManager.accountData.default,
                                active: true,
                                username: email,
                                token: status.token
                            }).then(() => {
                                router.replace("/welcome/account/link");
                            });
                        });
                    }
                }}>
                    {loading ? (
                        <ActivityIndicator size="small" color={theme.text} />
                    ) : (
                        <Text style={welcomeStyles.actionsButtonText}>{i18n.t("welcome.account.auth.continue")}</Text>
                    )}
                </TouchableOpacity>
            </View>
        </KeyboardShift>
    );
}

function SignupPage({alert}: AccountProps) {
    const router = useRouter();

    const theme = useTheme();
    const styles = createStyling.createCommonStyles(theme);
    const welcomeStyles = createStyling.createWelcomescreenStyles(theme);

    const [name, setName] = useState("");
    const [surname, setSurname] = useState("");
    const [loading, setLoading] = useState(false);

    const userData = useUserData();

    let safeAreaInsets = useSafeAreaInsets();
    const bottomInset = safeAreaInsets.bottom || 20;

    return (
        <KeyboardShift extraPadding={-safeAreaInsets.bottom + 20}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}>
                <View style={welcomeStyles.container}>
                    <View style={welcomeStyles.bottomView}>
                        <View style={welcomeStyles.bottomViewHeader}>
                            <Text style={welcomeStyles.bottomViewHeaderTitle}>{i18n.t("welcome.account.signup.title")}</Text>
                        </View>
                        <View style={welcomeStyles.bottomViewBody}>
                            <Text style={welcomeStyles.bottomViewBodyText}>{i18n.t("welcome.account.signup.description")}</Text>
                            <View style={welcomeStyles.bottomViewBodyForm}>
                                <View style={welcomeStyles.bottomViewBodyFormField}>
                                    <Text style={welcomeStyles.bottomViewBodyFormFieldText}>{i18n.t("welcome.account.signup.input.name.title")}</Text>
                                    <TextInput maxLength={30} autoCapitalize="words" style={welcomeStyles.bottomViewBodyFormFieldInput} value={name} onChangeText={setName} placeholderTextColor={theme.disabled} placeholder={i18n.t("welcome.account.signup.input.name.placeholder")} />
                                </View>
                                <View style={welcomeStyles.bottomViewBodyFormField}>
                                    <Text style={welcomeStyles.bottomViewBodyFormFieldText}>{i18n.t("welcome.account.signup.input.surname.title")}</Text>
                                    <TextInput maxLength={40} autoCapitalize="words" style={welcomeStyles.bottomViewBodyFormFieldInput} value={surname} onChangeText={setSurname} placeholderTextColor={theme.disabled} placeholder={i18n.t("welcome.account.signup.input.surname.placeholder")} />
                                </View>
                            </View>
                        </View>
                    </View>
                </View>
            </ScrollView>
            <View style={[welcomeStyles.actions, {padding: 20, paddingBottom: bottomInset, paddingTop: 10}]}>
                <TouchableOpacity disabled={!name || !surname || loading} style={(!name || !surname) ? {...welcomeStyles.actionsButton, backgroundColor: theme.disabled} : welcomeStyles.actionsButton} onPress={() => {
                    alert.show({
                        title: i18n.t("welcome.account.signup.confirm.title"),
                        message: `${name} ${surname}`,
                        autodismiss: true,
                        actions: [
                            {
                                title: i18n.t("welcome.account.signup.confirm.true"),
                                onPress: () => {
                                    setLoading(true);
                                    userData.save({...userData.data, name: `${name} ${surname}`, userInfo: {...userData.data.userInfo, name, surname}}).then(() => {
                                        setLoading(false);
                                        router.replace("/welcome/account/loggedin");
                                    });
                                }
                            },
                            {
                                title: i18n.t("welcome.account.signup.confirm.false"),
                                onPress: () => {
                                    setName("");
                                    setSurname("");
                                }
                            },
                        ]
                    });
                }}>
                    {loading ? (
                        <ActivityIndicator size="small" color={theme.text} />
                    ) : (
                        <Text style={welcomeStyles.actionsButtonText}>{i18n.t("welcome.account.signup.continue")}</Text>
                    )}
                </TouchableOpacity>
            </View>
        </KeyboardShift>
    );
}

export function LoggedInPage({alert}: AccountProps) {
    const router = useRouter();

    const theme = useTheme();
    const styles = createStyling.createCommonStyles(theme);
    const welcomeStyles = createStyling.createWelcomescreenStyles(theme);

    const accountData = useAccountData();
    const debugData = useDebugData();
    const userData = useUserData();

    useEffect(() => {
        userData.load();
    }, []);

    return (
        <SafeAreaView
            style={welcomeStyles.container}
            edges={["bottom", "left", "right", "top"]}
        >
            {userData.loading ? (
                <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
                    <ActivityIndicator size="small" color={theme.text} />
                </View>
            ) : (
                <ScrollView 
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ flexGrow: 1 }}
                >
                    <View style={welcomeStyles.topView}>
                        <Image style={welcomeStyles.topViewImage} source={welcomeImage} />
                    </View>
                    <View style={welcomeStyles.bottomView}>
                        <View style={welcomeStyles.bottomViewHeader}>
                            <Text style={welcomeStyles.bottomViewHeaderTitle}>{userData.data.name}</Text>
                        </View>
                        <View style={welcomeStyles.bottomViewBody}>
                            <Text style={welcomeStyles.bottomViewBodyText}>{i18n.t("welcome.account.auth.success.title")}</Text>
                        </View>
                    </View>
                    <View style={welcomeStyles.actions}>
                        <TouchableOpacity style={welcomeStyles.actionsButton} onPress={async () => {
                            await accountData.save({...accountData.data, active: true});

                            if (router.canGoBack()) {
                                router.back();
                                return;
                            }

                            const debug = await debugData.load();
                            router.replace(debug.firstLaunch ? "/(tabs)/profile" : "/welcome/notifications");
                        }}>
                            <Text style={welcomeStyles.actionsButtonText}>{i18n.t("welcome.account.auth.success.continue")}</Text>
                        </TouchableOpacity>
                    </View>
                </ScrollView>
            )}
        </SafeAreaView>
    );
}

function LogoutPage({alert}: AccountProps) {
    const router = useRouter();

    const theme = useTheme(); // "dark"
    const styles = createStyling.createCommonStyles(theme);
    const welcomeStyles = createStyling.createWelcomescreenStyles(theme);

    const accountData = useAccountData();
    const userData = useUserData();

    const [isLogoutAvailable, setLogoutAvailable] = useState(false);
    setTimeout(()=>setLogoutAvailable(true), 3000);

    return (
        <SafeAreaView
            style={welcomeStyles.container}
            edges={["bottom", "left", "right", "top"]}
        >
            <ScrollView 
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ flexGrow: 1 }}
            >
                <View style={welcomeStyles.topView}>
                    <Image style={welcomeStyles.topViewImage} source={welcomeImage} />
                </View>
                <View style={welcomeStyles.bottomView}>
                    <View style={welcomeStyles.bottomViewHeader}>
                        <Text style={welcomeStyles.bottomViewHeaderTitle}>{userData.data.name}</Text>
                    </View>
                    <View style={welcomeStyles.bottomViewBody}>
                        <Text style={welcomeStyles.bottomViewBodyText}>{i18n.t("welcome.account.logout.description")}</Text>
                    </View>
                </View>
                <View style={welcomeStyles.actions}>
                    <TouchableOpacity disabled={!isLogoutAvailable} style={{...welcomeStyles.actionsButton, backgroundColor: theme.caution, opacity: (isLogoutAvailable ? 1 : 0.5)}} onPress={() => {
                        accountData.save(DataManager.accountData.default).then(()=>router.dismiss());
                    }}>
                        <Text style={welcomeStyles.actionsButtonText}>{i18n.t("welcome.account.logout.continue")}</Text>
                    </TouchableOpacity>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}

export default function AccountScreen() {
    const params = useLocalSearchParams();
    const action = params.action as string;
    const accountData = useAccountData();
    const theme = useTheme();
    const styles = createStyling.createCommonStyles(theme);
    const router = useRouter();

    const alertRef = useRef<{ show: (props: AlertProps) => void; hide: () => void} | null>(null);
    const show = (props: AlertProps) => alertRef.current?.show(props);
    const hide = () => alertRef.current?.hide();

    if (action === "link") {
        if (accountData.loading) return <ActivityIndicator />;
        if (!accountData.data.active || accountData.data.xcenter) return <LoginPage alert={{ show, hide }} />;
        return (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
                <Text style={styles.headerText}>{i18n.t("welcome.account.migration.linkTitle")}</Text>
                <Text style={styles.text}>{i18n.t("welcome.account.migration.linkDescription")}</Text>
                <XCenterAccount migrate onSignedIn={() => router.replace("/welcome/account/loggedin")} />
                <TouchableOpacity accessibilityRole="button" onPress={() => router.replace("/welcome/account/migrate")}>
                    <Text style={[styles.text, { padding: 12 }]}>{i18n.t("welcome.account.migration.verifyAgain")}</Text>
                </TouchableOpacity>
            </ScrollView>
        );
    }

    if (action === "login" || action === "signup" ) {
        return (
            <>
                <ScrollView contentContainerStyle={{ padding: 16 }}>
                    <XCenterAccount onSignedIn={() => router.replace("/welcome/account/loggedin")} />
                    <TouchableOpacity accessibilityRole="button" onPress={() => router.push("/welcome/account/migrate")}>
                        <Text style={[styles.text, { textAlign: "center", padding: 16 }]}>{i18n.t("welcome.account.migration.entry")}</Text>
                    </TouchableOpacity>
                </ScrollView>
                <AlertElement ref={alertRef} />
            </>
        )
    };

    return (
        <SafeAreaView
            style={{flex: 1}}
            edges={["bottom", "left", "right", "top"]}
        >
            {action === "migrate" && <LoginPage alert={{show, hide}} />}
            {action === "loggedin" && <LoggedInPage alert={{show, hide}} />}
            {action === "logout" && <LogoutPage alert={{show, hide}} />}
            <AlertElement ref={alertRef} />
        </SafeAreaView>
    );
}
