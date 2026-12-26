import { useState, useSyncExternalStore } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";
import { useTheme } from "@/constants/useThemes";
import i18n from "@/constants/i18n";
import { installMethod, Installation } from "@/data/installation";
import { isDesktop } from "@/utils/desktop";

type InstallPrompt = Event & {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

// The browser can offer installation before the landing page or Settings
// mount. Keep one single-use event for this window, never across reloads.
let promptEvent: InstallPrompt | undefined;
let installed = false;
const listeners = new Set<() => void>();
const updated = () => listeners.forEach(listener => listener());
const display = typeof window !== "undefined" && !isDesktop
    ? window.matchMedia("(display-mode: standalone), (display-mode: window-controls-overlay), "
        + "(display-mode: fullscreen), (display-mode: minimal-ui)")
    : null;

if (display) {
    display.addEventListener?.("change", updated);
    window.addEventListener("beforeinstallprompt", event => {
        event.preventDefault();
        promptEvent = event as InstallPrompt;
        updated();
    });
    window.addEventListener("appinstalled", () => {
        installed = true;
        promptEvent = undefined;
        updated();
    });
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

function method(): Installation {
    if (!display) return "none";
    const standalone = (navigator as Navigator & { standalone?: boolean }).standalone;
    return installMethod(navigator.userAgent, navigator.maxTouchPoints, !!standalone || installed || display.matches, !!promptEvent);
}

export default function PwaInstallPrompt() {
    const theme = useTheme();
    const available = useSyncExternalStore(subscribe, method, () => "none" as const);
    const [status, setStatus] = useState<"opening" | "failed" | "requested">();
    const t = (id: string) => i18n.t("install." + id);

    const install = async () => {
        const event = promptEvent;
        if (!event) return;
        promptEvent = undefined;
        setStatus("opening");
        updated();
        try {
            await event.prompt();
            const choice = await event.userChoice;
            setStatus(choice.outcome === "accepted" ? "requested" : undefined);
        } catch {
            setStatus("failed");
        }
    };

    if (available === "installed" || (available === "none" && !status)) return null;
    if (available === "prompt") {
        return (
            <Pressable accessibilityRole="button" accessibilityLabel={t("action")} onPress={install} style={({ pressed }) => ({
                alignSelf: "flex-start", backgroundColor: theme.primary, opacity: pressed ? 0.8 : 1,
                minHeight: 48, borderRadius: 16, paddingHorizontal: 19, paddingVertical: 10,
                flexDirection: "row", alignItems: "center", gap: 9,
            })}>
                <Ionicons aria-hidden accessible={false} name="download-outline" color="white" size={21} />
                <Text style={{ color: "white", fontWeight: "600", fontSize: 16, flexShrink: 1 }}>{t("action")}</Text>
            </Pressable>
        );
    }

    return (
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
            <Ionicons aria-hidden accessible={false} name={available === "ios" ? "share-outline" : "browsers-outline"} color={theme.text} size={22} />
            <Text accessibilityLiveRegion="polite" style={{ flexShrink: 1, color: theme.text, fontSize: 16, lineHeight: 24 }}>
                {t(status || available)}
            </Text>
        </View>
    );
}
