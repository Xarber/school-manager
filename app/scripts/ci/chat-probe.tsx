// SPDX-License-Identifier: AGPL-3.0-only
// Mounted only in the isolated simulator/emulator client after the last
// Italian capture. The draft stays in component state with no chat API.
import { PropsWithChildren, useEffect, useRef, useState } from "react";
import { FlatList, Keyboard, PixelRatio, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { SurfaceTheme } from "@/constants/ThemeContext";
import { ChatHeader, ClassTabs, type ClassSection } from "@/components/ChatIdentity";
import { NoticeAnswer, NoticeBoard, NoticeList } from "@/components/ClassNotices";
import type { ComunicationData } from "@/data/datamanager";
import useInspectionCapture from "./useInspectionCapture";
import ChatComposer from "@/components/ChatComposer";
import ChatViewport from "@/components/ChatViewport";
import { SchoolTimeline } from "@/components/SchoolFeed";
import i18n from "@/constants/i18n";
import type { ChatMessage } from "@/data/chat";
import { samples } from "@/data/samples";

const ignore = () => {};
const room = { kind: "class" as const, title: "4B", target: "sample:class" };
const teacher = { _id: "sample:teacher", name: "Anna", surname: "Costa", username: "fisica" };
const notices: ComunicationData[] = [
    { _id: "sample:lab", title: "Laboratorio", content: "Domani ci troviamo in laboratorio 2. Portate gli appunti di lunedì." },
    { _id: "sample:out", title: "Visita alla mostra", content: "Ci troviamo in cortile alle nove." },
].map((item, index) => ({
    ...item, date: undefined, time: undefined, urgency: "low", requiresConfirmation: false, confirmationType: "accept",
    responses: [], material: [], sender: teacher._id, addedAt: index ? "2027-04-09T08:30:00Z" : "", editedAt: 0,
}));

function ClassProbe({ open, done }: { open: boolean; done: () => void }) {
    const list = useRef<FlatList<ChatMessage>>(null);
    const [tab, select] = useState<ClassSection>("posts");
    const [expanded, expand] = useState<string>();
    const [draft, write] = useState("");
    const [posts] = useState(() => {
        const { messages } = samples(key => i18n.t("samples." + key));
        return messages.slice(0, 3).map((item, index) => ({
            ...item, username: ["team.4b", "fisica", "team.4b"][index],
            replyTo: index ? messages[index - 1].id : undefined,
        })).reverse();
    });
    const scene = tab === "notices" && expanded ? "notices" : tab === "posts" && !draft ? "class-posts" : undefined;
    const { view, saved, failed } = useInspectionCapture(scene);
    const marker = tab === "notices" ? (saved ? "Notice open" : "Reading")
        : draft === "3721" ? "Class ready" : open ? "Editing" : saved ? "Class probe" : "Preparing";

    return (
        <>
            <Text>{failed ? "Class capture failed" : marker}</Text>
            <View ref={view} collapsable={false} style={styles.room}>
                <ChatHeader classTabs conversation={room} back={ignore} refresh={ignore} />
                <ClassTabs active={tab} change={next => { Keyboard.dismiss(); select(next); }} />
                {tab === "notices" ? (
                    <ScrollView contentContainerStyle={styles.board}>
                        <NoticeList reader={{ classid: room.target, teacher: false, student: true, local: false,
                            self: "sample:student", name: room.title, findMember: () => teacher }}
                            entries={notices} refresh={ignore} expanded={expanded} expand={expand} />
                    </ScrollView>
                ) : (
                    <SchoolTimeline list={list} posts={posts} now={posts[0].createdAt + 120000} author="team.4b" reply={ignore}
                        draft={draft} onChange={write} busy={false} blocked={false} failed={false}
                        remove={ignore} publish={async () => {
                            if (draft === "3721" && expanded === "sample:lab") done();
                            return false;
                        }} />
                )}
            </View>
        </>
    );
}

// Use the real board and field without mounting the account or submission
// hooks. A tall keyboard can leave just 70 points below the class tabs.
function AnswerProbe({ open, done }: { open: boolean; done: () => void }) {
    const [answer, write] = useState("");
    const ready = open && answer === "2406";
    return (
        <>
            <Text>{ready ? "Answer ready" : open ? "Answer open" : "Answer probe"}</Text>
            <ClassTabs active="notices" change={tab => {
                if (ready && tab === "posts") {
                    Keyboard.dismiss();
                    done();
                }
            }} />
            <View style={{ height: open ? 70 : 300 }}>
                <NoticeBoard>
                    <View style={{ height: 96 }} />
                    <NoticeAnswer value={answer} change={write} compact={open} />
                </NoticeBoard>
            </View>
        </>
    );
}

function SchoolProbe({ open, done }: { open: boolean; done: () => void }) {
    const list = useRef<FlatList<ChatMessage>>(null);
    const [{ posts, feedTime }] = useState(() => samples(key => i18n.t("samples." + key)));
    const [draft, setDraft] = useState("");
    const { view, saved, failed } = useInspectionCapture("feed");
    const prefix = "@music.club ";
    const ready = draft === prefix + "3402";
    return (
        <>
            <Text>{failed ? "Feed capture failed" : !saved ? "Preparing" : !open ? "Feed probe"
                : ready ? "Reply ready" : draft === prefix ? "Reply open" : "Editing"}</Text>
            <View ref={view} collapsable={false} style={styles.room}>
                <ChatHeader conversation={{ kind: "school", title: i18n.t("samples.academy"), target: "sample:school" }}
                    back={ignore} refresh={ignore} />
                <SchoolTimeline list={list} posts={posts} now={feedTime} author="group.4b"
                    draft={draft} onChange={setDraft} busy={false} blocked={false} failed={false}
                    remove={() => {}} publish={async () => {
                        if (open && ready) done();
                        return open && ready;
                    }} />
            </View>
        </>
    );
}

export default function ChatProbe({ children }: PropsWithChildren) {
    const [value, setValue] = useState("");
    const [keyboardTop, setKeyboardTop] = useState<number>();
    const [step, setStep] = useState<"message" | "school" | "class" | "answer" | "done">("message");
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
            <SurfaceTheme scheme="light">
                <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "white" }}>
                    {step === "message" && <View style={{ height: 54 }} />}
                    <ChatViewport>
                        {Platform.OS === "android" && keyboardTop !== undefined && (
                            <Text>{`Keyboard edge ${keyboardTop}`}</Text>
                        )}
                        {step === "answer" ? (
                            <AnswerProbe open={keyboardTop !== undefined} done={() => setStep("done")} />
                        ) : step === "class" ? (
                            <ClassProbe open={keyboardTop !== undefined} done={() => setStep("answer")} />
                        ) : step === "school" ? (
                            <SchoolProbe open={keyboardTop !== undefined} done={() => {
                                Keyboard.dismiss();
                                setStep("class");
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
            </SurfaceTheme>
        </SafeAreaProvider>
    );
}

const styles = StyleSheet.create({
    room: { flex: 1, minHeight: 0, width: "100%", maxWidth: 680, alignSelf: "center", backgroundColor: "white" },
    board: { gap: 12, padding: 16 },
});
