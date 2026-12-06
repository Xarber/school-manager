import { AccountOverview, type OverviewProfile } from "@authnjs/expo/account-overview";
import { useEffect, useState } from "react";
import { AppState, Platform, Text, View } from "react-native";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import { DataManager } from "@/data/datamanager";
import { iosBackendSignIn, resumeWebLogin, startXCenterLogin, xcenterClientId } from "@/utils/xcenterLogin";
import { useTheme } from "@/constants/useThemes";

export default function XCenterAccount({ onSignedIn, migrate = false }: { onSignedIn?: () => void; migrate?: boolean }) {
    const network = useNetworkContext();
    const account = useAccountData();
    const user = useUserData();
    const theme = useTheme();
    const token: string = account.data.token;
    const server = network.serverPath;
    const legacyToken = migrate && !account.data.xcenter ? token : undefined;
    const [loadedProfile, setLoadedProfile] = useState<{ token: string; profile: OverviewProfile }>();
    const profile = account.data.xcenter && token && loadedProfile?.token === token
        ? loadedProfile.profile
        : null;
    const [message, setMessage] = useState("");

    const saveSession = async (nextToken: string, userid: string) => {
        await account.save({ ...DataManager.accountData.default, active: true, xcenter: true, token: nextToken, userid });
        await user.load();
        onSignedIn?.();
    };

    useEffect(() => {
        resumeWebLogin(saveSession).catch(error => setMessage(error.message));
        // Only the returning browser page can redeem this one-use transaction.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!server || !token || !account.data.xcenter) return;
        let current = true;
        const refresh = async () => {
            try {
                const headers = { Authorization: "Bearer " + token };
                const response = await fetch(server + "/api/account/xcenter/profile", { headers });
                if (!response.ok) throw new Error("X-Center ID profile unavailable.");
                const { profile: identity } = await response.json();
                if (!current) return;
                if (!identity.preferred_username) throw new Error("X-Center ID username is unavailable.");
                let photo: OverviewProfile["photo"];
                if (identity.picture) {
                    const response = await fetch(server + "/api/account/xcenter/avatar", { headers });
                    if (response.ok) {
                        const body = await response.json();
                        if (typeof body.photo === "string") photo = { uri: body.photo };
                    }
                }
                if (!current) return;
                setLoadedProfile({ token, profile: {
                    name: [identity.given_name, identity.family_name].filter(Boolean).join(" ") || identity.name,
                    username: identity.preferred_username, email: identity.email,
                    photo,
                } });
                setMessage("");
            } catch (error) {
                if (current) setMessage(error instanceof Error ? error.message : "Profile unavailable.");
            }
        };
        void refresh();
        const subscription = AppState.addEventListener("change", state => {
            if (state === "active") void refresh();
        });
        const timer = setInterval(() => { if (AppState.currentState === "active") void refresh(); }, 60_000);
        return () => { current = false; subscription.remove(); clearInterval(timer); };
    }, [server, token, account.data.xcenter]);

    const signOut = async () => {
        if (server && token) {
            const response = await fetch(server + "/api/account/xcenter/logout", {
                method: "POST", headers: { Authorization: "Bearer " + token },
            });
            if (!response.ok) throw new Error("Unable to sign out. Please try again.");
        }
        await account.save({ ...DataManager.accountData.default, xcenter: true });
        await user.load();
    };

    return (
        <View style={{ gap: 8, marginBottom: 12 }}>
            <AccountOverview
                clientId={xcenterClientId}
                profile={profile}
                iosBackendSignIn={Platform.OS === "ios" && server ? iosBackendSignIn(server, saveSession, legacyToken) : undefined}
                onSignIn={Platform.OS === "ios" && server ? undefined : async () => {
                    if (!server) throw new Error("The School Manager API is unavailable.");
                    await startXCenterLogin(server, saveSession, legacyToken);
                }}
                onSignOut={signOut}
                settings={<Text style={{ color: theme.text }}>Your identity and profile are managed by X-Center ID.</Text>}
            />
            {!!message && <Text accessibilityRole="alert" style={{ color: theme.text }}>{message}</Text>}
        </View>
    );
}
