// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, BackHandler, FlatList, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { randomUUID } from "expo-crypto";
import { useReducedMotion } from "react-native-reanimated";
import i18n from "@/constants/i18n";
import { ChatMessage, Conversation, MessagePage, activityFor, mergeMessages, messageKey, readMessages, Sharing, ThreadChange, ThreadState } from "@/data/chat";
import type { SchoolEvent } from "@/data/school";
import { publicationBody, updateTimeline } from "@/data/chatMedia";
import { ApiError, messageFor, useSchoolApi } from "@/utils/useSchoolApi";
import { useSchoolAction } from "@/utils/useSchoolQuery";
import { Action, Note } from "./SchoolControls";
import { Avatar, ChatHeader, useChatColors } from "./ChatIdentity";
import ChatComposer from "./ChatComposer";
import { LoadMedia, MediaContext, useVisibleMedia } from "./ChatAttachments";
import { useMediaComposer } from "./MediaComposer";
import ChatViewport, { keyboardDismissMode } from "./ChatViewport";
import SchoolFeed from "./SchoolFeed";
import { Bubble } from "./MessageBubble";
import Loading from "./Loading";

const t = (key: string) => i18n.t("chat." + key);
type Props = {
    conversation: Conversation;
    back: () => void;
    backLabel: string;
    state?: ThreadState;
    update: (change: ThreadChange, receipt?: string) => void;
};

