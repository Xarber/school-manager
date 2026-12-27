// SPDX-License-Identifier: AGPL-3.0-only
// Mounted only in the isolated simulator/emulator client after the last
// Italian capture. The draft stays in component state with no chat API.
import { PropsWithChildren, useEffect, useRef, useState } from "react";
import { FlatList, Keyboard, PixelRatio, Platform, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import ChatComposer from "@/components/ChatComposer";
import ChatViewport from "@/components/ChatViewport";
import { SchoolTimeline } from "@/components/SchoolFeed";
import i18n from "@/constants/i18n";
import type { ChatMessage } from "@/data/chat";
import { samples } from "@/data/samples";

function SchoolProbe({ open, done }: { open: boolean; done: () => void }) {
    const list = useRef<FlatList<ChatMessage>>(null);
    const [{ posts, feedTime }] = useState(() => samples(key => i18n.t("samples." + key)));
    const [draft, setDraft] = useState("");
    const prefix = "@music.club ";
    const ready = draft === prefix + "3402";
    return (
        <>
            <Text>{!open ? "Feed probe" : ready ? "Reply ready" : draft === prefix ? "Reply open" : "Editing"}</Text>
            <SchoolTimeline list={list} posts={posts} now={feedTime} author="group.4b"
                draft={draft} onChange={setDraft} busy={false} blocked={false} failed={false}
                remove={() => {}} publish={async () => {
                    if (open && ready) done();
                    return open && ready;
                }} />
        </>
    );
}

export default function ChatProbe({ children }: PropsWithChildren) {
    const [value, setValue] = useState("");
    const [keyboardTop, setKeyboardTop] = useState<number>();
    const [step, setStep] = useState<"message" | "school" | "done">("message");
    const done = step === "done";

    useEffect(() => {
        if (done) return;
        const show = Keyboard.addListener("keyboardDidShow", event => {
            // UI Automator reports physical pixels, React Native uses points.
            setKeyboardTop(PixelRatio.getPixelSizeForLayoutSize(event.endCoordinates.screenY));
        });
        const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardTop(undefined));
        return () => { show.remove(); hide.remove(); };
    }, [done]);

    if (done) return children;

    return (
        <SafeAreaProvider>
            <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "white" }}>
                {/* Leave space above the room, as in a stack with a visible header. */}
                <View style={{ height: 54 }} />
                <ChatViewport>
                    {Platform.OS === "android" && keyboardTop !== undefined && (
                        <Text>{`Keyboard edge ${keyboardTop}`}</Text>
                    )}
                    {step === "school" ? (
                        <SchoolProbe open={keyboardTop !== undefined} done={() => {
                            Keyboard.dismiss();
                            setStep("done");
                        }} />
                    ) : (
                        <>
                            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                                <Text>{keyboardTop === undefined ? "Draft probe" : value === "2048" ? "Draft ready" : "Keyboard open"}</Text>
                            </View>
                            <ChatComposer value={value} onChange={setValue} busy={false} loading={false}
                                onSend={() => {
                                    if (value !== "2048") return;
                                    Keyboard.dismiss();
                                    setStep("school");
                                }} />
                        </>
                    )}
                </ChatViewport>
            </SafeAreaView>
        </SafeAreaProvider>
    );
}
