import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform, Pressable, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import * as Clipboard from "expo-clipboard";
import Constants from "expo-constants";
import { appVersion } from "@/data/releaseHistory";
import { useTheme } from "@/constants/useThemes";
import createStyling from "@/constants/styling";

const historicalChanges = [
    ["2023036e25766927cdeb18c28df39b7346998a82", "feat: Session renewal", "Session expiry and renewal."],
    ["5185fcc74f60ec1734fdf8df6125c6884aa8f134", "feat(auth): add revocable device sessions and metadata", "Device session metadata, passkeys, authentication, web scrolling and data models."],
    ["f02223e1a9151d4024173cf43dd5428cf2495562", "fix: Fixed scrolling in web", "Web content scrolling."],
    ["13bf6b2db5045cb3512715d1c739a6eec8b3a520", "feat: Rename passkeys", "Passkey management."],
    ["4f9d4d3a72f35ef252751adeca0ed32a56a84ff9", "fix: Fix custom themes not working", "Theme selection."],
] as const;

export default function DeveloperReleaseNotes() {
    const theme = useTheme();
    const style = createStyling.createCommonStyles(theme);
    const [revealed, setRevealed] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const taps = useRef(0);
    const lastTap = useRef(0);
    const backgroundAt = useRef<number | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const reset = useCallback(() => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
        taps.current = 0;
        setExpanded(false);
        setRevealed(false);
    }, []);

    useFocusEffect(useCallback(() => reset, [reset]));
    useEffect(() => {
        const subscription = AppState.addEventListener("change", state => {
            if (state === "active") {
                if (backgroundAt.current && Date.now() - backgroundAt.current >= 30_000) reset();
                if (timer.current) clearTimeout(timer.current);
                backgroundAt.current = null;
            } else if (backgroundAt.current === null) {
                backgroundAt.current = Date.now();
                timer.current = setTimeout(reset, 30_000);
            }
        });
        return () => { subscription.remove(); if (timer.current) clearTimeout(timer.current); };
    }, [reset]);

    const tapVersion = () => {
        const now = Date.now();
        taps.current = now - lastTap.current < 1200 ? taps.current + 1 : 1;
        lastTap.current = now;
        if (taps.current === 3) setRevealed(true);
    };

    return (
        <View style={{ padding: 16, gap: 12 }}>
            <Pressable onPress={tapVersion} accessibilityRole="button">
                <Text style={style.text}>School Manager {appVersion}</Text>
            </Pressable>
            {revealed && <View style={[style.card, { padding: 14, gap: 10 }]}>
                <Text style={style.headerText}>Developer Options</Text>
                <Text style={style.text}>{Platform.OS} · {Constants.executionEnvironment} · {appVersion}</Text>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}>
                    <Text style={style.text}>Technical release notes</Text>
                </Pressable>
                {expanded && <>
                    <Text style={style.text}>v1.0.5 · 36e8d39a9fbe5604452c7bd574b31bd107acea87</Text>
                    <Text style={style.text}>Selected changes reconstructed from the release history.</Text>
                    {historicalChanges.map(([id, title, description]) => (
                        <Pressable key={id} accessibilityRole="button" accessibilityLabel={"Copy commit " + id}
                            onPress={() => Clipboard.setStringAsync(id)} style={style.dashboardSectionItem}>
                            <View style={{ flex: 1, gap: 4 }}>
                                <Text style={style.text}>{title}</Text>
                                <Text style={style.text}>{description} · {id.slice(0, 7)}</Text>
                            </View>
                        </Pressable>
                    ))}
                </>}
            </View>}
        </View>
    );
}
