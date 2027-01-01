// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentRef, useCallback, useReducer, useRef, useState } from "react";
import { BackHandler, ScrollView, StyleSheet, View } from "react-native";
import { Text, useWindowDimensions } from "@/components/Typography";
import { router, useFocusEffect } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import i18n from "@/constants/i18n";
import { changeSample, sampleClass, sampleStudent } from "@/data/sampleClass";
import { sampleFeatures, type SampleFeature } from "@/data/samples";
import { type ClassSection, useChatColors } from "@/components/ChatIdentity";
import { ChooseSlot } from "@/components/ExamSchedule";
import MonthGrid from "@/components/MonthGrid";
import { OptionLine } from "@/components/OptionList";
import Reveal from "@/components/Reveal";
import SampleAgenda from "@/components/SampleAgenda";
import SampleConversation, { type SampleDrafts } from "@/components/SampleConversation";
import SampleScreen from "@/components/SampleScreen";
import { Action, ConfirmAction, Note, Section } from "@/components/SchoolControls";

const t = (key: string) => i18n.t("sampleClass." + key);
const label = (key: string) => i18n.t("samples." + key);
const icons = {
    agenda: "list-outline", calendar: "calendar-outline", booking: "time-outline",
    chat: "chatbubbles-outline", feed: "megaphone-outline", grades: "school-outline", study: "reader-outline",
} as const;

function Classroom({ reset }: { reset: () => void }) {
    const { surface, theme } = useChatColors();
    const insets = useSafeAreaInsets();
    const { width, fontScale } = useWindowDimensions();
    const wide = (width - insets.left - insets.right) / fontScale >= 840;
    const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
    const [page, setPage] = useState<SampleFeature | ClassSection>("agenda");
    const [state, change] = useReducer(changeSample, label, sampleClass);
    const [drafts, setDrafts] = useState<SampleDrafts>({ chat: "", feed: "", posts: "" });
    const write = useCallback((edit: Partial<SampleDrafts>) => setDrafts(current => ({ ...current, ...edit })), []);
    const room = page === "chat" || page === "feed" || page === "posts" || page === "notices";
    const destination = page === "posts" || page === "notices" ? "chat" : page;
    const close = () => router.canGoBack() ? router.back() : router.replace("/");
    const open = useCallback((next: SampleFeature) => {
        setPage(next);
        scroll.current?.scrollTo({ y: 0, animated: false });
    }, []);

    useFocusEffect(useCallback(() => {
        if (room || page === "agenda" || wide) return;
        const sub = BackHandler.addEventListener("hardwareBackPress", () => {
            open("agenda");
            return true;
        });
        return () => sub.remove();
    }, [page, room, wide, open]));

    const menu = (
        <View style={[styles.menu, wide && !room && styles.rail]}>
            <Section title={t("explore")} icon="compass-outline">
                <View>
                    {sampleFeatures.map(feature => (wide || feature !== "agenda") && (
                        <OptionLine key={feature} title={label(feature)} icon={icons[feature]}
                            selected={wide ? destination === feature : undefined} onPress={() => open(feature)} />
                    ))}
                </View>
            </Section>
            <ConfirmAction label={t("reset")} prompt={t("resetPrompt")} icon="refresh-outline" plain onPress={reset} />
        </View>
    );

    // Let the timeline scroll on its own. ChatViewport owns the bottom
    // inset, including when a keyboard covers part of the window.
    if (room) return (
        <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: wide ? theme.background : surface }}>
            <View style={[styles.frame, styles.rooms, { maxWidth: wide ? 968 : 680 }]}>
                {wide && (
                    <ScrollView style={styles.rail} contentContainerStyle={[styles.content, { paddingBottom: 24 + insets.bottom }]}>
                        {menu}
                    </ScrollView>
                )}
                <View style={[styles.room, { backgroundColor: surface }]}>
                    <SampleConversation page={page} select={setPage} back={() => open("agenda")} close={close}
                        state={state} change={change} drafts={drafts} write={write} />
                </View>
            </View>
        </SafeAreaView>
    );

    const planner = (
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
            contentContainerStyle={styles.content}>
            <View style={[styles.frame, { maxWidth: wide ? 1040 : 680 }]}>
                <View style={styles.header}>
                    <Text accessibilityRole="header" style={[styles.heading, { color: theme.text }]}>{t("title")}</Text>
                    <Action label={t("close")} icon="close" iconOnly={!wide} onPress={close} />
                </View>
                <Note>{t("temporary")}</Note>
                <View style={[styles.columns, wide && { flexDirection: "row" }]}>
                    {wide && menu}
                    <Reveal key={page} style={[styles.panel, wide && { flex: 1 }]}>
                        {!wide && page !== "agenda" && (
                            <View style={{ alignItems: "flex-start" }}>
                                <Action plain label={t("back")} icon="chevron-back" onPress={() => open("agenda")} />
                            </View>
                        )}
                        {page === "calendar" && (
                            <Section title={label("calendar")} icon={icons.calendar}>
                                <MonthGrid key={state.selected.getFullYear() * 12 + state.selected.getMonth()}
                                    items={state.items} day={state.selected} select={date => change({ type: "day", date })} />
                            </Section>
                        )}
                        {(page === "agenda" || page === "calendar") && <SampleAgenda state={state} change={change} />}
                        {page === "booking" && (
                            <Section title={label("booking") + " · " + label("physics")} icon={icons.booking}>
                                <ChooseSlot key={state.schedule._revision} schedule={state.schedule} self={sampleStudent}
                                    disabled={false} now={state.day.getTime()} book={when => change({ type: "book", when })} />
                            </Section>
                        )}
                        {(page === "study" || page === "grades") && (
                            <SampleScreen feature={page} theme={theme.type} wide={false} />
                        )}
                    </Reveal>
                    {!wide && page === "agenda" && menu}
                </View>
            </View>
        </ScrollView>
    );
    return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>{planner}</SafeAreaView>;
}

export default function SampleClassPage() {
    const [session, restart] = useState(0);

    return <Classroom key={session} reset={() => restart(current => current + 1)} />;
}

const styles = StyleSheet.create({
    content: { paddingTop: 12, paddingBottom: 24, paddingHorizontal: 16 },
    frame: { width: "100%", alignSelf: "center", gap: 12 },
    header: { flexDirection: "row", alignItems: "center", gap: 10 },
    heading: { flex: 1, fontSize: 28, fontWeight: "700", letterSpacing: -0.5 },
    rooms: { flexDirection: "row", flex: 1, minHeight: 0 },
    room: { flex: 1, minWidth: 0 },
    columns: { gap: 18, marginTop: 6 },
    menu: { gap: 8 },
    rail: { width: "28%", maxWidth: 276 },
    panel: { minWidth: 0, gap: 12 },
});
