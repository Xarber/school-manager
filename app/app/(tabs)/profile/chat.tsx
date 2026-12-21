import { apiFetch } from "@/utils/apiFetch";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Stack } from "expo-router";
import * as Crypto from "expo-crypto";
import { useTheme } from "@/constants/useThemes";
import createStyling from "@/constants/styling";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import DashboardItem from "@/components/dashboardItem";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Friend = { username: string; sub?: string };
type Thread = { kind: "direct" | "class"; target: string; title: string };
type Message = { id: string; username: string; text: string; createdAt: number; mine: boolean };

export default function ChatPage() {
    const { data } = useAccountData();
    return <ChatSession key={data.token} />;
}

function ChatSession() {
    const theme = useTheme();
    const style = createStyling.createCommonStyles(theme);
    const network = useNetworkContext();
    const account = useAccountData();
    const user = useUserData();
    const bottom = useSafeAreaInsets().bottom;
    const [friends, setFriends] = useState<Friend[]>([]);
    const [thread, setThread] = useState<Thread>();
    const [messages, setMessages] = useState<Message[]>([]);
    const [cursor, setCursor] = useState<string>();
    const [draft, setDraft] = useState("");
    const [pendingId, setPendingId] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const request = useCallback(async (path: string, body?: object, signal?: AbortSignal) => {
        if (!network.serverPath || !account.data.token) throw new Error("Connect to School Manager first.");
        const response = await apiFetch(network.serverPath + path, {
            method: body ? "POST" : "GET",
            signal,
            headers: { Authorization: "Bearer " + account.data.token, "Content-Type": "application/json" },
            ...(body ? { body: JSON.stringify(body) } : {}),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "Request failed.");
        return result;
    }, [network.serverPath, account.data.token]);

    const refreshFriends = useCallback(async (signal?: AbortSignal) => {
        try {
            const result = await request("/api/account/xcenter/friends", undefined, signal);
            if (signal?.aborted) return;
            setFriends(result.friends);
            setError("");
        } catch (cause) {
            if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Unable to import friends.");
        }
    }, [request]);

    useEffect(() => {
        if (!account.data.active || !account.data.xcenter) return;
        const abort = new AbortController();
        const start = requestAnimationFrame(() => void refreshFriends(abort.signal));
        return () => { abort.abort(); cancelAnimationFrame(start); };
    }, [refreshFriends, account.data.active, account.data.xcenter]);

    const loadMessages = useCallback(async (nextThread: Thread, nextCursor?: string, signal?: AbortSignal) => {
        try {
            const result = await request("/api/chat/messages", { ...nextThread, cursor: nextCursor }, signal);
            if (signal?.aborted) return;
            setMessages(previous => {
                const combined = nextCursor ? [...previous, ...result.messages] : result.messages;
                return [...new Map<string, Message>(combined.map((message: Message) => [message.id, message])).values()]
                    .sort((a, b) => a.createdAt - b.createdAt);
            });
            setCursor(result.nextCursor);
            setError("");
        } catch (cause) {
            if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Unable to load chat.");
        }
    }, [request]);

    useEffect(() => {
        if (!thread) return;
        const abort = new AbortController();
        const start = requestAnimationFrame(() => void loadMessages(thread, undefined, abort.signal));
        return () => { abort.abort(); cancelAnimationFrame(start); };
    }, [thread, loadMessages]);

    const selectThread = (next?: Thread) => {
        setThread(next);
        setMessages([]);
        setCursor(undefined);
        setDraft("");
        setPendingId("");
        setError("");
    };

    const send = async () => {
        if (!thread || !draft.trim() || busy) return;
        const id = pendingId || Crypto.randomUUID();
        setBusy(true);
        setPendingId(id);
        try {
            await request("/api/chat/send", { ...thread, text: draft, id });
            setDraft("");
            setPendingId("");
            await loadMessages(thread);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Unable to send.");
        } finally {
            setBusy(false);
        }
    };

    if (!account.data.xcenter || !account.data.active) return (
        <View style={{ padding: 20 }}><Text style={style.text}>Sign in with X-Center ID to import friends and chat.</Text></View>
    );

    return (
        <>
            <Stack.Screen options={{ title: thread?.title ?? "Chat" }} />
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: bottom + 16, gap: 12 }}>
                {!!error && <Text style={style.text} accessibilityRole="alert">{error}</Text>}
                {!thread ? (
                    <>
                        <DashboardItem title="X-Center friends" items={friends.map(friend => ({
                            title: "@" + friend.username,
                            description: friend.sub ? "Open conversation" : "Has not linked School Manager",
                            onPress: friend.sub ? () => selectThread({ kind: "direct", target: friend.sub!, title: "@" + friend.username }) : undefined,
                        }))} />
                        <Pressable style={style.button} onPress={() => refreshFriends()}><Text style={style.buttonText}>Refresh friends</Text></Pressable>
                        {user.data.settings.activeClassId && user.data.settings.activeClassId !== "oflclsid" &&
                            <Pressable style={style.button} onPress={() => selectThread({ kind: "class", target: user.data.settings.activeClassId, title: "Class chat" })}>
                                <Text style={style.buttonText}>Open class chat</Text>
                            </Pressable>}
                    </>
                ) : (
                    <>
                        <Pressable style={style.button} onPress={() => selectThread(undefined)}><Text style={style.buttonText}>Conversations</Text></Pressable>
                        <Pressable style={style.button} onPress={() => loadMessages(thread)}><Text style={style.buttonText}>Refresh messages</Text></Pressable>
                        {messages.map(message => (
                            <View key={message.id} style={[style.dashboardSectionItem, { alignSelf: message.mine ? "flex-end" : "flex-start", maxWidth: "90%", flexDirection: "column" }]}>
                                <Text style={style.text}>@{message.username}</Text>
                                <Text style={style.text}>{message.text}</Text>
                                <Text style={style.text}>{new Date(message.createdAt).toLocaleString()}</Text>
                            </View>
                        ))}
                        {!!cursor && <Pressable style={style.button} onPress={() => loadMessages(thread, cursor)}><Text style={style.buttonText}>Load more</Text></Pressable>}
                        <TextInput accessibilityLabel="Message" placeholder="Message" placeholderTextColor={theme.disabled} value={draft}
                            maxLength={4000} multiline editable={!busy} onChangeText={value => { setDraft(value); setPendingId(""); }}
                            style={[style.text, { borderWidth: 1, borderColor: theme.disabled, borderRadius: 12, padding: 12 }]} />
                        <Pressable disabled={busy || !draft.trim()} style={style.button} onPress={send}>
                            {busy ? <ActivityIndicator /> : <Text style={style.buttonText}>Send</Text>}
                        </Pressable>
                    </>
                )}
            </ScrollView>
        </>
    );
}
