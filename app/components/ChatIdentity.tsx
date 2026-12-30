// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentProps } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useReducedMotion } from "react-native-reanimated";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import { Conversation, initials } from "@/data/chat";
import Loading from "./Loading";

type Kind = Conversation["kind"];
type Icon = ComponentProps<typeof Ionicons>["name"];
const t = (key: string) => i18n.t("chat." + key);
const tones = ["#4357a5", "#9d3c61", "#256c75", "#7751a3", "#975218", "#337053"];

// iOS includes the placeholder in an empty multiline field's name. Keep
// the same voice command after typing without reading the prompt twice.
export function draftLabel(placeholder: string, value: string) {
    const accessibilityLabel = Platform.OS === "ios" && !value ? undefined : placeholder;
    return { placeholder, accessibilityLabel };
}

export function useChatColors() {
    const theme = useTheme();
    const dark = theme.type === "dark";
    return {
        theme, dark,
        muted: dark ? "#bac5d5" : "#505f72",
        field: dark ? "#222936" : "#f0f3f7",
        surface: dark ? "#131924" : "#ffffff",
        line: dark ? "#343d4c" : "#e2e7ee",
    };
}

export function Avatar({ title, kind = "direct", size = 48 }: { title: string; kind?: Kind; size?: number }) {
    const name = initials(title);
    const tone = Array.from(title).reduce((sum, char) => sum + char.charCodeAt(0), 0);
    const group = kind === "class" || kind === "classFeed";
    const backgroundColor = kind === "school" ? "#74519c" : group ? "#136963" : tones[tone % tones.length];
    const icon = kind === "school" ? "school" : group ? "people" : "person";

    return (
        <View aria-hidden accessible={false} style={[styles.center, {
            width: size, height: size, borderRadius: size / 2, backgroundColor,
        }]}>
            {kind === "direct" && name ? (
                <Text allowFontScaling={false} style={{ color: "white", fontSize: Math.round(size * .38), fontWeight: "700" }}>
                    {name}
                </Text>
            ) : <Ionicons name={icon} color="white" size={Math.round(size * .51)} />}
        </View>
    );
}

type ControlProps = {
    label: string;
    icon: Icon;
    onPress: () => void;
    disabled?: boolean;
    busy?: boolean;
    send?: boolean;
    expanded?: boolean;
};

export function ChatControl({ label, icon, onPress, busy, disabled, send, expanded }: ControlProps) {
    const { theme, field, muted } = useChatColors();
    const reduced = useReducedMotion();
    const color = send ? disabled ? muted : "#fff" : theme.link;
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled || busy}
            accessibilityState={{ disabled: disabled || busy, busy, expanded }} aria-expanded={expanded} onPress={onPress}
            style={({ pressed }) => [styles.center, styles.control, {
                opacity: pressed ? .74 : 1, transform: [{ scale: pressed && !reduced ? .95 : 1 }],
            }]}>
            <View style={[styles.center, styles.circle, send && { backgroundColor: disabled ? field : theme.primary }]}>
                {busy ? <Loading color={color} size="small" /> : (
                    <Ionicons aria-hidden accessible={false} name={icon} color={color} size={send ? 23 : 22} />
                )}
            </View>
        </Pressable>
    );
}

type HeaderProps = {
    conversation: Conversation;
    back: () => void;
    backLabel?: string;
    refresh: () => void;
};

export function ChatHeader({ conversation, back, backLabel, refresh }: HeaderProps) {
    const { line } = useChatColors();
    return (
        <View style={[styles.toolbar, { borderBottomColor: line }]}>
            <ChatControl label={backLabel ?? t("all")} icon="chevron-back" onPress={back} />
            <ChatHeading conversation={conversation} />
            <ChatControl label={i18n.t("commonActions.refresh")} icon="refresh-outline" onPress={refresh} />
        </View>
    );
}

function ChatHeading({ conversation }: { conversation: Conversation }) {
    const { theme, muted } = useChatColors();
    return (
        <View style={styles.identity}>
            <Avatar title={conversation.title} kind={conversation.kind} size={38} />
            <View style={{ flex: 1, minWidth: 0 }}>
                <Text accessibilityRole="header" numberOfLines={1}
                    style={{ color: theme.text, fontSize: 17, fontWeight: "700" }}>{conversation.title}</Text>
                <Text numberOfLines={1} style={{ color: muted, fontSize: 13 }}>{t(conversation.kind)}</Text>
            </View>
        </View>
    );
}

type ClassTabsProps = {
    posts: boolean;
    change: (posts: boolean) => void;
    notices?: () => void;
};

export function ClassTabs({ posts, change, notices }: ClassTabsProps) {
    const { theme, field, muted, line } = useChatColors();
    const section = (key: string, onPress: () => void, selected = false) => (
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }}
            style={({ pressed }) => [styles.tab, {
                backgroundColor: pressed ? field : "transparent",
                borderBottomColor: selected ? theme.link : "transparent",
            }]}>
            <Text style={{ color: selected ? theme.link : muted, fontSize: 15, fontWeight: "600", textAlign: "center" }}>
                {t(key)}
            </Text>
        </Pressable>
    );
    return (
        <View style={[styles.tabs, { borderBottomColor: line }]}>
            {section("chatTab", () => change(false), !posts)}
            {section("postsTab", () => change(true), posts)}
            {notices && section("noticesTab", notices)}
        </View>
    );
}

const styles = StyleSheet.create({
    tabs: { flexDirection: "row", alignSelf: "center", width: "100%", maxWidth: 680, borderBottomWidth: StyleSheet.hairlineWidth },
    tab: { flex: 1, minHeight: 44, padding: 5, justifyContent: "center", borderBottomWidth: 2 },
    toolbar: { flexDirection: "row", alignItems: "center", gap: 4, padding: 5, borderBottomWidth: StyleSheet.hairlineWidth },
    center: { alignItems: "center", justifyContent: "center" },
    control: { width: 46, minHeight: 46 },
    circle: { width: 38, height: 38, borderRadius: 19 },
    identity: { flexDirection: "row", alignItems: "center", flex: 1, minWidth: 0, gap: 10 },
});
