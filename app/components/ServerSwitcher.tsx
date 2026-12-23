import { useEffect, useRef, useState } from "react";
import * as Clipboard from "expo-clipboard";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { currentPin, dbpaths, defaultServer } from "@/data/db";
import { useAccountData } from "@/data/AccountDataContext";
import { fingerprint, parseServerCode, ServerDetails, testServer } from "@/data/serverTrust";
import { presets, savedServers, saveServers, ServerProfile, switchServer } from "@/data/serverProfiles";
import { Action, ConfirmAction, Field, Note, Page, Row, Section } from "./SchoolControls";
import { Disclosure, OptionLine } from "./OptionList";

const t = (key: string) => i18n.t("hosting." + key);
const common = (key: string) => i18n.t("commonActions." + key);

type Selection = { profile: ServerProfile; index?: number; fixed?: boolean };

export function CopyText({ value, label }: { value: string; label: string }) {
    const [report, setReport] = useState("");
    const copy = async () => {
        const ok = await Clipboard.setStringAsync(value).catch(() => false);
        setReport(common(ok ? "copied" : "copyFailed"));
    };
    return <Action icon="copy-outline" label={report || label} onPress={copy} />;
}

function CurrentServer() {
    const { serverReachable, refresh } = useNetworkContext();
    const { data: account } = useAccountData();
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const pin = currentPin();
    const reset = async () => {
        setBusy(true);
        const changed = await switchServer().catch(() => false);
        if (!changed) {
            setFailed(true);
            setBusy(false);
        }
    };
    const status = serverReachable === null ? "loading" : serverReachable ? "online" : "offline";
    return (
        <Section title={t("active")} icon="server-outline">
            <Note strong>{dbpaths.use || t("noServer")}</Note>
            <Note>{t(dbpaths.override ? "override" : "default")} · {common(status)}</Note>
            {!!dbpaths.use && <Disclosure title={t("status")} icon="information-circle-outline">
                <Note>{dbpaths.clientId}</Note>
                {pin && <Note>{pin.publicKey}</Note>}
                <CopyText value={dbpaths.use} label={t("copyEndpoint")} />
            </Disclosure>}
            <Action label={t("test")} icon="refresh-outline" onPress={refresh} disabled={!dbpaths.use} />
            {dbpaths.override && (account.active ? <Note>{t("signedIn")}</Note> : (
                <ConfirmAction icon="return-down-back-outline" prompt={t("warn") + "\n" + defaultServer}
                    label={t("reset")} busy={busy} onPress={reset} />
            ))}
            {failed && <Note alert>{common("saveFailed")}</Note>}
        </Section>
    );
}

type EditorProps = Selection & {
    close: () => void;
    save: (profile?: ServerProfile) => Promise<void>;
};

function ConnectionEditor({ profile, fixed, index, close, save }: EditorProps) {
    const { data: account } = useAccountData();
    const [name, setName] = useState(profile.name);
    const [code, setCode] = useState(profile.code);
    const [verified, setVerified] = useState<{ details: ServerDetails; digest: string }>();
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);
    const lock = useRef(false);
    const pin = parseServerCode(code);
    const current = pin?.origin === dbpaths.use;
    const valid = pin && pin.origin !== defaultServer;

    const run = async (operation: "save" | "remove" | "test" | "switch") => {
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        setMessage("");
        try {
            if (operation === "remove") return await save();
            if (!pin || !valid) return setMessage(t("invalid"));
            if (operation === "test") {
                setVerified(undefined);
                const details = await testServer(pin);
                if (!details) return setMessage(t("failed"));
                setVerified({ details, digest: await fingerprint(pin) });
            }
            if (operation === "save") await save({ code: code.trim(), name: name.trim() });
            if (operation === "switch" && !await switchServer(code.trim())) setMessage(t("failed"));
        } catch {
            setMessage(operation === "save" ? t("conflict") : common("saveFailed"));
        } finally {
            lock.current = false;
            setBusy(false);
        }
    };

    return (
        <Section title={profile.name || t("new")} icon="globe-outline">
            {!fixed && <>
                <Field label={t("name")} value={name} onChangeText={setName} maxLength={60} editable={!busy} />
                <Field label={t("code")} value={code} maxLength={512} multiline autoCapitalize="none" autoCorrect={false}
                    editable={!busy} onChangeText={value => { setCode(value); setVerified(undefined); setMessage(""); }} />
                <Note>{t("codeHelp")}</Note>
            </>}
            {pin && <Note strong>{pin.origin}</Note>}
            <Action label={t("test")} icon="shield-checkmark-outline" primary={!verified}
                disabled={!code.trim()} busy={busy} onPress={() => run("test")} />
            {!!message && <Note alert>{message}</Note>}
            {verified && <>
                <Note strong>{t("verified")}</Note>
                <Note>{verified.details.name} · {t(verified.details.environment)} · v{verified.details.version}</Note>
                <Disclosure title={t("fingerprint")} icon="finger-print-outline">
                    <Note>{verified.digest}</Note>
                    <Note>{verified.details.clientId}</Note>
                    {verified.details.revision && <Note>{verified.details.revision}</Note>}
                </Disclosure>
                {account.active && !current && <Note>{t("signedIn")}</Note>}
                {!account.active && !current && (
                    <ConfirmAction key={code} label={t("switch")} prompt={t("warn") + "\n" + verified.details.origin}
                        primary icon="swap-horizontal-outline" onPress={() => run("switch")} disabled={busy} />
                )}
            </>}
            <Row>
                <Action label={common("back")} onPress={close} disabled={busy} />
                {!fixed && <Action label={common("save")} icon="save-outline"
                    disabled={!verified || !name.trim() || busy} onPress={() => run("save")} />}
            </Row>
            {index !== undefined && <ConfirmAction label={common("remove")} prompt={t("remove")}
                danger disabled={busy} icon="trash-outline" onPress={() => run("remove")} />}
        </Section>
    );
}

export default function ServerSwitcher() {
    const [connections, setConnections] = useState<ServerProfile[]>();
    const [error, setError] = useState(false);
    const [editor, setEditor] = useState<Selection>();

    useEffect(() => {
        void savedServers().then(setConnections, () => setError(true));
    }, []);

    const save = async (profile?: ServerProfile) => {
        if (!connections || !editor || editor.fixed) return;
        const next = [...connections];
        if (profile) next[editor.index ?? next.length] = profile;
        else if (editor.index !== undefined) next.splice(editor.index, 1);
        await saveServers(next);
        setConnections(next);
        setEditor(undefined);
    };
    return (
        <Page title={t("title")}>
            {editor ? <ConnectionEditor {...editor} close={() => setEditor(undefined)} save={save} /> : <>
                <CurrentServer />
                <Section title={t("library")} icon="layers-outline">
                    {presets.map(profile => (
                        <OptionLine key={profile.name} icon="cloud-outline" title={t(profile.name.toLowerCase())}
                            detail={parseServerCode(profile.code)?.origin}
                            onPress={() => setEditor({ profile: { ...profile, name: t(profile.name.toLowerCase()) }, fixed: true })} />
                    ))}
                    {connections?.map((profile, index) => (
                        <OptionLine key={profile.code} icon="server-outline" title={profile.name}
                            detail={parseServerCode(profile.code)?.origin} onPress={() => setEditor({ profile, index })} />
                    ))}
                    {error && <Note alert>{t("readError")}</Note>}
                    <Action label={t("new")} icon="add-outline" disabled={!connections}
                        onPress={() => setEditor({ profile: { name: "", code: "" } })} />
                </Section>
            </>}
        </Page>
    );
}
