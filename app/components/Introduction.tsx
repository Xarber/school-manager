import { ComponentRef, useRef, useState } from "react";
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/constants/useThemes";
import i18n from "@/constants/i18n";
import { themeIcon } from "@/constants/themeIcons";
import ScreenshotFrame from "./ScreenshotFrame";
import { Action } from "./SchoolControls";

export const tourSteps = [
    { name: "offline", screen: "agenda", icon: "book-outline" },
    { name: "calendar", screen: "calendar", icon: "calendar-outline" },
    { name: "shared", screen: "booking", icon: "people-outline" },
] as const;

const t = (key: string) => i18n.t("introduction." + key);
const appear = FadeIn.duration(180).reduceMotion(ReduceMotion.System);

function revealFocus() {
    const target = document.activeElement;
    const viewport = window.visualViewport;
    if (!viewport || viewport.scale <= 1 || !(target instanceof HTMLElement) || !target.matches(":focus-visible")) return;

    // Pinch zoom keeps the full layout width. The browser may scroll just
    // one edge of a wide button into view while its label stays offscreen.
    const element = target.querySelector('[role="heading"], h1, h2') ?? target;
    const rect = element.getBoundingClientRect();
    if (rect.left < viewport.offsetLeft || rect.right > viewport.offsetLeft + viewport.width ||
        rect.top < viewport.offsetTop || rect.bottom > viewport.offsetTop + viewport.height) {
        element.scrollIntoView({ block: "center", inline: "center" });
    }
}

export default function Introduction({ complete }: { complete: () => void }) {
    const theme = useTheme();
    const [index, setIndex] = useState(0);
    const { top, bottom, left, right } = useSafeAreaInsets();
    const { width, height, fontScale } = useWindowDimensions();
    const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
    const bodyHeight = (height - top - bottom) / fontScale;
    const compact = bodyHeight < 440;
    const wide = width / fontScale >= (compact ? 620 : 860);
    // Keep navigation visible in landscape unless large type or the keyboard
    // would leave too little room to read even a couple of lines.
    const scrollActions = bodyHeight < 260;
    const step = tourSteps[index];
    const last = index === tourSteps.length - 1;
    const accent = theme.link;

    const move = (next: number) => {
        scroll.current?.scrollTo({ y: 0, animated: false });
        setIndex(next);
    };

    const actions = (
        <View style={styles.footer}>
            {index > 0 && <Action label={t("back")} icon="arrow-back" onPress={() => move(index - 1)} />}
            <View style={{ flex: 1, minWidth: 132 }}>
                <Action label={t(last ? "finish" : "continue")} primary icon={last ? "checkmark" : "arrow-forward"}
                    onPress={last ? complete : () => move(index + 1)} />
            </View>
        </View>
    );

    return (
        <View onFocus={Platform.OS === "web" ? revealFocus : undefined}
            style={[styles.page, { paddingTop: top + 8, paddingBottom: bottom + 12,
                paddingLeft: left + 20, paddingRight: right + 20 }]}>
            <View style={styles.header}>
                <Image accessible accessibilityRole="image" source={themeIcon(theme)}
                    accessibilityLabel="School Manager" style={[styles.logo, compact && styles.smallLogo]} />
                <View style={{ flex: 1, maxWidth: 190, gap: 7 }}>
                    <Text accessibilityLiveRegion="polite" style={{ color: theme.text, textAlign: "center" }}>
                        {i18n.t("introduction.progress", { step: index + 1, total: tourSteps.length })}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 5 }}>
                        {tourSteps.map(({ name }, n) => <View key={name}
                            style={[styles.track, { backgroundColor: n <= index ? accent : theme.disabled }]} />)}
                    </View>
                </View>
                <Pressable accessibilityRole="button" onPress={complete}
                    style={({ pressed }) => [styles.skip, { opacity: pressed ? 0.65 : 1 }]}>
                    <Text style={{ color: accent, fontSize: 16, fontWeight: "600" }}>{t("skip")}</Text>
                </Pressable>
            </View>
            <ScrollView ref={scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled"
                {...(Platform.OS === "web" && {
                    tabIndex: 0 as const, role: "region" as const, accessibilityLabel: t(step.name + ".title"),
                })}>
                <Animated.View key={index} entering={appear} style={[styles.content, wide && styles.wide]}>
                    <View style={[styles.copy, wide && { flex: 2 }]}>
                        <Ionicons accessible={false} name={step.icon} size={34} color={accent} />
                        <Text accessibilityRole="header" style={[styles.title, { color: theme.text, fontSize: compact ? 25 : wide ? 40 : 30 }]}>
                            {t(step.name + ".title")}
                        </Text>
                        <Text style={[styles.description, { color: theme.text }]}>{t(step.name + ".description")}</Text>
                    </View>
                    <View style={wide ? { flex: 3 } : { width: "100%" }}>
                        <ScreenshotFrame feature={step.screen} />
                    </View>
                </Animated.View>
                {scrollActions && actions}
            </ScrollView>
            {!scrollActions && actions}
        </View>
    );
}

const styles = StyleSheet.create({
    page: { width: "100%", maxWidth: 1140, alignSelf: "center", flex: 1 },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 14, paddingVertical: 6 },
    logo: { width: 52, height: 52, borderRadius: 13 },
    smallLogo: { width: 40, height: 40, borderRadius: 10 },
    track: { height: 4, flex: 1, borderRadius: 2 },
    skip: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center", flexShrink: 1 },
    body: { flexGrow: 1, justifyContent: "center", paddingVertical: 14 },
    content: { alignItems: "center", gap: 24, width: "100%", maxWidth: 580, alignSelf: "center" },
    wide: { flexDirection: "row", maxWidth: 1060, gap: 40 },
    copy: { gap: 12, width: "100%" },
    title: { fontWeight: "700", letterSpacing: -0.8 },
    description: { fontSize: 17, lineHeight: 25 },
    footer: { width: "100%", maxWidth: 520, alignSelf: "center", flexDirection: "row", flexWrap: "wrap", gap: 10, paddingTop: 12 },
});
