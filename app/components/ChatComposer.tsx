// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from "react";
import { Platform, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import i18n from "@/constants/i18n";
import { ChatControl, useChatColors } from "./ChatIdentity";

type Props = {
    value: string;
    onChange: (value: string) => void;
    onSend: () => void;
    loading: boolean;
    busy: boolean;
    readOnly?: boolean;
};

export default function ChatComposer({ value, onChange, onSend, loading, busy, readOnly }: Props) {
    const { theme, field, muted } = useChatColors();
    const [content, setContent] = useState(0);
    const [focused, setFocused] = useState(false);
    const { height, fontScale } = useWindowDimensions();
    const line = Math.max(46, 22 * fontScale + 22);
    const limit = Math.max(line, Math.min(132, height * .25));
    const inputHeight = value ? Math.min(limit, Math.max(line, content)) : line;
    const label = i18n.t("chat.message");
    const disabled = loading || !value.trim();

    return (
        <View style={[styles.bar, { backgroundColor: field }, focused && { outlineColor: theme.link, outlineStyle: "solid", outlineWidth: 2 }]}>
            <TextInput multiline placeholder={label} accessibilityLabel={label} placeholderTextColor={muted}
                value={value} editable={!busy && !readOnly} maxLength={4000} onChangeText={onChange}
                onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                onContentSizeChange={event => setContent(event.nativeEvent.contentSize.height)}
                onKeyPress={event => {
                    // Enter keeps its ordinary newline and IME behavior.
                    if (Platform.OS !== "web") return;
                    const key = event.nativeEvent as unknown as KeyboardEvent;
                    if (key.key !== "Enter" || key.isComposing || !(key.metaKey || key.ctrlKey)) return;
                    event.preventDefault();
                    if (!disabled && !busy) onSend();
                }}
                style={[styles.input, { height: inputHeight, color: theme.text }]} />
            <ChatControl label={i18n.t("commonActions.send")} icon="arrow-up"
                onPress={onSend} send busy={busy} disabled={disabled} />
        </View>
    );
}

const styles = StyleSheet.create({
    bar: { flexDirection: "row", alignItems: "flex-end", borderRadius: 24, marginTop: 6 },
    input: { flex: 1, outlineWidth: 0, minWidth: 0, fontSize: 16, lineHeight: 22, paddingVertical: 12, paddingLeft: 17, paddingRight: 6 },
});
