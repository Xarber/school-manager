import { ReactNode, useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { Redirect, useIsFocused, usePathname } from "expo-router";
import { developer } from "@/data/developerMode";

export function useDeveloper() {
    return useSyncExternalStore(developer.subscribe, developer.current, () => false);
}

export function DeveloperLifecycle() {
    const path = usePathname();
    useEffect(() => developer.navigate(path), [path]);
    useEffect(() => {
        const subscription = AppState.addEventListener("change", stage => developer.foreground(stage === "active"));
        return () => {
            subscription.remove();
            developer.close();
        };
    }, []);
    return null;
}

export default function DeveloperGate({ children }: { children: ReactNode }) {
    const visible = useDeveloper();
    const focused = useIsFocused();
    if (visible) return children;
    // Do not steal focus from another tab when a hidden stack expires.
    return focused ? <Redirect href="/profile/settings/all" /> : null;
}
