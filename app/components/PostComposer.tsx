// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentRef, ReactElement, Ref, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { Text, TextInput, useWindowDimensions } from "@/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useReducedMotion } from "react-native-reanimated";
import i18n from "@/constants/i18n";
import { postLimit } from "@/data/schoolPost";
import { Avatar, draftLabel, useChatColors } from "./ChatIdentity";
import Loading from "./Loading";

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
    const { theme, field, line, muted } = useChatColors();
    const [focused, setFocused] = useState(false);
    const { height, width, fontScale } = useWindowDimensions();
    const reduced = useReducedMotion();
    const disabled = busy || readOnly || waiting || (!value.trim() && !attached);
    const compact = width / fontScale < 360;
    // Pressing Add blurs an empty field before the click reaches the button.
    // Only move the controls once there's content in the editor.
    const editing = !!value || !!tray;
    const expanded = focused || editing;
    const remaining = postLimit - value.length;
    // Measure the feed below the toolbar. On a landscape phone the
    // keyboard can leave room for just one row, even in a tall window.
    const inline = availableHeight !== undefined && availableHeight < 170 * fontScale;
    const audienceLabel = t(classPost ? "classAudience" : "audience");
    const audience = (
        <View style={[styles.audience, inline ? styles.side : styles.grow]}>
            <Ionicons aria-hidden accessible={false} color={muted} name="people-outline" size={17} />
            <Text style={{ color: muted, fontSize: 13, flexShrink: 1 }}>{audienceLabel}</Text>
        </View>
    );
    const count = remaining < 200 && <Text style={{ color: muted }}>{remaining}</Text>;
    const inputHeight = expanded ? Math.max(46, Math.min(93 * fontScale, height * .21)) : Math.max(44, 24 * fontScale + 20);
    const post = (
        <Pressable accessibilityRole="button" disabled={disabled} accessibilityLabel={t("post")}
            accessibilityState={{ disabled, busy }} onPress={onPost}
            style={({ pressed }) => [styles.submit, {
                backgroundColor: disabled ? field : theme.primary,
                transform: [{ scale: pressed && !reduced ? .97 : 1 }],
            }]}>
            {busy ? <Loading size="small" color={muted} />
                : <Text style={{ color: disabled ? muted : "#fff", fontWeight: "700", fontSize: 15 }}>{t("post")}</Text>}
        </Pressable>
    );

    return (
        <View style={[styles.container, inline && styles.short, { borderBottomColor: focused ? theme.link : line }]}>
            <View style={[styles.row, inline && styles.inline]}>
                {inline ? audience : (
                    <View style={styles.leading}>
                        <Avatar title={author || ""} size={40} />
                        {editing && tools}
                    </View>
                )}
                {inline && tools}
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
                    style={[styles.input, { color: theme.text, height: inline ? 24 * fontScale + 22 : inputHeight }]} />
                {!editing && !inline && tools}
                {inline && count}
                {(inline || (!editing && !compact)) && post}
            </View>
            {tray}
            {expanded && !inline && (
                <View style={styles.actions}>
                    {audience}
                    {count}
                    {(editing || compact) && post}
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { paddingHorizontal: 15, paddingVertical: 11, borderBottomWidth: 1, gap: 7 },
    short: { paddingVertical: 5, paddingHorizontal: 10 },
    row: { flexDirection: "row", alignItems: "flex-start", gap: 11 },
    leading: { alignItems: "center", gap: 5 },
    inline: { alignItems: "center", gap: 7 },
    audience: { flexDirection: "row", alignItems: "center", gap: 8 },
    grow: { flex: 1 },
    side: { width: "32%", maxWidth: 155, gap: 5 },
    input: { flex: 1, minWidth: 0, outlineStyle: "solid", outlineWidth: 0, fontSize: 17, lineHeight: 23,
        textAlignVertical: "top", paddingHorizontal: 0, paddingVertical: 10 },
    actions: { flexDirection: "row", alignItems: "center", gap: 7 },
    submit: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, justifyContent: "center", alignItems: "center" },
});
