// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import i18n from "@/constants/i18n";
import type { PasskeyData, SessionData } from "@/data/datamanager";
import { isDesktop } from "@/utils/desktop";
import { useSchoolAction, useSchoolQuery } from "@/utils/useSchoolQuery";
import { Action, ConfirmAction, Field, Note, Page, QueryStatus, Row, Section } from "./SchoolControls";

type Keys = {
    canManage: boolean;
    data: Pick<PasskeyData, "_id" | "name" | "createdAt" | "lastUsedAt">[];
};
type DeviceSession = Pick<SessionData, "tokenId" | "deviceName" | "appVersion" | "lastUsedAt"> & { current: boolean };

function keyText(key: string, values?: Record<string, string>) {
    return i18n.t("profile.settings.security.passkeys." + key, values);
}

function deviceText(key: string, values?: Record<string, string>) {
    return i18n.t("profile.settings.security.sessions." + key, values);
}

// This view is only for the short migration period. X-Center ID owns
// credential management for linked accounts.
function LegacyKeys() {
    const keys = useSchoolQuery<Keys>("passkeys/get", {}, true, "legacySecurity");
    const action = useSchoolAction("legacySecurity");
    const [expanded, setExpanded] = useState("");
    const [name, setName] = useState("");

    async function update(passkeyId: string, remove: boolean) {
        const path = remove ? "passkeys/delete" : "passkeys/rename";
        const body = remove ? { passkeyId } : { passkeyId, name: name.trim() };
        const saved = await action.run(() => action.request(path, body), error => {
            if (error.code === "VERIFY_LEGACY") {
                keys.reload();
                return i18n.t("passkeys.notloggedin.warning");
            }
            return keyText("error.description");
        });
        if (saved) {
            setExpanded("");
            keys.reload();
        }
    }

    return (
        <Section title={keyText("title")} icon="key-outline">
            <Note>{keyText("description")}</Note>
            <QueryStatus query={keys} />
            {keys.data && (keys.data.canManage === false ? (
                <Action label={i18n.t("welcome.account.migration.verifyAgain")} icon="shield-checkmark-outline"
                    onPress={() => router.push("/welcome/account/migrate")} />
            ) : !isDesktop && (
                <Action label={keyText("add.button")} icon="add-outline" disabled={action.busy}
                    onPress={() => router.push("/passkeys/add")} />
            ))}
            {keys.data?.data.length === 0 && <Note>{keyText("empty")}</Note>}
            {keys.data?.data.map(key => (
                <View key={key._id} style={{ gap: 8 }}>
                    <Action label={key.name} icon="finger-print-outline" selected={expanded === key._id}
                        disabled={action.busy} onPress={() => {
                            action.clear();
                            setExpanded(expanded === key._id ? "" : key._id);
                            setName(key.name);
                        }} />
                    {expanded === key._id && (
                        <>
                            <Note>{keyText("item.created", { date: new Date(key.createdAt).toLocaleDateString() })}</Note>
                            {!!key.lastUsedAt && (
                                <Note>{keyText("item.lastUsed", { date: new Date(key.lastUsedAt).toLocaleDateString() })}</Note>
                            )}
                            {keys.data?.canManage !== false && (
                                <>
                                    <Field label={keyText("rename.placeholder")} value={name} onChangeText={setName}
                                        maxLength={100} editable={!action.busy} selectTextOnFocus />
                                    <Row>
                                        <Action label={keyText("actions.save")} icon="checkmark" busy={action.busy}
                                            disabled={!name.trim() || name.trim() === key.name} onPress={() => update(key._id, false)} />
                                        <ConfirmAction label={keyText("actions.delete")} icon="trash-outline" danger
                                            prompt={keyText("delete.description", { name: key.name })}
                                            disabled={action.busy} onPress={() => update(key._id, true)} />
                                    </Row>
                                </>
                            )}
                        </>
                    )}
                </View>
            ))}
            {!!action.error && <Note alert>{action.error}</Note>}
        </Section>
    );
}

function LegacyDevices() {
    const sessions = useSchoolQuery<{ data: DeviceSession[] }>("account/sessions", {}, true, "legacySecurity");
    const action = useSchoolAction("legacySecurity");
    const [expanded, setExpanded] = useState("");

    function revoke(session: DeviceSession) {
        return action.run(async () => {
            await action.request("account/sessions/revoke", { sessionId: session.tokenId });
            setExpanded("");
            sessions.reload();
        }, () => deviceText("error.description"));
    }

    return (
        <Section title={deviceText("title")} icon="phone-portrait-outline">
            <Note>{deviceText("description")}</Note>
            <QueryStatus query={sessions} />
            {sessions.data?.data.length === 0 && <Note>{deviceText("empty")}</Note>}
            {sessions.data?.data.map(session => (
                <View key={session.tokenId} style={{ gap: 8 }}>
                    <Action icon={session.current ? "phone-portrait-outline" : "desktop-outline"}
                        label={session.current ? deviceText("current", { name: session.deviceName }) : session.deviceName}
                        disabled={action.busy} selected={expanded === session.tokenId}
                        onPress={() => setExpanded(expanded === session.tokenId ? "" : session.tokenId)} />
                    {expanded === session.tokenId && (
                        <>
                            <Note>{deviceText("item.lastUsed", {
                                date: new Date(session.lastUsedAt).toLocaleString(),
                                version: session.appVersion ? " · v" + session.appVersion : "",
                            })}</Note>
                            {session.current ? (
                                <Action label={deviceText("revoke.confirm")} icon="log-out-outline" danger
                                    onPress={() => router.push("/welcome/account/logout")} />
                            ) : (
                                <ConfirmAction label={deviceText("revoke.confirm")} icon="log-out-outline" danger
                                    prompt={deviceText("revoke.description", { name: session.deviceName })}
                                    busy={action.busy} onPress={() => revoke(session)} />
                            )}
                        </>
                    )}
                </View>
            ))}
            {!!action.error && <Note alert>{action.error}</Note>}
        </Section>
    );
}

export default function LegacySecurity() {
    return (
        <Page title={i18n.t("profile.settings.security.stack.title")}>
            <LegacyKeys />
            <LegacyDevices />
        </Page>
    );
}
