// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentRef, ReactElement, RefObject, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AppState, FlatList, type LayoutRectangle, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { Text } from "@/components/Typography";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import i18n from "@/constants/i18n";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import { useVisibleMedia } from "./ChatAttachments";
import { ChatMessage, messageKey } from "@/data/chat";
import { addressedDraft, FeedFilter, schoolTimeline } from "@/data/schoolPost";
import { useChatColors } from "./ChatIdentity";
import { keyboardDismissMode } from "./ChatViewport";
import { Note } from "./SchoolControls";
import PostComposer from "./PostComposer";
import SchoolPost, { ReplyPreview } from "./SchoolPost";

type Props = {
    list: RefObject<FlatList<ChatMessage> | null>;
    posts: ChatMessage[];
    draft: string;
    replyTo?: string;
    reply?: (id?: string) => void;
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
    reply, replyTo,
}: Props & { author?: string; now: number }) {
    const editor = useRef<ComponentRef<typeof TextInput>>(null);
    const [full, setFull] = useState(false);
    const [room, setRoom] = useState<LayoutRectangle>();
    const { muted, theme, field } = useChatColors();
    const { visible, changed } = useVisibleMedia();
    const [filter, setFilter] = useState<FeedFilter>("all");
    const today = new Date(now).setHours(0, 0, 0, 0);
    const { filters, selected, shown, pastStart } = useMemo(() =>
        schoolTimeline(posts, filter, today), [posts, filter, today]);
    // Reference the latest visible version, never a saved excerpt.
    const originals = useMemo(() => reply ? new Map(posts.map(post => [post.id, post])) : undefined, [posts, reply]);
    const parent = replyTo ? originals?.get(replyTo) : undefined;

    const change = useCallback((value: string) => {
        setFull(false);
        onChange(value);
    }, [onChange]);

    // Reply uses the last committed draft. Typing in the composer should
    // not reformat the date and excerpt of every visible school post.
    const latestDraft = useRef(draft);
    useLayoutEffect(() => { latestDraft.current = draft; }, [draft]);
    const mention = useCallback((username: string, id: string) => {
        if (reply) reply(id);
        else {
            const next = addressedDraft(latestDraft.current, username);
            if (next === undefined) setFull(true);
            else if (latestDraft.current !== next) change(next);
        }
        editor.current?.focus();
    }, [change, reply]);

    const reference = reply && replyTo ? (
        <ReplyPreview parent={parent} busy={busy} cancel={() => reply()} />
    ) : undefined;

    // Measure the whole room. The list shrinks when the composer grows, so
    // using the list's height here would cause a loop on short screens.
    return (
        <View style={styles.list} onLayout={event => setRoom(event.nativeEvent.layout)}>
            <FlatList ref={list} data={shown} keyExtractor={messageKey} style={styles.list}
                onViewableItemsChanged={changed} extraData={visible}
                keyboardShouldPersistTaps="handled" keyboardDismissMode={keyboardDismissMode}
                ListHeaderComponent={filters.length > 1 ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
                        {filters.map(key => (
                            <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: key === selected }}
                                aria-pressed={key === selected} onPress={() => setFilter(key)} style={({ pressed }) => [styles.filter, {
                                    backgroundColor: key === selected || pressed ? field : "transparent",
                                }]}>
                                <Text style={{ color: key === selected ? theme.link : muted, fontWeight: "600" }}>
                                    {i18n.t("media." + key)}
                                </Text>
                            </Pressable>
                        ))}
                    </ScrollView>
                ) : undefined}
                renderItem={({ item, index }) => (
                    <>
                        {selected === "events" && (index === 0 || index === pastStart) && (
                            <Text accessibilityRole="header" style={[styles.period, { color: muted }]}>
                                {i18n.t(index === pastStart ? "school.past" : "school.upcoming")}
                            </Text>
                        )}
                        <SchoolPost item={item} visible={visible.has(messageKey(item))} now={now} busy={busy}
                            classPost={!!reply} parent={item.replyTo ? originals?.get(item.replyTo) : undefined}
                            mention={mention} remove={remove} />
                    </>
                )}
                ListEmptyComponent={failed || blocked ? undefined : (
                    <View style={styles.empty}>
                        <Ionicons aria-hidden accessible={false} color={muted} name="newspaper-outline" size={35} />
                        <Text style={{ color: muted, fontSize: 16, textAlign: "center" }}>
                            {i18n.t(reply ? "schoolPost.classEmpty" : "schoolPost.empty")}
                        </Text>
                    </View>
                )}
                ListFooterComponent={selected === "events" ? undefined : more} />
            {!blocked && (
                <PostComposer editor={editor} author={author} value={draft} onChange={change}
                    availableHeight={room?.height} availableWidth={room?.width}
                    classPost={!!reply} busy={busy} tools={tools} attached={attached} disabled={disabled || parent?.removed}
                    tray={full || reference || tray ? (
                        <>
                            {full && <Note alert>{i18n.t("schoolPost.full")}</Note>}
                            {reference}
                            {tray}
                        </>
                    ) : undefined}
                    onPost={async () => {
                        if (await publish()) { setFilter("all"); editor.current?.blur(); }
                    }} />
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    filters: { paddingHorizontal: 10, paddingVertical: 4, gap: 3 },
    period: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 4, fontSize: 15, fontWeight: "600" },
    filter: { minHeight: 44, paddingHorizontal: 15, justifyContent: "center", borderRadius: 22 },
    list: { flex: 1, minHeight: 0 },
    empty: { gap: 12, margin: 32, alignItems: "center" },
});
