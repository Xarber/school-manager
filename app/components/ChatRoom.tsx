// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, BackHandler, FlatList, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { randomUUID } from "expo-crypto";
import { useReducedMotion } from "react-native-reanimated";
import i18n from "@/constants/i18n";
import { ChatMessage, Conversation, MessagePage, activityFor, mergeMessages, readMessages, ThreadState } from "@/data/chat";
import { ApiError, messageFor, useSchoolApi } from "@/utils/useSchoolApi";
import { useSchoolAction } from "@/utils/useSchoolQuery";
import { Action, Note } from "./SchoolControls";
import { Avatar, ChatControl, ChatHeading, useChatColors } from "./ChatIdentity";
import ChatComposer from "./ChatComposer";
import { Bubble } from "./MessageBubble";
import Loading from "./Loading";

const t = (key: string) => i18n.t("chat." + key);
type Props = {
    conversation: Conversation;
    back: () => void;
    state?: ThreadState;
    update: (change: Partial<ThreadState> | null, receipt?: string) => void;
};

export default function ChatRoom({ conversation, back, state, update }: Props) {
    const { kind, target, title } = conversation;
    const api = useSchoolApi();
    const { busy, run, error, clear } = useSchoolAction();
    const { bottom } = useSafeAreaInsets();
    const { muted, line } = useChatColors();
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

    useEffect(() => {
        if (latest && AppState.currentState === "active") update(activityFor(latest));
    }, [latest, update]);

    const resetAccess = useCallback(() => {
        generation.current++;
        setMessages([]);
        setCursor(undefined);
        setBlocked(true);
        setFailure(t("unavailable"));
        update(null);
    }, [update]);

    useFocusEffect(useCallback(() => {
        const handler = BackHandler.addEventListener("hardwareBackPress", () => { back(); return true; });
        return () => handler.remove();
    }, [back]));

    useFocusEffect(useCallback(() => {
        const abort = new AbortController();
        const signal = abort.signal;
        let pending = false;
        let denied = false;
        let scan: string | undefined;
        let complete = false;
        const read = async (explicit = false) => {
            if (pending || denied || signal.aborted) return;
            const request = generation.current;
            pending = true;
            try {
                // A background tick costs one page, even in a long thread.
                // Don't assume records arrive in chronological order.
                const start = explicit ? undefined : scan;
                const page = await readMessages(after => api<MessagePage>("chat/messages",
                    { kind, target, cursor: after }, signal), start, explicit ? 3 : 1);
                if (signal.aborted || generation.current !== request) return;
                scan = page.cursor;
                setMessages(previous => mergeMessages(previous, page.messages));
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
                if (!signal.aborted) setLoading(false);
                pending = false;
            }
        };
        refresh.current = () => {
            denied = false;
            void read(true);
        };
        void read(true);
        const timer = setInterval(() => { if (AppState.currentState === "active") void read(); }, 15_000);
        const listener = AppState.addEventListener("change", stage => { if (stage === "active") void read(); });
        return () => {
            refresh.current = () => {};
            abort.abort();
            clearInterval(timer);
            listener.remove();
        };
    }, [api, kind, target, resetAccess]));

    const report = (cause: ApiError) => {
        if (![401, 403, 404].includes(cause.status)) return;
        resetAccess();
        return t("unavailable");
    };
    const previousPage = () => run(async () => {
        const request = generation.current;
        const batch = await api<MessagePage>("chat/messages", { kind, target, cursor });
        if (generation.current !== request) return;
        setMessages(current => mergeMessages(current, batch.messages));
        setCursor(batch.nextCursor || "");
    }, report);
    const send = () => run(async () => {
        const request = generation.current;
        if (!draft.trim() || blocked || loading) return;
        const id = state?.draftId || randomUUID();
        update({ draftId: id });
        const result = await api<{ message: ChatMessage }>("chat/send", { kind, target, text: draft, id });
        if (generation.current !== request) return;
        setMessages(current => mergeMessages(current, [result.message]));
        update({ draft: "", draftId: undefined, lastMessage: result.message.createdAt }, id);
        list.current?.scrollToOffset({ offset: 0, animated: !reduced });
    }, report);
    const remove = (item: ChatMessage) => run(async () => {
        const request = generation.current;
        const result = await api<{ message: ChatMessage }>("chat/remove", { kind, target, id: item.id, revision: item.revision });
        if (generation.current !== request) return;
        setMessages(current => mergeMessages(current, [result.message]));
    }, report);

    return (
        <KeyboardAvoidingView style={styles.room} behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <View style={[styles.toolbar, { borderBottomColor: line }]}>
                <ChatControl label={t("all")} icon="chevron-back" onPress={back} />
                <ChatHeading conversation={conversation} />
                <ChatControl label={i18n.t("commonActions.refresh")} icon="refresh-outline" onPress={() => {
                    clear(); refresh.current();
                }} />
            </View>
            <View style={[styles.content, { paddingBottom: bottom + 8 }]}>
                {!!(failure || error) && <Note alert>{failure || error}</Note>}
                {loading ? <View style={styles.center}><Loading /></View> : (
                    <FlatList ref={list} data={messages} inverted={messages.length > 0} keyExtractor={item => item.id}
                        style={styles.room} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
                        contentContainerStyle={messages.length ? styles.history : styles.center}
                        ListEmptyComponent={failure ? undefined : (
                            <View style={styles.empty}>
                                <Avatar title={title} kind={kind} size={60} />
                                <Text style={{ color: muted, textAlign: "center", fontSize: 16 }}>{t("empty")}</Text>
                            </View>
                        )}
                        renderItem={({ item, index }) => (
                            <Bubble item={item} group={kind !== "direct"} remove={() => remove(item)} busy={busy}
                                older={messages[index + 1]} newer={messages[index - 1]} />
                        )}
                        ListFooterComponent={cursor ? <Action label={t("older")} onPress={previousPage} busy={busy} /> : undefined} />
                )}
                {!blocked && <ChatComposer value={draft} loading={loading} busy={busy} onSend={send}
                    onChange={value => update({ draft: value, draftId: undefined })} />}
            </View>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    room: { flex: 1, minWidth: 0, minHeight: 0 },
    toolbar: { flexDirection: "row", alignItems: "center", gap: 4, padding: 5, borderBottomWidth: StyleSheet.hairlineWidth },
    content: { flex: 1, width: "100%", maxWidth: 840, alignSelf: "center", paddingHorizontal: 12, minHeight: 0 },
    history: { paddingVertical: 8 },
    empty: { maxWidth: 265, alignItems: "center", gap: 14 },
    center: { flexGrow: 1, justifyContent: "center", alignItems: "center" },
});
