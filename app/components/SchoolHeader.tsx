// SPDX-License-Identifier: AGPL-3.0-only
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useReducedMotion } from "react-native-reanimated";
import i18n from "@/constants/i18n";
import type { School, SchoolPanel } from "@/data/school";
import { useChatColors } from "./ChatIdentity";
import { Action, Note, Section } from "./SchoolControls";

type Props = {
    school: School;
    current?: SchoolPanel;
    select: (panel: SchoolPanel) => void;
    back: () => void;
    feed: () => void;
    refresh: () => void;
    loading: boolean;
};

const t = (key: string) => i18n.t("school." + key);
const icons: Record<SchoolPanel | "feed", ComponentProps<typeof Ionicons>["name"]> = {
    feed: "newspaper-outline", events: "calendar-outline", documents: "folder-outline",
    office: "people-outline", badge: "qr-code-outline", join: "shield-checkmark-outline",
};

export default function SchoolHeader({ school, current, select, back, feed, refresh, loading }: Props) {
    const { theme, field, surface, muted } = useChatColors();
    const reduced = useReducedMotion();
    const sections: (SchoolPanel | "feed")[] = [];
    if (school.joined && !school.suspended) sections.push("events", "feed", "documents", "badge");
    else if (!school.suspended && school.staff) sections.push("join");
    if (school.staff) sections.push("office");

    return (
        <Section>
            <Pressable accessibilityRole="button" onPress={back} accessibilityLabel={t("all")}
                style={({ pressed }) => [styles.back, { opacity: pressed ? .7 : 1 }]}>
                <Ionicons aria-hidden accessible={false} color={theme.link} name="chevron-back" size={20} />
                <Text style={{ color: theme.link, flexShrink: 1, fontSize: 16 }}>{t("all")}</Text>
            </Pressable>
            <View style={styles.heading}>
                <View style={[styles.icon, { backgroundColor: field }]}>
                    <Ionicons aria-hidden accessible={false} name="school" color={theme.link} size={25} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <Text accessibilityRole="header" style={[styles.name, { color: theme.text }]}>{school.name}</Text>
                    <Text style={{ color: muted, fontSize: 15 }}>{[school.city, school.domain].filter(Boolean).join(" · ")}</Text>
                </View>
            </View>
            {sections.length > 1 && (
                <View style={[styles.navigation, { backgroundColor: field }]}>
                    {sections.map(key => {
                        const selected = current === key;
                        const label = t(key === "join" ? "verify" : key);
                        const color = selected ? theme.link : muted;
                        return (
                            <Pressable key={key} accessibilityRole="button" accessibilityLabel={label}
                                accessibilityState={{ selected }} onPress={() => key === "feed" ? feed() : select(key)}
                                style={({ pressed }) => [styles.segment, {
                                    flexBasis: sections.length > 3 ? 104 : 73,
                                    backgroundColor: selected || pressed ? surface : "transparent",
                                    transform: [{ scale: pressed && !reduced ? .97 : 1 }],
                                }]}>
                                <Ionicons aria-hidden accessible={false} name={icons[key]} size={20} color={color} />
                                <Text style={[styles.label, { color }]}>{label}</Text>
                            </Pressable>
                        );
                    })}
                </View>
            )}
            {school.suspended && (
                <>
                    <Note alert>{t("suspended")}</Note>
                    <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline" onPress={refresh} disabled={loading} />
                </>
            )}
        </Section>
    );
}

const styles = StyleSheet.create({
    back: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, alignSelf: "flex-start", marginTop: -8, marginLeft: -5 },
    heading: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 4 },
    icon: { width: 48, height: 48, borderRadius: 15, alignItems: "center", justifyContent: "center" },
    name: { fontWeight: "700", fontSize: 22, letterSpacing: -.4 },
    navigation: { flexDirection: "row", flexWrap: "wrap", alignItems: "stretch", gap: 2, padding: 4, borderRadius: 17 },
    segment: { flexGrow: 1, minHeight: 54, gap: 4, padding: 7, alignItems: "center", justifyContent: "center", borderRadius: 13 },
    label: { fontWeight: "600", fontSize: 14, textAlign: "center", maxWidth: "100%" },
});
