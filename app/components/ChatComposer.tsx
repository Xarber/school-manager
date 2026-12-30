// SPDX-License-Identifier: AGPL-3.0-only
import { ReactElement, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { TextInput, useWindowDimensions } from "@/components/Typography";
import i18n from "@/constants/i18n";
import { ChatControl, draftLabel, useChatColors } from "./ChatIdentity";

const web = Platform.OS === "web";
const fitsContent = web && typeof CSS !== "undefined" && CSS.supports("field-sizing", "content");

type Props = {
    value: string;
    onChange: (value: string) => void;
    onSend: () => void;
    loading: boolean;
    busy: boolean;
    readOnly?: boolean;
    tools?: ReactElement;
    attached?: boolean;
};

export default function ChatComposer({ value, onChange, onSend, loading, busy, readOnly, tools, attached }: Props) {
    const { theme, field, muted } = useChatColors();
    const [content, setContent] = useState(0);
    const [focused, setFocused] = useState(false);
    const { height, fontScale } = useWindowDimensions();
    const line = Math.round(22 * fontScale);
    const minimum = Math.max(46, line + 24);
    const rows = Math.max(1, Math.min(5, Math.floor((height * .25 - 24) / line)));
    const maximum = Math.max(minimum, line * rows + 24);
    // Keep room for the first and last line outside the web scroll area.
    // Older browsers and native inputs report their measured text size.
    const size = fitsContent ? { minHeight: minimum, maxHeight: maximum, fieldSizing: "content" }
        : { height: value ? Math.min(maximum, Math.max(minimum, content)) : minimum };
    const disabled = loading || (!value.trim() && !attached);

    return (
        <View style={[styles.bar, { backgroundColor: field }, focused && { outlineColor: theme.link, outlineStyle: "solid", outlineWidth: 2 }]}>
            {tools}
            <TextInput testID="chat-draft" multiline {...draftLabel(i18n.t("chat.message"), value)} placeholderTextColor={muted}
                value={value} editable={!busy && !readOnly} maxLength={4000} onChangeText={onChange}
                onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                onContentSizeChange={fitsContent ? undefined : event => setContent(event.nativeEvent.contentSize.height + (web ? 24 : 0))}
                onKeyPress={event => {
                    // Enter keeps its ordinary newline and IME behavior.
                    if (Platform.OS !== "web") return;
                    const key = event.nativeEvent as unknown as KeyboardEvent;
                    if (key.key !== "Enter" || key.isComposing || !(key.metaKey || key.ctrlKey)) return;
                    event.preventDefault();
                    if (!disabled && !busy) onSend();
                }}
                style={[styles.input, tools && { paddingLeft: 1 }, web ? styles.webInsets : styles.nativeInsets, size, { color: theme.text }]} />
            <ChatControl label={i18n.t("commonActions.send")} icon="arrow-up"
                onPress={onSend} send busy={busy} disabled={disabled} />
        </View>
    );
}

const styles = StyleSheet.create({
    bar: { flexDirection: "row", alignItems: "flex-end", borderRadius: 24, marginTop: 6 },
    input: { flex: 1, outlineWidth: 0, outlineStyle: "solid", minWidth: 0, fontSize: 16, lineHeight: 22, paddingLeft: 17, paddingRight: 6 },
    webInsets: { borderTopWidth: 12, borderBottomWidth: 12, borderColor: "transparent", paddingVertical: 0 },
    nativeInsets: { paddingVertical: 12 },
});
