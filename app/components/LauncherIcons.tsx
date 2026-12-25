// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useSyncExternalStore } from "react";
import { AppState, NativeModules, Platform } from "react-native";
import { isExpoGo } from "@/data/datamanager";
import { useUserData } from "@/data/UserDataContext";
import { useAccountData } from "@/data/AccountDataContext";
import i18n from "@/constants/i18n";
import { iconName } from "@/constants/appearance";
import { useTheme } from "@/constants/useThemes";
import { Note } from "./SchoolControls";

let error = false;
let applying = Promise.resolve();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

function status(failed: boolean) {
    if (error === failed) return;
    error = failed;
    for (const listener of listeners) listener();
}

export function LauncherStatus() {
    const failed = useSyncExternalStore(subscribe, () => error, () => false);
    return failed ? <Note alert>{i18n.t("profile.settings.appearance.iconError")}</Note> : null;
}

export default function LauncherIcons() {
    const { loading } = useUserData();
    const account = useAccountData();
    const selected = iconName(useTheme().scheme);
    useEffect(() => {
        if (isExpoGo || Platform.OS === "web" || loading || account.loading) return;
        let active = true;
        const apply = () => {
            if (AppState.currentState !== "active") return;
            // Do not race sign-out and rapid changes or ask iOS to present
            // the same icon alert again on the next foreground transition.
            applying = applying.then(async () => {
                if (!active || AppState.currentState !== "active") return;
                if (Platform.OS === "android") {
                    // OTA clients without the new bridge must keep their
                    // existing launcher until the native app is updated.
                    const launcher = NativeModules.SchoolLauncher;
                    if (!launcher) return;
                    const applied = await launcher.select(selected);
                    if (active) status(applied !== selected);
                    return;
                }
                const icons = await import("expo-alternate-app-icons");
                if (!active || AppState.currentState !== "active" || !icons.supportsAlternateIcons) return;
                const current = icons.getAppIconName();
                if ((current === "IconDefault" ? null : current) !== selected) {
                    const result = await icons.setAlternateAppIcon(selected);
                    if (result !== selected) throw new Error("Launcher rejected icon");
                }
                if (active) status(false);
            }).catch(() => { if (active) status(true); });
        };
        const subscription = AppState.addEventListener("change", stage => { if (stage === "active") apply(); });
        apply();
        return () => { active = false; subscription.remove(); };
    }, [loading, account.loading, selected]);
    return null;
}
