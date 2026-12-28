// SPDX-License-Identifier: AGPL-3.0-only
import { memo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import i18n from "@/constants/i18n";
import { ChatMessage, grouped, sameDay } from "@/data/chat";
import { addDays } from "@/utils/schoolDates";
import { Avatar, useChatColors } from "./ChatIdentity";
import ChatAttachments from "./ChatAttachments";
import { ConfirmAction } from "./SchoolControls";

const t = (key: string) => i18n.t("chat." + key);
const appear = FadeIn.duration(120).reduceMotion(ReduceMotion.System);

function dayLabel(time: number) {
    const now = new Date();
    if (sameDay(time, now.getTime())) return i18n.t("agenda.today");
    if (sameDay(time, addDays(now, -1).getTime())) return t("yesterday");
    return new Date(time).toLocaleDateString(i18n.locale, { dateStyle: "long" });
}

type Props = {
    item: ChatMessage;
    older?: ChatMessage;
    newer?: ChatMessage;
    group: boolean;
    remove: (item: ChatMessage) => void;
    busy: boolean;
    visible?: boolean;
};

// Use chronological neighbours here so the inverted live list and
// the read-only, oldest-first sample render the same groups.
export const Bubble = memo(function Bubble({ item, older, newer, group, remove, busy, visible = true }: Props) {
    const { theme, field, muted } = useChatColors();
    const [expanded, setExpanded] = useState(false);
    const first = !grouped(item, older);
    const last = !grouped(item, newer);
    const attached = !!item.media?.length && !item.removed;
    const incoming = !item.mine;
    const outgoing = item.mine && !item.removed;
    const author = incoming && !item.removed && group && item.username;
    const color = outgoing ? "#fff" : theme.text;
    const detail = outgoing ? "#fff" : muted;
    const time = new Date(item.createdAt).toLocaleTimeString(i18n.locale, { timeStyle: "short" });
    const date = !older || !sameDay(older.createdAt, item.createdAt);
    const corners = item.mine
        ? { borderTopRightRadius: first ? 19 : 6, borderBottomRightRadius: last ? 16 : 6 }
        : { borderTopLeftRadius: first ? 19 : 6, borderBottomLeftRadius: last ? 16 : 6 };
    const toggle = () => setExpanded(open => !open);

    return (
        <View>
            {date && <Text style={[styles.day, { color: muted }]}>{dayLabel(item.createdAt)}</Text>}
            <View style={[styles.line, { marginTop: first ? 9 : 2, justifyContent: item.mine ? "flex-end" : "flex-start" }]}>
                {incoming && group && (
                    <View style={styles.gutter}>
                        {last && author && <Avatar title={author} size={28} />}
                    </View>
                )}
                <View style={[styles.bubble, corners, attached && styles.album, { backgroundColor: outgoing ? theme.primary : field }]}>
                    {first && author && (
                        <Text numberOfLines={1} style={[styles.author, { color: theme.link }]}>@{author}</Text>
                    )}
                    {attached && <ChatAttachments item={item} visible={visible} />}
                    <View style={[styles.body, attached && !item.text && { justifyContent: "flex-end" }, !last && styles.continued]}>
                        {(!!item.text || !!item.removed) && <Text selectable style={[styles.message, { color: item.removed ? muted : color, flexShrink: last ? 0 : 1 },
                            item.removed && styles.removed]}>
                            {item.removed ? t("removed") : item.text}
                        </Text>}
                        {item.canRemove ? (
                            <Pressable accessibilityRole="button" onPress={toggle}
                                accessibilityLabel={t("options") + " · " + time} aria-expanded={expanded}
                                accessibilityState={{ expanded }} hitSlop={8} style={styles.options}>
                                {last && <Text style={[styles.time, { color: detail }]}>{time}</Text>}
                                <Ionicons aria-hidden accessible={false} color={detail} size={14} name="ellipsis-horizontal" />
                            </Pressable>
                        ) : last && <Text style={[styles.time, { color: detail }]}>{time}</Text>}
                    </View>
                </View>
            </View>
            {expanded && item.canRemove && (
                <Animated.View entering={appear} style={[styles.confirm, { alignSelf: item.mine ? "flex-end" : "flex-start" }]}>
                    <ConfirmAction label={t("remove")} prompt={t("confirm")}
                        danger disabled={busy} icon="trash-outline" onPress={() => remove(item)} />
                </Animated.View>
            )}
        </View>
    );
});

const styles = StyleSheet.create({
    day: { fontWeight: "600", textAlign: "center", fontSize: 13, marginTop: 16, marginBottom: 5 },
    line: { flexDirection: "row", alignItems: "flex-end" },
    gutter: { width: 35, paddingBottom: 1 },
    album: { width: "85%", maxWidth: 360, paddingHorizontal: 8, paddingTop: 2 },
    bubble: { maxWidth: "86%", flexShrink: 1, minWidth: 0, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 19 },
    author: { fontSize: 13, fontWeight: "700", marginBottom: 2 },
    body: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", columnGap: 9, rowGap: 2 },
    continued: { flexWrap: "nowrap", columnGap: 3 },
    message: { fontSize: 16, lineHeight: 22, maxWidth: "100%" },
    removed: { fontStyle: "italic", fontSize: 15 },
    time: { fontSize: 12, lineHeight: 18, marginLeft: "auto", fontVariant: ["tabular-nums"] },
    options: { marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 5, minHeight: 24, minWidth: 24, justifyContent: "flex-end" },
    confirm: { maxWidth: 390, paddingVertical: 6 },
});
