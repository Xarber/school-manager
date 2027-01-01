// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentRef, useRef } from "react";
import { TextInput, View } from "react-native";
import { addressedDraft } from "@/data/schoolPost";
import type { ChatMessage } from "@/data/chat";
import type { SampleChange, SampleClass } from "@/data/sampleClass";
import ChatComposer from "./ChatComposer";
import { useChatColors } from "./ChatIdentity";
import { Bubble } from "./MessageBubble";
import PostComposer from "./PostComposer";
import SchoolPost from "./SchoolPost";

type Props = {
    channel: "chat" | "feed";
    state: SampleClass;
    change: (event: SampleChange) => void;
    draft: string;
    write: (text: string) => void;
};

export default function SampleConversation({ channel, state, change, draft, write }: Props) {
    const { surface } = useChatColors();
    const editor = useRef<ComponentRef<typeof TextInput>>(null);
    const publish = () => {
        if (!draft.trim()) return;
        change({ type: "publish", channel, text: draft });
        write("");
        editor.current?.blur();
    };
    const remove = (item: ChatMessage) => change({ type: "remove", channel, id: item.id });
    const reply = (name: string) => {
        const addressed = addressedDraft(draft, name);
        if (addressed) write(addressed);
        editor.current?.focus();
    };

    return (
        <View style={{ backgroundColor: surface, borderRadius: 16, paddingVertical: 12 }}>
            {channel === "chat" ? <>
                {state.chat.map((item, index) => (
                    <Bubble key={item.id} item={item} group older={state.chat[index - 1]}
                        newer={state.chat[index + 1]} remove={remove} busy={false} />
                ))}
                <ChatComposer value={draft} onChange={write} onSend={publish} loading={false} busy={false} />
            </> : <>
                {state.feed.map(item => (
                    <SchoolPost key={item.id} item={item} now={state.feedTime} busy={false} mention={reply} remove={remove} />
                ))}
                <PostComposer editor={editor} author="group.4b" value={draft} onChange={write} onPost={publish} />
            </>}
        </View>
    );
}
