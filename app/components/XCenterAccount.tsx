import Loading from "@/components/Loading";
import { isDesktop } from "@/utils/desktop";
import { AccountOverview } from "@authnjs/expo/account-overview";
import { type ReactNode, useEffect, useEffectEvent, useState } from "react";
import { Platform, View } from "react-native";
import { useNetworkContext } from "@/constants/NetworkContext";
import i18n from "@/constants/i18n";
import { useAccountData } from "@/data/AccountDataContext";
import { DataManager } from "@/data/datamanager";
import { dbpaths } from "@/data/db";
import { endSession } from "@/utils/endSession";
import { useManagedProfile } from "@/utils/useManagedProfile";
import { iosBackendSignIn, resumeLogin, startXCenterLogin, xcenterClientId } from "@/utils/xcenterLogin";
import { useAccountSync } from "./AccountSync";
import { Action, Note, Row, Section } from "./SchoolControls";

type Props = { onSignedIn?: () => void; migrate?: boolean; children?: ReactNode };

export default function XCenterAccount({ onSignedIn, migrate = false, children }: Props) {
    const { serverPath: server, ready, refresh } = useNetworkContext();
    const account = useAccountData();
    const { token, xcenter } = account.data;
    const legacy = migrate && !xcenter ? token : undefined;
    const { profile, summary, reauthorize, error, reload } = useManagedProfile();
    const proof = legacy ? { token: legacy, purpose: "migrate" as const }
        : token && xcenter ? { token, purpose: "reauthorize" as const } : undefined;
    // The health check can still be in flight on the first tap. The login
    // request verifies the selected server itself, including any school pin.
    const signInServer = proof && account.data.origin !== dbpaths.use ? "" : dbpaths.use;
    const sync = useAccountSync(!reauthorize && Boolean(profile));
    const [message, setMessage] = useState("");
    const [returning, setReturning] = useState<"completing" | "transferring">();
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
        // The account watcher already loads this user's records. A second
        // fetch here can delay navigation until a large class list arrives.
        onSignedIn?.();
    };

    const resume = useEffectEvent(() => {
        if (!onSignedIn) return;
        resumeLogin(saveSession, linking => setReturning(linking ? "transferring" : "completing"))
            .catch(cause => {
                setReturning(undefined);
                setMessage(cause.message);
            });
    });
    useEffect(() => { resume(); }, []);

    const signOut = async () => {
        try {
            if (!await endSession(account.data, server)) setMessage(i18n.t("accountSync.revokedLocally"));
        } catch {
            setMessage(i18n.t("accountSync.sessionFailed"));
        }
    };

    if (returning) {
        return (
            <Section>
                <View accessibilityLiveRegion="polite" accessibilityState={{ busy: true }} style={{ gap: 8 }}>
                    <Row>
                        <Loading />
                        <View style={{ flex: 1 }}><Note strong>{i18n.t("accountSync." + returning)}</Note></View>
                    </Row>
                    <Note>{i18n.t("accountSync.stayHere")}</Note>
                </View>
            </Section>
        );
    }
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
        return error || (ready && !server) ? (
            <View style={{ gap: 8 }}>
                <Note alert>{i18n.t("accountSync.profileFailed")}</Note>
                <Action label={i18n.t("commonActions.retry")} onPress={server ? reload : refresh} />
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
                iosBackendSignIn={Platform.OS === "ios" && signInServer ? iosBackendSignIn(signInServer, saveSession, proof) : undefined}
                onSignIn={Platform.OS === "ios" && signInServer ? undefined : async () => {
                    if (!signInServer) throw new Error(i18n.t("commonActions.unavailable"));
                    setMessage("");
                    if (!isDesktop) return setPending(await startXCenterLogin(signInServer, saveSession, proof));
                    const controller = new AbortController();
                    setDesktopLogin(controller);
                    try {
                        await startXCenterLogin(signInServer, saveSession, proof, controller.signal);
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
            {!xcenter && children}
        </View>
    );
}