export default function ChatRoom({ conversation, back, backLabel, state, update }: Props) {
    const { kind, target, title } = conversation;
    const feed = kind === "school";
    const api = useSchoolApi();
    const download = useSchoolApi("xcenter", "binary");
    const { visible, changed } = useVisibleMedia();
    const [active, setActive] = useState(false);
    const [checked, setChecked] = useState(false);
    const [sharing, setSharing] = useState<Sharing>();
    const { busy, run, error, clear } = useSchoolAction();
    const { muted } = useChatColors();
    const reduced = useReducedMotion();
    const list = useRef<FlatList<ChatMessage>>(null);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [cursor, setCursor] = useState<string>();
    const [loading, setLoading] = useState(true);
    const [failure, setFailure] = useState("");
    const [blocked, setBlocked] = useState(false);
    const draft = state?.draft ?? "";
    const refresh = useRef<() => void>(() => {});
    const generation = useRef(0);
    const latest = messages[0];
    const media = useMediaComposer(sharing, feed, busy, state?.attachments, attachments => {
        clear();
        update({ draftId: undefined, attachments });
    });
    const { reset: resetMedia, stop: stopRecording } = media;

    useEffect(() => {
        if (active && checked && latest?.createdAt && AppState.currentState === "active") update(activityFor(latest));
    }, [active, checked, latest, update]);

    const resetAccess = useCallback(() => {
        generation.current++;
        setChecked(false);
        setMessages([]);
        setCursor(undefined);
        setBlocked(true);
        setSharing(undefined);
        void stopRecording(false);
        resetMedia();
        setFailure(t("unavailable"));
        update(null);
    }, [update, resetMedia, stopRecording]);

    const loadMedia = useCallback<LoadMedia>(async (id, event, index, signal) => {
        try {
            return await download<ArrayBuffer>("chat/attachment", { kind, target, id, index, event }, signal);
        } catch (cause) {
            if (!signal.aborted && cause instanceof ApiError && [401, 403].includes(cause.status)) resetAccess();
            throw cause;
        }
    }, [download, kind, target, resetAccess]);
    const mediaAccess = useMemo(() => ({ active: active && checked, load: loadMedia }), [active, checked, loadMedia]);

    useFocusEffect(useCallback(() => {
        const handler = BackHandler.addEventListener("hardwareBackPress", () => { back(); return true; });
        return () => handler.remove();
    }, [back]));

    useFocusEffect(useCallback(() => {
        let pending: AbortController | undefined;
        let denied = false;
        let scan: string | undefined;
        let complete = false;
        let calendarRead = 0;
        const read = async (explicit = false) => {
            if (pending || denied || AppState.currentState !== "active") return;
            pending = new AbortController();
            const { signal } = pending;
            const request = generation.current;
            try {
                // A background tick costs one page, even in a long thread.
                // Don't assume records arrive in chronological order.
                const start = explicit ? undefined : scan;
                let events: ChatMessage[] | undefined;
                let permissions: Sharing | undefined;
                const page = await readMessages(async after => {
                    const includeEvents = feed && !after && (explicit || Date.now() - calendarRead >= 60_000);
                    const batch = await api<MessagePage>("chat/messages", { kind, target, cursor: after, includeEvents }, signal);
                    permissions = batch.sharing;
                    if (includeEvents) {
                        events = batch.events;
                        // A previous deployment has the calendar but no rich posts.
                        if (!permissions && !events) {
                            const result = await api<{ data: SchoolEvent[] }>("schools/events", { schoolId: target }, signal);
                            events = result.data.map(item => ({
                                id: item.id, revision: item._revision, createdAt: 0, mine: false, canRemove: false,
                                event: { title: item.title, date: item.date, location: item.location }, text: item.description,
                            }));
                        }
                    }
                    return batch;
                }, start, explicit ? 3 : 1);
                if (signal.aborted || generation.current !== request) return;
                scan = page.cursor;
                if (events) {
                    calendarRead = Date.now();
                    update({ calendar: events });
                }
                if (AppState.currentState === "active") setChecked(true);
                setSharing(previous => previous?.canPublish === permissions?.canPublish &&
                    previous?.maxBytes === permissions?.maxBytes && previous?.maxFiles === permissions?.maxFiles
                    ? previous : permissions);
                setMessages(previous => updateTimeline(previous, page.messages, events));
                // Once we have covered the history, subsequent polling
                // passes need no extra action at the top of the list.
                if (!page.cursor) complete = true;
                setCursor(previous => complete ? undefined
                    : previous === undefined || previous === start ? page.cursor : previous);
                setFailure("");
                setBlocked(false);
            } catch (cause) {
                if (signal.aborted || generation.current !== request) return;
                if (cause instanceof ApiError && [401, 403, 404].includes(cause.status)) {
                    denied = true;
                    resetAccess();
                } else setFailure(messageFor(cause));
            } finally {
                if (!signal.aborted) {
                    setLoading(false);
                    pending = undefined;
                }
            }
        };
        refresh.current = () => {
            denied = false;
            void read(true);
        };
        void read(true);
        const timer = setInterval(() => void read(), 15_000);
        // One subscription for the entire room. Unmount every private media
        // preview when the app is backgrounded or the route loses focus.
        const hide = () => {
            pending?.abort();
            pending = undefined;
            setChecked(false);
            setActive(false);
        };
        setActive(AppState.currentState === "active");
        const listener = AppState.addEventListener("change", stage => {
            if (stage !== "active") return hide();
            setActive(true);
            void read(true);
        });
        return () => {
            hide();
            refresh.current = () => {};
            clearInterval(timer);
            listener.remove();
        };
    }, [api, kind, target, feed, resetAccess, update]));

    const report = useCallback((cause: ApiError) => {
        if (cause.code === "MEDIA_TYPE") return i18n.t("media.invalid");
        if (cause.code === "MEDIA_SIZE" || cause.status === 413) return i18n.t("media.size");
        if (cause.code === "UPLOADS_DISABLED") return i18n.t("media.unavailable");
        if (cause.status === 429) return i18n.t("media.wait");
        if (cause.status === 409) { refresh.current(); return i18n.t("media.conflict"); }
        if (![401, 403, 404].includes(cause.status)) return;
        resetAccess();
        return t("unavailable");
    }, [resetAccess]);
    const previousPage = () => run(async () => {
        const request = generation.current;
        const batch = await api<MessagePage>("chat/messages", { kind, target, cursor });
        if (generation.current !== request) return;
        setMessages(current => mergeMessages(current, batch.messages));
        setCursor(batch.nextCursor || "");
    }, report);
    const send = () => run(async () => {
        const request = generation.current;
        if (!media.ready || (!draft.trim() && !media.hasContent) || blocked || loading) return;
        const id = state?.draftId || randomUUID();
        update({ draftId: id });
        const rich = media.type !== "message" || media.files.length > 0;
        const result = rich
            ? await api<{ message: ChatMessage }>("chat/publish",
                publicationBody(conversation, id, draft, media.type, media.files, media.event))
            : await api<{ message: ChatMessage }>("chat/send", { kind, target, text: draft, id });
        if (generation.current !== request) return;
        if (result.message.event) generation.current++;
        resetMedia();
        setMessages(current => mergeMessages(current, [result.message]));
        update({
            draft: "", draftId: undefined, attachments: undefined,
            lastMessage: result.message.createdAt, lastEvent: result.message.event ? result.message.id : undefined,
        }, id);
        list.current?.scrollToOffset({ offset: 0, animated: !reduced });
        return true;
    }, report);
    const remove = useCallback((item: ChatMessage) => run(async () => {
        const request = generation.current;
        if (item.event) {
            await api("schools/event", { schoolId: target, id: item.id, revision: item.revision, remove: true });
            if (generation.current !== request) return;
            generation.current++;
            update({ withdrawnEvent: item.id });
            setMessages(current => current.filter(entry => messageKey(entry) !== messageKey(item)));
            return;
        }
        const result = await api<{ message: ChatMessage }>("chat/remove", { kind, target, id: item.id, revision: item.revision });
        if (generation.current !== request) return;
        setMessages(current => mergeMessages(current, [result.message]));
    }, report), [run, api, kind, target, report, update]);

    const change = useCallback((value: string) => update({ draft: value, draftId: undefined }), [update]);
    const more = cursor ? <Action label={feed ? i18n.t("schoolPost.morePosts") : t("older")}
        onPress={previousPage} busy={busy} /> : undefined;

    return (
        <MediaContext.Provider value={mediaAccess}>
            <ChatViewport>
                <ChatHeader conversation={conversation} back={back} backLabel={backLabel} refresh={() => {
                    clear();
                    refresh.current();
                }} />
                <View style={[styles.content, feed && styles.feed]}>
                    {!!(failure || error) && <Note alert>{failure || error}</Note>}
                    {loading ? <View style={styles.center}><Loading /></View> : feed ? (
                        <SchoolFeed list={list} posts={messages} draft={draft} onChange={change} publish={send}
                            tools={media.button} tray={media.tray} attached={media.hasContent} disabled={!media.ready}
                            remove={remove} more={more} busy={busy} blocked={blocked} failed={!!failure} />
                    ) : (
                        <FlatList ref={list} data={messages} inverted={messages.length > 0} keyExtractor={item => item.id}
                            onViewableItemsChanged={changed} extraData={visible}
                            style={styles.room} keyboardShouldPersistTaps="handled" keyboardDismissMode={keyboardDismissMode}
                            contentContainerStyle={messages.length ? styles.history : styles.center}
                            ListEmptyComponent={failure ? undefined : (
                                <View style={styles.empty}>
                                    <Avatar title={title} kind={kind} size={60} />
                                    <Text style={{ color: muted, textAlign: "center", fontSize: 16 }}>{t("empty")}</Text>
                                </View>
                            )}
                            renderItem={({ item, index }) => (
                                <Bubble item={item} visible={visible.has(item.id)} group={kind !== "direct"} remove={remove} busy={busy}
                                    older={messages[index + 1]} newer={messages[index - 1]} />
                            )}
                            ListFooterComponent={more} />
                    )}
                    {!feed && !blocked && (
                        <>
                            {media.tray}
                            <ChatComposer value={draft} loading={loading || !media.ready} busy={busy} onSend={send}
                                onChange={change} tools={media.button} attached={media.hasContent} />
                        </>
                    )}
                </View>
            </ChatViewport>
        </MediaContext.Provider>
    );
}

const styles = StyleSheet.create({
    room: { flex: 1, minWidth: 0, minHeight: 0 },
    content: { flex: 1, width: "100%", maxWidth: 840, alignSelf: "center", paddingHorizontal: 12, minHeight: 0 },
    feed: { maxWidth: 680, paddingHorizontal: 0 },
    history: { paddingVertical: 8 },
    empty: { maxWidth: 265, alignItems: "center", gap: 14 },
    center: { flexGrow: 1, justifyContent: "center", alignItems: "center" },
});
