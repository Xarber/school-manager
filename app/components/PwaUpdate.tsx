import { useEffect, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { usePathname } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import createStyling from "@/constants/styling";

export default function PwaUpdate() {
    const pathname = usePathname();
    const theme = useTheme();
    const style = createStyling.createCommonStyles(theme);
    const [worker, setWorker] = useState<ServiceWorker | null>(null);
    const [dismissed, setDismissed] = useState(false);

    useEffect(() => {
        if (Platform.OS !== "web" || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
        let active = true;
        let cleanup: (() => void) | undefined;
        void navigator.serviceWorker.ready.then(registration => {
            if (!active) return;
            let installing: ServiceWorker | null = null;
            const onState = () => {
                if (active && navigator.serviceWorker.controller && registration.waiting) setWorker(registration.waiting);
            };
            const onUpdate = () => {
                installing?.removeEventListener("statechange", onState);
                installing = registration.installing;
                installing?.addEventListener("statechange", onState);
                onState();
            };
            registration.addEventListener("updatefound", onUpdate);
            onUpdate();
            cleanup = () => {
                registration.removeEventListener("updatefound", onUpdate);
                installing?.removeEventListener("statechange", onState);
            };
        });
        return () => { active = false; cleanup?.(); };
    }, []);

    if (!worker || dismissed || pathname !== "/home") return null;
    return (
        <View accessibilityLiveRegion="polite" style={[style.card, {
            position: "absolute", top: 12, right: 12, maxWidth: 340, padding: 14, gap: 8, zIndex: 100,
        }]}>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                <Ionicons name="refresh-circle-outline" size={23} color={theme.text} />
                <Text style={style.headerText}>{i18n.t("releaseNotes.webUpdate")}</Text>
            </View>
            <Text style={style.text}>{i18n.t("releaseNotes.webDescription")}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Pressable accessibilityRole="button" style={style.button} onPress={() => {
                    navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
                    worker.postMessage({ type: "ACTIVATE_UPDATE" });
                }}><Text style={style.buttonText}>{i18n.t("releaseNotes.reload")}</Text></Pressable>
                <Pressable accessibilityRole="button" onPress={() => setDismissed(true)} style={{ padding: 10 }}>
                    <Text style={style.text}>{i18n.t("releaseNotes.later")}</Text>
                </Pressable>
            </View>
        </View>
    );
}
