// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentRef, Ref, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useReducedMotion } from "react-native-reanimated";
import i18n from "@/constants/i18n";
import { postLimit } from "@/data/schoolPost";
import { Avatar, useChatColors } from "./ChatIdentity";
import Loading from "./Loading";

const t = (key: string) => i18n.t("schoolPost." + key);

type Props = {
    editor?: Ref<ComponentRef<typeof TextInput>>;
    author?: string;
    value: string;
    onChange: (value: string) => void;
    onPost: () => void;
    busy?: boolean;
    readOnly?: boolean;
};

export default function PostComposer({ editor, author, value, onChange, onPost, busy, readOnly }: Props) {
    const { theme, field, line, muted } = useChatColors();
    const [focused, setFocused] = useState(false);
    const { height, width, fontScale } = useWindowDimensions();
    const reduced = useReducedMotion();
    const disabled = busy || readOnly || !value.trim();
    const compact = width / fontScale < 360;
    const editing = focused || !!value;
    const remaining = postLimit - value.length;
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
        <View style={[styles.container, { borderBottomColor: focused ? theme.link : line }]}>
            <View style={styles.row}>
                <Avatar title={author || ""} size={40} />
                <TextInput ref={editor} testID="school-post-draft" multiline maxLength={postLimit} value={value}
                    accessibilityLabel={t("new")} placeholder={t("placeholder")} placeholderTextColor={muted}
                    accessibilityHint={t("audience")} editable={!busy && !readOnly}
                    onChangeText={onChange} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                    onKeyPress={event => {
                        if (Platform.OS !== "web") return;
                        const key = event.nativeEvent as unknown as KeyboardEvent;
                        if (key.key !== "Enter" || key.isComposing || !(key.metaKey || key.ctrlKey)) return;
                        event.preventDefault();
                        if (!disabled) onPost();
                    }}
                    style={[styles.input, { color: theme.text,
                        height: editing ? Math.max(46, Math.min(93 * fontScale, height * .21)) : Math.max(44, 24 * fontScale + 20) }]} />
                {!editing && !compact && post}
            </View>
            {editing && (
                <View style={styles.actions}>
                    <Ionicons aria-hidden accessible={false} color={muted} name="people-outline" size={17} />
                    <Text style={{ color: muted, fontSize: 13, flex: 1 }}>{t("audience")}</Text>
                    {remaining < 200 && <Text style={{ color: muted }}>{remaining}</Text>}
                    {post}
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { paddingHorizontal: 15, paddingVertical: 11, borderBottomWidth: 1, gap: 7 },
    row: { flexDirection: "row", alignItems: "flex-start", gap: 11 },
    input: { flex: 1, minWidth: 0, outlineStyle: "solid", outlineWidth: 0, fontSize: 17, lineHeight: 23,
        textAlignVertical: "top", paddingHorizontal: 0, paddingVertical: 10 },
    actions: { flexDirection: "row", alignItems: "center", gap: 7 },
    submit: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, justifyContent: "center", alignItems: "center" },
});
