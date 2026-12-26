import Loading from "@/components/Loading";
import { useCallback, useRef, useState } from "react";
import { AppState, FlatList, KeyboardAvoidingView, Platform, Pressable, Text, View } from "react-native";
import { Stack, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { randomUUID } from "expo-crypto";
import { Action, ConfirmAction, Field, Note, Row } from "@/components/SchoolControls";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import { ChatMessage, Conversation, mergeMessages } from "@/data/chat";
import { ApiError, messageFor, useSchoolApi } from "@/utils/useSchoolApi";
import { useSchoolAction } from "@/utils/useSchoolQuery";

const t = (key: string) => i18n.t("chat." + key);
type Batch = { messages: ChatMessage[]; nextCursor?: string };

export function Bubble({ item, remove, busy }: { item: ChatMessage; remove: () => void; busy: boolean }) {
    const theme = useTheme();
    const [expanded, setExpanded] = useState(false);
    const color = item.mine ? "#fff" : theme.text;
    const timestamp = new Date(item.createdAt).toLocaleString(i18n.locale, { dateStyle: "short", timeStyle: "short" });
    return (
        <View style={{ maxWidth: "89%", alignSelf: item.mine ? "flex-end" : "flex-start", gap: 4, marginVertical: 5 }}>
            <View style={{ gap: 5, padding: 14, borderRadius: 18, backgroundColor: item.mine ? "#1556a5" : theme.card }}>
                {!item.removed && !item.mine && <Text style={{ color, fontWeight: "600" }}>@{item.username}</Text>}
                <Text selectable style={{ color, fontSize: 16, lineHeight: 22 }}>
                    {item.removed ? t("removed") : item.text}
                </Text>
                <Pressable disabled={!item.canRemove} accessibilityRole={item.canRemove ? "button" : "text"}
                    onPress={() => setExpanded(open => !open)}
                    accessibilityLabel={item.canRemove ? timestamp + " · " + t("options") : undefined}
                    aria-expanded={item.canRemove ? expanded : undefined}
                    accessibilityState={item.canRemove ? { expanded } : undefined}
                    style={{ alignSelf: "flex-end", justifyContent: "center", minHeight: item.canRemove ? 48 : 24 }}>
                    <Text style={{ color, fontSize: 13 }}>
                        {timestamp}
                        {item.canRemove && "  •••"}
                    </Text>
                </Pressable>
            </View>
            {expanded && item.canRemove && <ConfirmAction label={t("remove")} prompt={t("confirm")}
                danger disabled={busy} icon="trash-outline" onPress={remove} />}
        </View>
    );
}

export default function ChatRoom({ conversation, back }: { conversation: Conversation; back: () => void }) {
    const { kind, target, title } = conversation;
    const api = useSchoolApi();
    const { busy, run, error, clear } = useSchoolAction();
    const { bottom, left, right } = useSafeAreaInsets();
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [cursor, setCursor] = useState<string>();
    const [loading, setLoading] = useState(true);
    const [failure, setFailure] = useState("");
    const [blocked, setBlocked] = useState(false);
    const [draft, setDraft] = useState("");
    const draftId = useRef("");
    const refresh = useRef<() => void>(() => {});
    const generation = useRef(0);

    const resetAccess = useCallback(() => {
        generation.current++;
        setMessages([]);
        setCursor(undefined);
        setBlocked(true);
        setFailure(t("unavailable"));
    }, []);

    useFocusEffect(useCallback(() => {
        const abort = new AbortController();
        const signal = abort.signal;
        let pending = false;
        let denied = false;
        const read = async () => {
            if (pending || denied || signal.aborted) return;
            const request = generation.current;
            pending = true;
            try {
                const page = await api<Batch>("chat/messages", { kind, target }, signal);
                if (signal.aborted || generation.current !== request) return;
                setMessages(previous => mergeMessages(previous, page.messages));
                setCursor(previous => previous ?? (page.nextCursor || ""));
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
            void read();
        };
        void read();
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
        const batch = await api<Batch>("chat/messages", { kind, target, cursor });
        if (generation.current !== request) return;
        setMessages(current => mergeMessages(current, batch.messages));
        setCursor(batch.nextCursor || "");
    }, report);
    const send = () => run(async () => {
        const request = generation.current;
        if (!draft.trim() || blocked) return;
        draftId.current ||= randomUUID();
        const result = await api<{ message: ChatMessage }>("chat/send", { kind, target, text: draft, id: draftId.current });
        if (generation.current !== request) return;
        setMessages(current => mergeMessages(current, [result.message]));
        setDraft("");
        draftId.current = "";
    }, report);
    const remove = (item: ChatMessage) => run(async () => {
        const request = generation.current;
        const result = await api<{ message: ChatMessage }>("chat/remove", { kind, target, id: item.id, revision: item.revision });
        if (generation.current !== request) return;
        setMessages(current => mergeMessages(current, [result.message]));
    }, report);

    return (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <Stack.Screen options={{ title }} />
            <View style={{ flex: 1, width: "100%", maxWidth: 840, alignSelf: "center", gap: 8,
                paddingLeft: left + 14, paddingRight: right + 14, paddingBottom: bottom + 12 }}>
                <Row>
                    <Action label={t("all")} icon="chevron-back-outline" onPress={back} />
                    <Action label={i18n.t("commonActions.refresh")} icon="refresh-outline" onPress={() => {
                        clear(); refresh.current();
                    }} />
                </Row>
                {!!(failure || error) && <Note alert>{failure || error}</Note>}
                {loading ? <Loading /> : (
                    <FlatList data={messages} inverted={messages.length > 0} keyExtractor={item => item.id}
                        style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
                        ListEmptyComponent={failure ? undefined : <Note>{t("empty")}</Note>}
                        renderItem={({ item }) => <Bubble item={item} remove={() => remove(item)} busy={busy} />}
                        ListFooterComponent={cursor ? <Action label={t("older")} onPress={previousPage} busy={busy} /> : undefined} />
                )}
                {!blocked && (
                    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
                        <View style={{ flex: 1 }}>
                            <Field label={t("message")} multiline value={draft} maxLength={4000} editable={!busy}
                                onChangeText={value => { setDraft(value); draftId.current = ""; }}
                                style={{ minHeight: 48, maxHeight: 130 }} />
                        </View>
                        <Action label={i18n.t("commonActions.send")} icon="send-outline" primary busy={busy}
                            onPress={send} disabled={!draft.trim() || loading} />
                    </View>
                )}
            </View>
        </KeyboardAvoidingView>
    );
}
