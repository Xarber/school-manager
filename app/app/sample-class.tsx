// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentRef, useCallback, useReducer, useRef, useState } from "react";
import { BackHandler, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import { changeSample, sampleClass, sampleStudent } from "@/data/sampleClass";
import { sampleFeatures, type SampleFeature } from "@/data/samples";
import { ChooseSlot } from "@/components/ExamSchedule";
import MonthGrid from "@/components/MonthGrid";
import { OptionLine } from "@/components/OptionList";
import Reveal from "@/components/Reveal";
import SampleAgenda from "@/components/SampleAgenda";
import SampleConversation from "@/components/SampleConversation";
import SampleScreen from "@/components/SampleScreen";
import { Action, ConfirmAction, Note, Section } from "@/components/SchoolControls";

const t = (key: string) => i18n.t("sampleClass." + key);
const label = (key: string) => i18n.t("samples." + key);
const icons = {
    agenda: "list-outline", calendar: "calendar-outline", booking: "time-outline",
    chat: "chatbubbles-outline", feed: "megaphone-outline", grades: "school-outline", study: "reader-outline",
} as const;

function Classroom({ reset }: { reset: () => void }) {
    const theme = useTheme();
    const insets = useSafeAreaInsets();
    const { width, fontScale } = useWindowDimensions();
    const wide = (width - insets.left - insets.right) / fontScale >= 840;
    const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
    const [page, setPage] = useState<SampleFeature>("agenda");
    const [state, change] = useReducer(changeSample, label, sampleClass);
    const [drafts, setDrafts] = useState({ chat: "", feed: "" });
    const close = () => router.canGoBack() ? router.back() : router.replace("/");
    const open = useCallback((next: SampleFeature) => {
        setPage(next);
        scroll.current?.scrollTo({ y: 0, animated: false });
    }, []);

    useFocusEffect(useCallback(() => {
        if (page === "agenda" || wide) return;
        const sub = BackHandler.addEventListener("hardwareBackPress", () => {
            open("agenda");
            return true;
        });
        return () => sub.remove();
    }, [page, wide, open]));

    const menu = (
        <View style={[styles.menu, wide && styles.rail]}>
            <Section title={t("explore")} icon="compass-outline">
                {sampleFeatures.map(feature => {
                    if (wide) return <Action key={feature} label={label(feature)} icon={icons[feature]}
                        selected={page === feature} onPress={() => open(feature)} />;
                    return feature !== "agenda" && <OptionLine key={feature} title={label(feature)}
                        icon={icons[feature]} onPress={() => open(feature)} />;
                })}
            </Section>
            <ConfirmAction label={t("reset")} prompt={t("resetPrompt")} icon="refresh-outline" plain onPress={reset} />
        </View>
    );

    return (
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
            style={{ flex: 1, backgroundColor: theme.background }}
            contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24,
                paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }}>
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
                        {(page === "chat" || page === "feed") && <>
                            <Text accessibilityRole="header" style={[styles.subtitle, { color: theme.text }]}>
                                {page === "chat" ? label("chat") : label("feed") + " · " + label("academy")}
                            </Text>
                            <SampleConversation channel={page} state={state} change={change} draft={drafts[page]}
                                write={text => setDrafts(current => ({ ...current, [page]: text }))} />
                        </>}
                        {(page === "study" || page === "grades") && (
                            <SampleScreen feature={page} theme={theme.type} wide={false} />
                        )}
                    </Reveal>
                    {!wide && page === "agenda" && menu}
                </View>
            </View>
        </ScrollView>
    );
}

export default function SampleClassPage() {
    const [session, restart] = useState(0);
    // Reset the local editors and unsent drafts with the fixture records.
    return <Classroom key={session} reset={() => restart(current => current + 1)} />;
}

const styles = StyleSheet.create({
    frame: { width: "100%", alignSelf: "center", gap: 12 },
    header: { flexDirection: "row", alignItems: "center", gap: 10 },
    heading: { flex: 1, fontSize: 28, fontWeight: "700", letterSpacing: -0.5 },
    subtitle: { fontSize: 21, fontWeight: "600" },
    columns: { gap: 18, marginTop: 6 },
    menu: { gap: 8 },
    rail: { width: "31%" },
    panel: { minWidth: 0, gap: 12 },
});
