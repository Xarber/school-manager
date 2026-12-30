// SPDX-License-Identifier: AGPL-3.0-only
import { memo, ReactNode, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { Text, TextInput } from "@/components/Typography";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "react-native-reanimated";
import i18n from "@/constants/i18n";
import { Conversation, InboxEntry, inboxRows, sameDay, ThreadState, threadKey } from "@/data/chat";
import { Avatar, ChatControl, useChatColors } from "./ChatIdentity";
import { keyboardDismissMode } from "./ChatViewport";

const t = (key: string) => i18n.t("chat." + key);

function activityTime(time: number) {
    const date = new Date(time);
    return sameDay(time, Date.now()) ? date.toLocaleTimeString(i18n.locale, { timeStyle: "short" })
        : date.toLocaleDateString(i18n.locale, { day: "numeric", month: "short" });
}

type RowProps = {
    item: InboxEntry;
    active: boolean;
    state?: ThreadState;
    open: (item: Conversation) => void;
};

const ConversationRow = memo(function ConversationRow({ item, state, active, open }: RowProps) {
    const { theme, field, line, muted } = useChatColors();
    const reduced = useReducedMotion();
    const media = state?.attachments;
    const excerpt = state?.draft.trim() || media?.title || (media?.files.length ? i18n.t("media.file") : "");
    const draft = !item.unavailable && Array.from(excerpt ?? "").slice(0, 100).join("");
    const subtitle = item.unavailable ? t("notLinked") : t(item.kind);
    const preview = !item.unavailable && state?.preview;
    const prefix = preview && !preview.removed && (preview.mine ? t("you")
        : item.kind !== "direct" && preview.username && "@" + preview.username);
    return (
        <Pressable accessibilityRole="button" disabled={item.unavailable}
            accessibilityState={{ disabled: item.unavailable, selected: active }} aria-pressed={active}
            onPress={() => open(item)} style={({ pressed }) => [styles.row, {
                backgroundColor: pressed || active ? field : "transparent",
                transform: [{ scale: pressed && !reduced ? .99 : 1 }],
            }]}>
            <Avatar title={item.title} kind={item.kind} />
            <View style={[styles.summary, { borderBottomColor: line }]}>
                <View style={styles.heading}>
                    <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>{item.title}</Text>
                    {state?.lastMessage && !item.unavailable ? (
                        <Text style={{ color: muted, fontSize: 13 }}>{activityTime(state.lastMessage)}</Text>
                    ) : null}
                </View>
                <Text numberOfLines={1} style={{ color: muted, fontSize: 15 }}>
                    {draft ? <>
                        <Text style={{ color: theme.link, fontWeight: "600" }}>{t("draft")} · </Text>
                        {draft}
                    </> : preview ? <>
                        {prefix ? <Text style={{ fontWeight: "600" }}>{prefix} · </Text> : null}
                        {preview.removed ? t("removed") : preview.text || i18n.t("media." +
                            (["audio", "video", "image"].includes(preview.mediaKind ?? "") ? preview.mediaKind : "file"))}
                    </> : subtitle}
                </Text>
            </View>
        </Pressable>
    );
});

type Props = {
    rooms: InboxEntry[];
    selected?: Conversation;
    open: (item: Conversation) => void;
    activity: ReadonlyMap<string, ThreadState>;
    search: string;
    onSearch: (text: string) => void;
    imported: boolean;
    importFriends: () => void;
    refreshing: boolean;
    pending: boolean;
    status: ReactNode;
};

export default function ChatInbox({ rooms, activity, search, onSearch, open, selected,
    imported, importFriends, refreshing, pending, status }: Props) {
    const { bottom } = useSafeAreaInsets();
    const { theme, field, muted } = useChatColors();
    const [explain, setExplain] = useState(false);
    const [focused, setFocused] = useState(false);
    const entries = useMemo(() => inboxRows(rooms, activity, search), [rooms, activity, search]);
    const filter = search.trim().length > 0;
    return (
        <View style={styles.list}>
            <View style={styles.tools}>
                <View style={[styles.search, { backgroundColor: field }, focused && { outlineColor: theme.link, outlineWidth: 2, outlineStyle: "solid" }]}>
                    <Ionicons aria-hidden accessible={false} color={muted} name="search" size={19} />
                    <TextInput value={search} onChangeText={onSearch} autoCorrect={false} autoCapitalize="none"
                        accessibilityLabel={t("search")} accessibilityHint={t("find")}
                        placeholder={t("search")} placeholderTextColor={muted}
                        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                        returnKeyType="search" style={[styles.input, { color: theme.text }]} />
                    {!!search && <ChatControl label={t("clear")} icon="close-circle" onPress={() => onSearch("")} />}
                </View>
                {imported && <ChatControl label={t("refresh")} icon="refresh-outline" busy={refreshing} onPress={importFriends} />}
            </View>
            <FlatList keyboardShouldPersistTaps="handled" keyboardDismissMode={keyboardDismissMode}
                data={entries} keyExtractor={threadKey} contentContainerStyle={{ paddingBottom: bottom + 12 }}
                ListHeaderComponent={<>
                    {!imported && (
                        <View style={styles.importRow}>
                            <Pressable accessibilityRole="button" accessibilityLabel={t("import")} accessibilityHint={t("about")}
                                style={({ pressed }) => [styles.import, { opacity: pressed ? .65 : 1 }]} onPress={importFriends}>
                                <View style={[styles.add, { backgroundColor: field }]}>
                                    <Ionicons aria-hidden accessible={false} color={theme.link} name="person-add-outline" size={21} />
                                </View>
                                <Text style={[styles.name, { color: theme.link }]}>{t("import")}</Text>
                            </Pressable>
                            <ChatControl label={t("friends")} icon="information-circle-outline" onPress={() => setExplain(!explain)} />
                        </View>
                    )}
                    {explain && !imported && <Text style={[styles.hint, { color: muted }]}>{t("about")}</Text>}
                    {status}
                </>}
                renderItem={({ item }) => (
                    <ConversationRow item={item} state={activity.get(threadKey(item))} open={open}
                        active={!!selected && threadKey(selected) === threadKey(item)} />
                )}
                ListEmptyComponent={pending ? undefined : (
                    <View style={styles.empty}>
                        <Ionicons aria-hidden accessible={false} name={filter ? "search" : "chatbubbles-outline"}
                            size={32} color={muted} />
                        <Text style={[styles.hint, { color: muted }]}>{t(filter ? "noResults" : "start")}</Text>
                    </View>
                )} />
        </View>
    );
}

const styles = StyleSheet.create({
    list: { flex: 1, minHeight: 0 },
    tools: { flexDirection: "row", alignItems: "center", gap: 5, marginHorizontal: 14, marginVertical: 11 },
    search: { flexDirection: "row", gap: 9, flex: 1, alignItems: "center", paddingLeft: 13, borderRadius: 23 },
    input: { flex: 1, outlineWidth: 0, outlineStyle: "solid", minHeight: 46, minWidth: 0, fontSize: 16, paddingVertical: 8, paddingRight: 8 },
    importRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14 },
    import: { flexDirection: "row", alignItems: "center", flex: 1, gap: 12, paddingVertical: 9 },
    add: { alignItems: "center", justifyContent: "center", borderRadius: 24, width: 48, height: 48 },
    hint: { textAlign: "center", fontSize: 15, lineHeight: 21, paddingHorizontal: 20, paddingVertical: 8 },
    row: { flexDirection: "row", gap: 12, paddingLeft: 14, alignItems: "center" },
    summary: { flex: 1, minWidth: 0, paddingVertical: 15, paddingRight: 16, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth },
    heading: { flexDirection: "row", alignItems: "baseline", gap: 8 },
    name: { fontWeight: "600", fontSize: 17, flex: 1, minWidth: 0 },
    empty: { alignItems: "center", paddingTop: 44, gap: 4 },
});
