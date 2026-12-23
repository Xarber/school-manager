import { createContext, ReactNode, useContext, useEffect, useRef, useState } from "react";
import { AppState, Modal, Platform, View } from "react-native";
import { SplashScreen } from "expo-router";
import AppLockScreen from "@/components/appLockScreen";
import { useUserData } from "@/data/UserDataContext";
import { changeDeviceLock, DeviceLock, off, readDeviceLock, verifyDeviceOwner } from "@/utils/deviceLock";
import i18n from "./i18n";

type AppLock = {
    settings: DeviceLock;
    isAuthenticated: boolean;
    change: (next: DeviceLock) => Promise<boolean>;
};

const AppLockContext = createContext<AppLock | null>(null);

export function AppLockProvider({ children }: { children: ReactNode }) {
    const user = useUserData();
    const [settings, setSettings] = useState<DeviceLock | null>(Platform.OS === "web" ? off : null);
    const [unlocked, setUnlocked] = useState(false);
    const [busy, setBusy] = useState(false);
    const [readError, setReadError] = useState(false);
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);
    const verifying = useRef(false);
    const enabled = user.data.settings?.appLock === true;
    const background = user.data.settings?.appLockPersist === true;
    const visible = !!settings && (!settings.enabled || unlocked);

    useEffect(() => {
        if (settings || user.loading || readError) return;
        let active = true;
        void readDeviceLock({ enabled, background }).then(value => {
            if (active) setSettings(value);
        }).catch(() => {
            if (active) setReadError(true);
        });
        return () => { active = false; };
    }, [settings, user.loading, enabled, background, readError]);

    useEffect(() => {
        if (!settings?.enabled || !settings.background) return;
        const listener = AppState.addEventListener("change", state => {
            if (state === "background") setUnlocked(false);
        });
        return () => listener.remove();
    }, [settings]);

    const change = async (value: DeviceLock) => {
        if (!visible || verifying.current) return false;
        verifying.current = true;
        try {
            const saved = await changeDeviceLock(value);
            if (!saved) return false;
            setSettings(saved);
            setUnlocked(saved.enabled);
            return true;
        } finally {
            verifying.current = false;
        }
    };
    const authenticate = async () => {
        if (readError) {
            setReadError(false);
            setAttempt(attempt + 1);
            return;
        }
        if (verifying.current) return;
        verifying.current = true;
        setBusy(true);
        setError("");
        try {
            if (await verifyDeviceOwner()) setUnlocked(true);
            else setError(i18n.t("lock.cancelled"));
        } catch {
            setError(i18n.t("lock.required"));
        } finally {
            verifying.current = false;
            setBusy(false);
        }
    };

    // The router stays mounted so restoring the device does not lose drafts.
    // The native modal covers direct links, shortcuts and nested screens too.
    return (
        <AppLockContext.Provider value={{ settings: settings ?? off, isAuthenticated: visible, change }}>
            <View style={{ flex: 1, opacity: visible ? 1 : 0 }} pointerEvents={visible ? "auto" : "none"}
                accessibilityElementsHidden={!visible} importantForAccessibility={visible ? "auto" : "no-hide-descendants"}>
                {children}
            </View>
            {!visible && (settings || readError) && (
                <Modal visible animationType="none" onRequestClose={() => {}}
                    onShow={() => { void SplashScreen.hideAsync().catch(() => {}); }}>
                    <AppLockScreen key={attempt} authenticate={authenticate} busy={busy}
                        retry={readError} error={readError ? i18n.t("lock.readError") : error} />
                </Modal>
            )}
        </AppLockContext.Provider>
    );
}

export function useAppLockContext() {
    const context = useContext(AppLockContext);
    if (!context) throw new Error("AppLockProvider is required");
    return context;
}
