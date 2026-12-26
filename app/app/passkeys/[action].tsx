// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Action, Field, Note, Page, Section } from "@/components/SchoolControls";
import { dbpaths } from "@/data/db";
import i18n from "@/constants/i18n";
import { useAccountData } from "@/data/AccountDataContext";
import { DataManager } from "@/data/datamanager";
import { apiFetch } from "@/utils/apiFetch";
import { isDesktop } from "@/utils/desktop";
import { browserPasskey, type AppRequest } from "@/utils/passkeyBrowser";
import { renameKey, runPasskeyExchange, type RegisteredKey } from "@/utils/passkeyLogin";

function appRequest(): AppRequest | undefined {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    if (!fragment.has("exchangeCode") && !fragment.has("exchangeApi")) return;
    return { api: fragment.get("exchangeApi") ?? undefined, code: fragment.get("exchangeCode") ?? undefined };
}

export default function PasskeysPage() {
    const account = useAccountData();
    const { action, autoStart } = useLocalSearchParams();
    const router = useRouter();
    const [request] = useState(appRequest);
    const [service, setService] = useState<{ server: string; ok: boolean }>();
    const [attempt, setAttempt] = useState(0);
    const [registered, setRegistered] = useState<RegisteredKey>();
    const [name, setName] = useState("");
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);
    const [returned, setReturned] = useState(false);
    const working = useRef(false);
    const started = useRef(false);

    const valid = action === "add" || action === "login";
    const server = dbpaths.use;
    const supported = !isDesktop && (Platform.OS !== "web" ||
        (typeof window !== "undefined" && typeof window.PublicKeyCredential !== "undefined"));
    const available = !server || !supported ? false : service?.server === server ? service?.ok : undefined;
    const legacy = account.data.active && !account.data.xcenter;
    const allowed = !!request || (action === "add" ? legacy && account.data.origin === server : !account.data.xcenter);

    useEffect(() => {
        // Probe the passkey service directly, even if the general health check failed.
        if (!server || !supported) return;
        const controller = new AbortController();
        apiFetch(server + "/api/passkeys/get", { method: "POST", signal: controller.signal })
            .then(async response => response.ok && (await response.json()).data?.available === true)
            .then(ok => { if (!controller.signal.aborted) setService({ server, ok }); })
            .catch(() => { if (!controller.signal.aborted) setService({ server, ok: false }); });
        return () => controller.abort();
    }, [server, supported, attempt]);

    function close() {
        if (router.canGoBack()) router.back();
        else router.replace(legacy ? "/welcome/account/link" : "/welcome/account/login");
    }

    async function proceed() {
        if (working.current || !server || server !== dbpaths.use || !valid || account.loading || !allowed || !available) return;
        working.current = true;
        setBusy(true);
        setMessage("");
        try {
            const token = legacy && account.data.origin === server && !request ? account.data.token : undefined;
            if (registered) {
                // A failed or skipped rename must never create a second credential.
                const next = name.trim();
                if (next && next !== registered.name) await renameKey(server, token, registered.id, next);
                close();
                return;
            }

            const result = Platform.OS === "web"
                ? await browserPasskey(server, action, token, request)
                : await runPasskeyExchange(server, action, token);
            if (server !== dbpaths.use) return;
            if (!result) {
                if (request) setReturned(true);
                return;
            }
            if (result.action === "add") {
                setRegistered(result.data);
                return;
            }

            const saved = await account.save({
                ...DataManager.accountData.default, active: true, username: result.email,
                token: result.token, origin: server,
            });
            if (saved) router.replace("/welcome/account/link");
            else setMessage(i18n.t("accountSync.sessionFailed"));
        } catch (error) {
            const duplicate = action === "add" && error instanceof Error && error.name === "InvalidStateError";
            setMessage(i18n.t(registered ? "commonActions.saveFailed"
                : duplicate ? "passkeys.add.alreadyRegistered.description" : "passkeys.error.description"));
        } finally {
            working.current = false;
            setBusy(false);
        }
    }

    // Browsers require a real press. Only resume a native sign-in automatically.
    const startLogin = useEffectEvent(proceed);
    useEffect(() => {
        if (action !== "login" || autoStart !== "true" || started.current || Platform.OS === "web" ||
            account.loading || !available || !allowed) return;
        const frame = requestAnimationFrame(() => {
            started.current = true;
            void startLogin();
        });
        return () => cancelAnimationFrame(frame);
    }, [action, autoStart, account.loading, available, allowed]);

    const status = valid ? "passkeys." + action + (registered || returned ? ".success" : "") : "passkeys.invalidaction";
    const title = i18n.t(status + ".title");
    const unavailable = !account.loading && (available === false || !allowed);
    const warning = allowed ? "unavailable" : action === "add" ? "notloggedin" : "alreadyloggedin";

    return (
        <SafeAreaView style={{ flex: 1 }} edges={["top", "left", "right"]}>
            <Page title={title}>
                <Section title={title} icon={registered || returned ? "checkmark-circle-outline" : "key-outline"}>
                    <Note>{i18n.t(returned ? "passkeys.returnToApp" : status + ".description")}</Note>
                    {registered && (
                        <Field label={i18n.t("passkeys.add.name.label")} value={name} onChangeText={setName}
                            placeholder={registered.name} editable={!busy} maxLength={100} autoCapitalize="sentences" />
                    )}
                    {valid && !returned && unavailable && <Note alert>{i18n.t("passkeys." + warning + ".warning")}</Note>}
                    {!!message && <Note alert>{message}</Note>}
                    {valid && !returned && allowed && supported && service?.ok === false ? (
                        <Action label={i18n.t("commonActions.retry")} icon="refresh-outline" onPress={() => {
                            setService(undefined);
                            setAttempt(value => value + 1);
                        }} />
                    ) : valid && !returned && (
                        <Action label={i18n.t(registered && name.trim() ? "commonActions.save" : status + ".continue")} icon={registered ? "checkmark" : "key-outline"}
                            primary busy={busy || account.loading || available === undefined}
                            disabled={unavailable} onPress={proceed} />
                    )}
                    {!request && (!registered || !!name.trim() || unavailable) && (
                        <Action label={i18n.t(registered ? "commonActions.close" : "commonActions.back")}
                            disabled={busy} icon={registered ? "close" : "arrow-back"} onPress={close} />
                    )}
                </Section>
            </Page>
        </SafeAreaView>
    );
}
