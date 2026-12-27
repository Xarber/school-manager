// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentRef, ReactElement, RefObject, useCallback, useRef, useState } from "react";
import { AppState, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import i18n from "@/constants/i18n";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import { useVisibleMedia } from "./ChatAttachments";
import { ChatMessage, messageKey } from "@/data/chat";
import { addressedDraft } from "@/data/schoolPost";
import { useChatColors } from "./ChatIdentity";
import { keyboardDismissMode } from "./ChatViewport";
import { Note } from "./SchoolControls";
import PostComposer from "./PostComposer";
import SchoolPost from "./SchoolPost";

type Props = {
    list: RefObject<FlatList<ChatMessage> | null>;
    posts: ChatMessage[];
    draft: string;
    onChange: (value: string) => void;
    publish: () => Promise<boolean | undefined>;
    remove: (item: ChatMessage) => void;
    tools?: ReactElement;
    tray?: ReactElement;
    attached?: boolean;
    disabled?: boolean;
    more?: ReactElement;
    busy: boolean;
    blocked: boolean;
    failed: boolean;
};

export default function SchoolFeed(props: Props) {
    const { data: user } = useUserData();
    const { data: account } = useAccountData();
    const author = user.userid === account.userid ? user.userInfo?.username : undefined;
    const [now, setNow] = useState(Date.now);

    // Refresh relative dates together, without fetching the school again.
    useFocusEffect(useCallback(() => {
        const tick = () => { if (AppState.currentState === "active") setNow(Date.now()); };
        tick();
        const timer = setInterval(tick, 60_000);
        const listener = AppState.addEventListener("change", tick);
        return () => { listener.remove(); clearInterval(timer); };
    }, []));

    return <SchoolTimeline {...props} author={author} now={now} />;
}

// Keep the clock and account outside the list. The isolated device check
// can exercise the same reply action without loading a real school.
export function SchoolTimeline({
    list, posts, draft, onChange, publish, remove, more, busy, blocked, failed, author, now, tools, tray, attached, disabled,
}: Props & { author?: string; now: number }) {
    const editor = useRef<ComponentRef<typeof TextInput>>(null);
    const [full, setFull] = useState(false);
    const [availableHeight, setAvailableHeight] = useState<number>();
    const { muted, theme, field } = useChatColors();
    const { visible, changed } = useVisibleMedia();
    const [filter, setFilter] = useState("all");
    const filters = ["all"];
    if (posts.some(post => post.announcement)) filters.push("notices");
    if (posts.some(post => post.event)) filters.push("events");
    const selected = filters.includes(filter) ? filter : "all";
    const shown = selected === "all" ? posts
        : posts.filter(post => selected === "events" ? post.event : post.announcement);
    if (selected === "events") shown.sort((a, b) => Date.parse(a.event!.date) - Date.parse(b.event!.date));

    const change = (value: string) => {
        setFull(false);
        onChange(value);
    };
    const mention = (username: string) => {
        list.current?.scrollToOffset({ offset: 0, animated: false });
        const next = addressedDraft(draft, username);
        if (next === undefined) setFull(true);
        else if (draft !== next) change(next);
        editor.current?.focus();
    };

    return (
        <FlatList ref={list} data={shown} keyExtractor={messageKey} style={styles.list}
            onViewableItemsChanged={changed} extraData={visible}
            onLayout={event => setAvailableHeight(event.nativeEvent.layout.height)}
            keyboardShouldPersistTaps="handled" keyboardDismissMode={keyboardDismissMode}
            ListHeaderComponent={blocked ? undefined : (
                <View>
                    <PostComposer editor={editor} author={author} value={draft} onChange={change} availableHeight={availableHeight}
                        busy={busy} tools={tools} tray={tray} attached={attached} disabled={disabled}
                        onPost={async () => {
                            if (await publish()) { setFilter("all"); editor.current?.blur(); }
                        }} />
                    {filters.length > 1 && (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
                            {filters.map(key => (
                                <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: key === selected }}
                                    onPress={() => setFilter(key)} style={({ pressed }) => [styles.filter, {
                                        backgroundColor: key === selected || pressed ? field : "transparent",
                                    }]}>
                                    <Text style={{ color: key === selected ? theme.link : muted, fontWeight: "600" }}>
                                        {i18n.t("media." + key)}
                                    </Text>
                                </Pressable>
                            ))}
                        </ScrollView>
                    )}
                    {full && <Note alert>{i18n.t("schoolPost.full")}</Note>}
                </View>
            )}
            renderItem={({ item }) => <SchoolPost item={item} visible={visible.has(messageKey(item))} now={now} busy={busy}
                mention={mention} remove={() => remove(item)} />}
            ListEmptyComponent={failed || blocked ? undefined : (
                <View style={styles.empty}>
                    <Ionicons aria-hidden accessible={false} color={muted} name="newspaper-outline" size={35} />
                    <Text style={{ color: muted, fontSize: 16, textAlign: "center" }}>{i18n.t("schoolPost.empty")}</Text>
                </View>
            )}
            ListFooterComponent={selected === "events" ? undefined : more} />
    );
}

const styles = StyleSheet.create({
    filters: { paddingHorizontal: 13, paddingTop: 7, gap: 3 },
    filter: { minHeight: 44, paddingHorizontal: 15, justifyContent: "center", borderRadius: 22 },
    list: { flex: 1, minHeight: 0 },
    empty: { gap: 12, margin: 32, alignItems: "center" },
});
