// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useMemo, useRef, useState } from "react";
import { BackHandler, FlatList, Keyboard, ScrollView, StyleSheet } from "react-native";
import { useFocusEffect } from "expo-router";
import i18n from "@/constants/i18n";
import type { ChatMessage } from "@/data/chat";
import { sampleStudent, type SampleChange, type SampleChannel, type SampleClass } from "@/data/sampleClass";
import ChatComposer from "./ChatComposer";
import { ChatControl, ChatHeader, ClassTabs, type ClassSection } from "./ChatIdentity";
import ChatViewport, { keyboardDismissMode } from "./ChatViewport";
import { NoticeList } from "./ClassNotices";
import { Bubble } from "./MessageBubble";
import { SchoolTimeline } from "./SchoolFeed";

const teacher = { _id: "sample:teacher", name: "Anna", surname: "Costa", username: "fisica" };
const t = (key: string) => i18n.t("sampleClass." + key);

export type SampleDrafts = Record<SampleChannel, string> & { replyTo?: string };

type Props = {
    page: ClassSection | "feed";
    select: (next: ClassSection) => void;
    back: () => void;
    close: () => void;
    state: SampleClass;
    change: (event: SampleChange) => void;
    drafts: SampleDrafts;
    write: (changes: Partial<SampleDrafts>) => void;
};

// Share the presentation with Messages, but keep the account, network and
// delivery queue out of 4B. Closing the sample discards the entire session.
export default function SampleConversation({ page, select, back, close, state, change, drafts, write }: Props) {
    const list = useRef<FlatList<ChatMessage>>(null);
    const [expanded, expand] = useState<string>();
    const [short, setShort] = useState(false);
    const history = useMemo(() => state.chat.slice().reverse(), [state.chat]);
    const reading = page === "notices" && !!expanded;
    const school = page === "feed";
    const title = school ? i18n.t("samples.academy") : "4B";

    const leave = useCallback(() => {
        if (reading) expand(undefined);
        else back();
    }, [reading, back]);

    useFocusEffect(useCallback(() => {
        const listener = BackHandler.addEventListener("hardwareBackPress", () => {
            leave();
            return true;
        });
        return () => listener.remove();
    }, [leave]));

    const publish = () => {
        if (page === "notices" || !drafts[page].trim()) return false;
        const replyTo = page === "posts" ? drafts.replyTo : undefined;
        change({ type: "publish", channel: page, text: drafts[page], replyTo });
        write(page === "posts" ? { posts: "", replyTo: undefined } : { [page]: "" });
        list.current?.scrollToOffset({ offset: 0, animated: false });
        return true;
    };
    const remove = useCallback((item: ChatMessage) => {
        if (page === "notices") return;
        change({ type: "remove", channel: page, id: item.id });
        if (item.id === drafts.replyTo) write({ replyTo: undefined });
    }, [page, change, drafts.replyTo, write]);
    const edit = useCallback((text: string) => {
        if (page !== "notices") write({ [page]: text });
    }, [page, write]);
    const reply = useCallback((replyTo?: string) => write({ replyTo }), [write]);

    return (
        <ChatViewport onCompactChange={setShort}>
            {(!short || school || page === "notices") && (
                <ChatHeader classTabs={!school} compact={short} back={leave} subtitle={i18n.t("samples.onlyHere")}
                    backLabel={reading ? i18n.t("chat.backToNotices") : t("back")}
                    conversation={{ title, kind: school ? "school" : "class", target: school ? "sample:school" : "sample:class" }}
                    trailing={<ChatControl label={t("close")} icon="close" onPress={close} />} />
            )}
            {!school && (
                <ClassTabs active={page} change={next => {
                    Keyboard.dismiss();
                    select(next);
                }} />
            )}
            {page === "notices" ? (
                <ScrollView contentContainerStyle={styles.board}>
                    <NoticeList reader={{ classid: "sample:class", teacher: false, student: true, local: true,
                        self: sampleStudent, name: "4B", findMember: () => teacher }}
                        entries={state.notices} refresh={() => {}} expanded={expanded} expand={expand} />
                </ScrollView>
            ) : page === "chat" ? (
                <>
                    <FlatList ref={list} data={history} inverted keyExtractor={item => item.id}
                        keyboardDismissMode={keyboardDismissMode} keyboardShouldPersistTaps="handled"
                        contentContainerStyle={styles.history}
                        renderItem={({ item, index }) => (
                            <Bubble item={item} group older={history[index + 1]} newer={history[index - 1]}
                                remove={remove} busy={false} />
                        )} />
                    <ChatComposer value={drafts.chat} onChange={edit}
                        onSend={publish} loading={false} busy={false} />
                </>
            ) : (
                <SchoolTimeline key={page} list={list} posts={state[page]} now={state.feedTime} author="group.4b"
                    replyTo={school ? undefined : drafts.replyTo} reply={school ? undefined : reply}
                    draft={drafts[page]} onChange={edit} publish={async () => publish()}
                    remove={remove} busy={false} blocked={false} failed={false} />
            )}
        </ChatViewport>
    );
}

const styles = StyleSheet.create({
    history: { paddingVertical: 8 },
    board: { padding: 14, gap: 8 },
});
