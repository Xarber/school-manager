import { ReactNode, useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { router, useIsFocused, useNavigation, usePathname } from "expo-router";
import { developer, developerBackDepth } from "@/data/developerMode";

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
    const navigation = useNavigation();
    useEffect(() => {
        // Leave an inactive tab alone until the user actually returns.
        if (visible || !focused) return;
        const state = navigation.getState();
        const depth = state && developerBackDepth(state.routes, state.index);
        if (depth) router.dismiss(depth);
        else router.replace("/profile/settings/all");
    }, [focused, navigation, visible]);
    return visible ? children : null;
}
