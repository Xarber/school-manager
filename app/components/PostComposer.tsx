// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentRef, ReactElement, Ref, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text, TextInput, useWindowDimensions } from "@/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useReducedMotion } from "react-native-reanimated";
import i18n from "@/constants/i18n";
import { postLimit } from "@/data/schoolPost";
import { Avatar, draftLabel, useChatColors } from "./ChatIdentity";
import Loading from "./Loading";
import Reveal from "./Reveal";

const t = (key: string) => i18n.t("schoolPost." + key);

type Props = {
    editor?: Ref<ComponentRef<typeof TextInput>>;
    author?: string;
    classPost?: boolean;
    availableHeight?: number;
    value: string;
    onChange: (value: string) => void;
    onPost: () => void;
    busy?: boolean;
    readOnly?: boolean;
    tools?: ReactElement;
    tray?: ReactElement;
    attached?: boolean;
    disabled?: boolean;
};

export default function PostComposer({ editor, author, availableHeight, value, onChange, onPost, busy, readOnly,
    tools, tray, attached, disabled: waiting, classPost }: Props) {
    const { theme, field, muted } = useChatColors();
    const [focused, setFocused] = useState(false);
    const { height, width, fontScale } = useWindowDimensions();
    const reduced = useReducedMotion();
    const hasContent = Boolean(value.trim() || attached);
    const expanded = focused || !!tray || hasContent;
    const compact = width / fontScale < 360;
    const disabled = busy || readOnly || waiting || !hasContent;
    const remaining = postLimit - value.length;

    // The room can have less than one line left under a landscape keyboard.
    // Keep the same input mounted when switching between the two layouts.
    const inline = availableHeight !== undefined && availableHeight < 170 * fontScale;
    const lineHeight = Math.max(46, 22 * fontScale + 22);
    const space = Math.min(height, availableHeight ?? height);
    const inputHeight = !inline && expanded ? Math.max(lineHeight, Math.min(82 * fontScale, space * .24)) : lineHeight;
    const audienceLabel = t(classPost ? "classAudience" : "audience");
    const audience = (
        <View style={[styles.audience, inline ? styles.side : styles.grow]}>
            <Ionicons aria-hidden accessible={false} color={muted} name="people-outline" size={17} />
            <Text style={{ color: muted, fontSize: 13, flexShrink: 1 }}>{audienceLabel}</Text>
        </View>
    );
    const count = remaining < 200 && <Text style={{ color: muted, fontVariant: ["tabular-nums"] }}>{remaining}</Text>;
    const post = hasContent && !readOnly && (
        <Pressable accessibilityRole="button" disabled={disabled} accessibilityLabel={t("post")}
            accessibilityState={{ disabled, busy }} onPress={onPost}
            style={({ pressed }) => [styles.submit, {
                backgroundColor: disabled ? field : theme.primary,
                opacity: pressed ? .85 : 1,
                transform: [{ scale: pressed && !reduced ? .97 : 1 }],
            }]}>
            {busy ? <Loading size="small" color={muted} />
                : <Text style={{ color: disabled ? muted : "#fff", fontWeight: "700", fontSize: 15 }}>{t("post")}</Text>}
        </Pressable>
    );

    return (
        <View style={[styles.container, inline && styles.short]}>
            {tray && (
                <ScrollView style={styles.panel} keyboardShouldPersistTaps="handled" nestedScrollEnabled
                    contentContainerStyle={styles.contents}>
                    {tray}
                </ScrollView>
            )}
            <View style={[styles.row, inline && styles.inline]}>
                {inline ? audience : !compact && (
                    <View style={styles.leading}>
                        <Avatar title={author || ""} size={42} />
                    </View>
                )}
                <View style={[styles.editor, {
                    backgroundColor: field, borderColor: focused ? theme.link : "transparent",
                }]}>
                    <TextInput ref={editor} testID="school-post-draft" multiline maxLength={postLimit} value={value}
                        {...draftLabel(t(classPost ? "classPlaceholder" : "placeholder"), value)} placeholderTextColor={muted}
                        accessibilityHint={t("new") + ". " + audienceLabel} editable={!busy && !readOnly}
                        onChangeText={onChange} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                        onKeyPress={event => {
                            if (Platform.OS !== "web") return;
                            const key = event.nativeEvent as unknown as KeyboardEvent;
                            if (key.key !== "Enter" || key.isComposing || !(key.metaKey || key.ctrlKey)) return;
                            event.preventDefault();
                            if (!disabled) onPost();
                        }}
                        style={[styles.input, !tools && styles.end, { color: theme.text, height: inputHeight }]} />
                    {tools}
                </View>
                {inline && count}
                {inline && post}
            </View>
            {expanded && !inline && (
                <Reveal duration={100} style={[styles.actions, compact && styles.wrap]}>
                    {audience}
                    {count}
                    {post}
                </Reveal>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { paddingHorizontal: 15, paddingTop: 10, paddingBottom: 4, flexShrink: 1, gap: 8 },
    panel: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
    contents: { gap: 6 },
    short: { paddingVertical: 3, paddingHorizontal: 10, gap: 2 },
    row: { flexDirection: "row", alignItems: "flex-start", gap: 11 },
    leading: { paddingTop: 3 },
    inline: { alignItems: "center", gap: 7 },
    editor: { flexDirection: "row", flex: 1, minWidth: 0, alignItems: "flex-start", borderRadius: 23, borderWidth: 1 },
    input: { flex: 1, minWidth: 0, outlineStyle: "solid", outlineWidth: 0, fontSize: 16, lineHeight: 22,
        textAlignVertical: "top", paddingLeft: 15, paddingRight: 3, paddingVertical: 12 },
    end: { paddingRight: 15 },
    actions: { flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 3 },
    wrap: { flexWrap: "wrap" },
    audience: { flexDirection: "row", alignItems: "center", gap: 7 },
    grow: { flex: 1, minWidth: 90, minHeight: 32 },
    side: { width: "32%", maxWidth: 155, gap: 5 },
    submit: { minHeight: 44, paddingHorizontal: 20, borderRadius: 22, justifyContent: "center", alignItems: "center" },
});
