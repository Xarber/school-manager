import { router } from "expo-router";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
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
import { addDays, dayKey } from "@/utils/schoolDates";
import { useClock } from "@/utils/useClock";

const t = (key: string) => i18n.t("agenda." + key);

export default function HomeScreen() {
    const theme = useTheme();
    const agenda = useAgenda();
    const { width, fontScale } = useWindowDimensions();
    const now = useClock();
    const today = new Date(now);
    const tomorrow = addDays(today, 1);
    const dates = [dayKey(today), dayKey(tomorrow)];
    const { classid, group, items } = agenda;
    const invitations = items.filter(item => item.openSeat && item.date.getTime() > now);
    const exams = items.filter(item => item.kind === "exam" && !item.completed && !item.openSeat && dayKey(item.date) > dates[1]);
    const late = items.filter(item => item.kind === "homework" && !item.completed && item.date.getTime() < now);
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
                                    {invitations.slice(0, 3).map(item => (
                                        <OptionLine key={item.id} title={item.title} detail={item.subject}
                                            onPress={() => router.push({ pathname: "/registry/lessons/[id]", params: { id: item.id } }, { withAnchor: true })} />
                                    ))}
                                    {invitations.length > 3 && (
                                        <Action label={i18n.t("booking.oral")} icon="list-outline" onPress={() =>
                                            router.push({ pathname: "/registry/lessons/[id]", params: { id: "all", view: "scheduled" } }, { withAnchor: true })} />
                                    )}
                                </Section>
                            )}
                            <AgendaDay day={today} agenda={agenda} />
                            {!!late.length && (
                                <Section title={t("missed") + " · " + late.length} icon="alarm-outline">
                                    {late.slice(-3).reverse().map(item => <AgendaRow key={item.id} item={item} withDay />)}
                                    <Action label={t("homeworkList")} onPress={() => router.push("/registry/homework", { withAnchor: true })} />
                                </Section>
                            )}
                            <GradeSummary />
                        </View>
                        <View style={[styles.column, wide && styles.half]}>
                            <AgendaDay day={tomorrow} tomorrow agenda={agenda} />
                            {!!exams.length ? (
                                <Section title={i18n.t("home.upcoming.title")} icon="school-outline">
                                    {exams.slice(0, 3).map(item => <AgendaRow key={item.id} item={item} withDay />)}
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
