// SPDX-License-Identifier: AGPL-3.0-only
import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { useGlobalSearchParams, usePathname } from "expo-router";
import Head from "expo-router/head";
import { useAppLockContext } from "@/constants/AuthContext";
import { useNetworkContext } from "@/constants/NetworkContext";
import { origin, paths } from "@/constants/handoff.json";
import school from "@/constants/xcenter.json";
import i18n from "@/constants/i18n";
import { dbpaths } from "@/data/db";
import { OptionLine } from "./OptionList";
import { Note } from "./SchoolControls";

type Preference = { enabled: boolean; busy: boolean; error: boolean; toggle: () => void };
const Handoff = createContext<Preference | null>(null);
const key = "SchoolManager:handoff";
const domains = Constants.expoConfig?.ios?.associatedDomains;
const host = new URL(origin).hostname;
const provisioned = Constants.executionEnvironment === ExecutionEnvironment.Standalone
    && Constants.expoConfig?.extra?.router?.headOrigin === origin
    && domains?.includes("applinks:" + host) && domains.includes("activitycontinuation:" + host);

function Activity() {
    const path = usePathname();
    const params = useGlobalSearchParams();
    const { isAuthenticated } = useAppLockContext();
    const { ready } = useNetworkContext();
    // Router also puts the href in NSUserActivity.userInfo. No query or
    // fragment may travel with it. "all" is a fixed list route, not a record.
    if (!isAuthenticated || !ready || dbpaths.override || dbpaths.use !== school.api || !paths.includes(path)) return null;
    const keys = Object.keys(params);
    if (keys.length && !(path === "/registry/lessons/all" && keys.length === 1 && params.id === "all")) return null;
    return (
        <Head>
            <title>School Manager</title>
            <meta property="expo:handoff" content="true" />
            <meta property="expo:spotlight" content="false" />
        </Head>
    );
}

function Preferences({ children }: { children: ReactNode }) {
    const [enabled, setEnabled] = useState(false);
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState(false);

    useEffect(() => {
        let active = true;
        void AsyncStorage.getItem(key).then(value => {
            if (active) setEnabled(value === "1");
        }).catch(() => {
            if (active) setError(true);
        }).finally(() => {
            if (active) setBusy(false);
        });
        return () => { active = false; };
    }, []);

    const toggle = async () => {
        if (busy) return;
        setBusy(true);
        setError(false);
        try {
            await AsyncStorage.setItem(key, enabled ? "0" : "1");
            setEnabled(!enabled);
        } catch {
            setError(true);
        } finally {
            setBusy(false);
        }
    };

    return (
        <Handoff.Provider value={{ enabled, busy, error, toggle }}>
            {enabled && <Activity />}
            {children}
        </Handoff.Provider>
    );
}

export function HandoffProvider({ children }: { children: ReactNode }) {
    return provisioned ? <Preferences>{children}</Preferences> : children;
}

export function HandoffOption() {
    const preference = useContext(Handoff);
    if (!preference) return null;
    return (
        <>
            <OptionLine icon="phone-portrait-outline" title={i18n.t("handoff.title")} detail={i18n.t("handoff.note")}
                checked={preference.enabled} disabled={preference.busy} onPress={preference.toggle} />
            {preference.error && <Note alert>{i18n.t("handoff.failed")}</Note>}
        </>
    );
}
