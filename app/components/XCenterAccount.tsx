import Loading from "@/components/Loading";
import { isDesktop } from "@/utils/desktop";
import { AccountOverview } from "@authnjs/expo/account-overview";
import { useEffect, useEffectEvent, useState } from "react";
import { Platform, View } from "react-native";
import { useNetworkContext } from "@/constants/NetworkContext";
import i18n from "@/constants/i18n";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import { DataManager } from "@/data/datamanager";
import { endSession } from "@/utils/endSession";
import { useManagedProfile } from "@/utils/useManagedProfile";
import { iosBackendSignIn, resumeLogin, startXCenterLogin, xcenterClientId } from "@/utils/xcenterLogin";
import { useAccountSync } from "./AccountSync";
import { Action, Note } from "./SchoolControls";

export default function XCenterAccount({ onSignedIn, migrate = false }: { onSignedIn?: () => void; migrate?: boolean }) {
    const { serverPath: server } = useNetworkContext();
    const account = useAccountData();
    const user = useUserData();
    const { token, xcenter } = account.data;
    const legacy = migrate && !xcenter ? token : undefined;
    const { profile, summary, reauthorize, error, reload } = useManagedProfile();
    const proof = legacy ? { token: legacy, purpose: "migrate" as const }
        : token && xcenter ? { token, purpose: "reauthorize" as const } : undefined;
    const sync = useAccountSync(!reauthorize && Boolean(profile));
    const [message, setMessage] = useState("");
    const [pending, setPending] = useState<Awaited<ReturnType<typeof startXCenterLogin>>>();
    const [finishing, setFinishing] = useState(false);
    const [desktopLogin, setDesktopLogin] = useState<AbortController>();

    useEffect(() => () => desktopLogin?.abort(), [desktopLogin]);

    useEffect(() => {
        if (!pending) return;
        const timeout = setTimeout(() => setPending(undefined), Math.max(pending.expiresAt - Date.now(), 0));
        return () => clearTimeout(timeout);
    }, [pending]);

    const saveSession = async (nextToken: string, userid: string, persistent: boolean, origin: string) => {
        const saved = await account.save({
            ...DataManager.accountData.default, active: true, xcenter: true, token: nextToken, userid, persistent,
            origin,
        });
        if (!saved) throw new Error(i18n.t("accountSync.sessionFailed"));
        await user.load();
        onSignedIn?.();
    };

    const resume = useEffectEvent(() => {
        if (onSignedIn) resumeLogin(saveSession).catch(cause => setMessage(cause.message));
    });
    useEffect(() => { resume(); }, []);

    const signOut = async () => {
        try {
            if (!await endSession(account.data, server)) setMessage(i18n.t("accountSync.revokedLocally"));
        } catch {
            setMessage(i18n.t("accountSync.sessionFailed"));
        }
    };

    if (account.loading) return <Loading />;
    if (pending) {
        return (
            <View style={{ gap: 8 }}>
                <Action label={i18n.t("accountSync.confirmReturn")} primary icon="checkmark-circle-outline"
                    busy={finishing} onPress={async () => {
                        setFinishing(true);
                        try {
                            await pending.finish();
                        } catch {
                            setMessage(i18n.t("accountSync.finishLogin"));
                        } finally {
                            setFinishing(false);
                            setPending(undefined);
                        }
                    }} />
                <Action label={i18n.t("commonActions.cancel")} disabled={finishing} onPress={() => setPending(undefined)} />
            </View>
        );
    }
    if (migrate && !legacy) return <Note alert>{i18n.t("accountSync.migrationFailed")}</Note>;
    if (token && xcenter && !profile && !reauthorize) {
        return error || !server ? (
            <View style={{ gap: 8 }}>
                <Note alert>{i18n.t("accountSync.profileFailed")}</Note>
                <Action label={i18n.t("commonActions.retry")} onPress={reload} />
                <Action label={i18n.t("welcome.account.logout.continue")} onPress={signOut} />
            </View>
        ) : <Loading />;
    }

    return (
        <View style={{ gap: 8, marginBottom: 12 }}>
            <AccountOverview
                clientId={xcenterClientId()}
                profile={profile}
                accountSummary={summary}
                accountIssue={reauthorize ? "email_reauthorization_required" : null}
                iosBackendSignIn={Platform.OS === "ios" && server ? iosBackendSignIn(server, saveSession, proof) : undefined}
                onSignIn={Platform.OS === "ios" && server ? undefined : async () => {
                    if (!server) throw new Error(i18n.t("commonActions.unavailable"));
                    setMessage("");
                    if (!isDesktop) return setPending(await startXCenterLogin(server, saveSession, proof));
                    const controller = new AbortController();
                    setDesktopLogin(controller);
                    try {
                        await startXCenterLogin(server, saveSession, proof, controller.signal);
                    } catch (error) {
                        if (!controller.signal.aborted) throw error;
                    } finally {
                        setDesktopLogin(undefined);
                    }
                }}
                onSignOut={signOut}
                {...(reauthorize ? {} : sync)}
            />
            {desktopLogin && <>
                <Note>{i18n.t("accountSync.desktop")}</Note>
                <Action label={i18n.t("commonActions.cancel")} onPress={() => desktopLogin.abort()} />
            </>}
            {error && !reauthorize && <Note alert>{i18n.t("accountSync.profileFailed")}</Note>}
            {!!message && <Note alert>{message}</Note>}
        </View>
    );
}
