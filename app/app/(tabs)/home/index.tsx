import { useMemo } from "react";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { Text, useWindowDimensions } from "@/components/Typography";
import { AgendaDay, AgendaRow, AgendaStatus, formatDay } from "@/components/Agenda";
import GradeSummary from "@/components/GradeSummary";
import { OfflineNotice } from "@/components/PwaInstallPrompt";
import { openPlan } from "@/components/PersonalEditor";
import { Action, Page, Row, Section } from "@/components/SchoolControls";
import ClassActions from "@/components/ClassActions";
import { OptionLine } from "@/components/OptionList";
import { useTheme } from "@/constants/useThemes";
import i18n from "@/constants/i18n";
import { useAgenda } from "@/data/useAgenda";
import { calendarActivities, homeHighlights } from "@/data/agenda";
import { addDays } from "@/utils/schoolDates";
import { useClock } from "@/utils/useClock";

const t = (key: string) => i18n.t("agenda." + key);

export default function HomeScreen() {
    const theme = useTheme();
    const { width, fontScale } = useWindowDimensions();
    const now = useClock();
    const agenda = useAgenda("all", now);
    const today = new Date(now);
    const tomorrow = addDays(today, 1);
    const { classid, group, items } = agenda;
    const highlights = useMemo(() => homeHighlights(items, now), [items, now]);
    const { invitations, inviteCount, exams, overdue, lateCount } = highlights;
    const calendar = useMemo(() => calendarActivities(items), [items]);
    const dayAgenda = { ...agenda, calendar, highlighted: [...invitations, ...overdue] };
    const wide = width / fontScale >= 820;
    const allLessons = () => router.push("/registry/lessons/all", { withAnchor: true });

    return (
        <Page title={i18n.t("root.tabs.home.label")} wide refresh={agenda}>
            <OfflineNotice />
            <AgendaStatus agenda={agenda} />
            {!!classid && (
                <>
                    <View style={[styles.heading, wide && styles.wide]}>
                        <View style={{ flex: 1, gap: 4 }}>
                            <Text style={{ color: theme.text, fontSize: 15 }}>{formatDay(today)}</Text>
                            <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>
                                {agenda.local ? i18n.t("profile.class.offlineclass.name") : group.name}
                            </Text>
                        </View>
                        <Row>
                            <Action label={t("switch")} icon="swap-horizontal-outline" onPress={() => router.push("/profile/class/all", { withAnchor: true })} />
                            <Action label={i18n.t("planner.title")} icon="lock-closed-outline" onPress={() => openPlan()} />
                        </Row>
                    </View>
                    <ClassActions agenda={agenda} />
                    <View style={[styles.columns, wide && styles.wide]}>
                        <View style={[styles.column, wide && styles.half]}>
                            {!!invitations.length && (
                                <Section title={i18n.t("booking.waitingForYou")} icon="calendar-number-outline">
                                    {invitations.map(item => (
                                        <OptionLine key={item.id} title={item.title} detail={[
                                            item.subject, i18n.t("booking.availableDate"),
                                            item.date.toLocaleString(i18n.locale, { dateStyle: "medium", timeStyle: "short" }),
                                        ].filter(Boolean).join(" · ")}
                                            onPress={() => router.push({ pathname: "/registry/lessons/[id]", params: { id: item.id } }, { withAnchor: true })} />
                                    ))}
                                    {inviteCount > 3 && (
                                        <Action label={i18n.t("booking.oral")} icon="list-outline" onPress={() =>
                                            router.push({ pathname: "/registry/lessons/[id]", params: { id: "all", view: "scheduled" } }, { withAnchor: true })} />
                                    )}
                                </Section>
                            )}
                            <AgendaDay day={today} agenda={dayAgenda} />
                            {!!lateCount && (
                                <Section title={t("missed") + " · " + lateCount} icon="alarm-outline">
                                    {overdue.map(item => <AgendaRow key={item.id} item={item} withDay />)}
                                    <Action label={t("homeworkList")} onPress={() => router.push("/registry/homework", { withAnchor: true })} />
                                </Section>
                            )}
                            <GradeSummary />
                        </View>
                        <View style={[styles.column, wide && styles.half]}>
                            <AgendaDay day={tomorrow} tomorrow agenda={dayAgenda} />
                            {!!exams.length ? (
                                <Section title={i18n.t("home.upcoming.title")} icon="school-outline">
                                    {exams.map(item => <AgendaRow key={item.id} item={item} withDay />)}
                                    <OptionLine title={t("lessonsList")} icon="easel-outline" onPress={allLessons} />
                                </Section>
                            ) : !agenda.loading && !agenda.incomplete && agenda.subjects.length > 0 && (
                                <Section>
                                    <OptionLine title={t("lessonsList")} detail={t("noExams")} icon="school-outline" onPress={allLessons} />
                                </Section>
                            )}
                        </View>
                    </View>
                </>
            )}
            {!classid && <Action label={i18n.t("planner.title")} icon="lock-closed-outline" onPress={() => openPlan()} />}
        </Page>
    );
}

const styles = StyleSheet.create({
    title: { fontWeight: "700", fontSize: 30, letterSpacing: -0.8 },
    heading: { gap: 12, paddingVertical: 6 },
    wide: { flexDirection: "row", alignItems: "flex-start" },
    columns: { gap: 16 },
    column: { minWidth: 0, gap: 16 },
    half: { flex: 1 },
});
