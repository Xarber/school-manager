import { router } from "expo-router";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { AgendaDay, AgendaRow, AgendaStatus, formatDay } from "@/components/Agenda";
import GradeSummary from "@/components/GradeSummary";
import { openPlan } from "@/components/PersonalEditor";
import { Action, Note, Page, Row, Section } from "@/components/SchoolControls";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useTheme } from "@/constants/useThemes";
import i18n from "@/constants/i18n";
import { useAgenda } from "@/data/useAgenda";
import { addDays, dayKey } from "@/utils/schoolDates";
import { useClock } from "@/utils/useClock";

const t = (key: string) => i18n.t("agenda." + key);

export default function HomeScreen() {
    const theme = useTheme();
    const agenda = useAgenda();
    const network = useNetworkContext();
    const { width, fontScale } = useWindowDimensions();
    const now = useClock();
    const today = new Date(now);
    const tomorrow = addDays(today, 1);
    const dates = [dayKey(today), dayKey(tomorrow)];
    const { classid, group, subjects, items } = agenda;
    const exams = items.filter(item => item.kind === "exam" && !item.completed && dayKey(item.date) > dates[1]);
    const late = items.filter(item => item.kind === "homework" && !item.completed && item.date.getTime() < now);
    const wide = width / fontScale >= 820;
    const start = !agenda.loading && !subjects.length && agenda.canEdit;
    const canCreate = agenda.local || !!network.serverReachable;

    return (
        <Page title={i18n.t("root.tabs.home.label")} wide refresh={agenda}>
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
                            <Action label={t("switch")} icon="swap-horizontal-outline" onPress={() => router.push("/profile/class/all")} />
                            <Action label={i18n.t("planner.title")} icon="lock-closed-outline" onPress={() => openPlan()} />
                        </Row>
                    </View>
                    {start ? (
                        <Section title={t("first")} icon="book-outline">
                            <Note>{t(agenda.local ? "firstHint" : "teacherHint")}</Note>
                            <Row>
                                <Action label={t("addSubject")} primary icon="add-circle-outline" disabled={!canCreate}
                                    onPress={() => router.push({ pathname: "/modal/subject/[action]", params: { action: "create", classid } })} />
                                <Action label={t("ownHomework")} icon="lock-closed-outline" onPress={() => openPlan({ add: "homework" })} />
                            </Row>
                        </Section>
                    ) : (
                        <Row>
                            {agenda.canEdit && (
                                <>
                                    <Action label={t("addLesson")} icon="easel-outline" primary disabled={!canCreate}
                                        onPress={() => router.push({ pathname: "/modal/lesson/[action]", params: { action: "create", classid } })} />
                                    <Action label={t("addHomework")} icon="book-outline" disabled={!canCreate}
                                        onPress={() => router.push({ pathname: "/modal/homework/[action]", params: { action: "create", classid } })} />
                                </>
                            )}
                            <Action label={t("ownExam")} icon="lock-closed-outline" onPress={() => openPlan({ add: "exam" })} />
                        </Row>
                    )}
                    <View style={[styles.columns, wide && styles.wide]}>
                        <View style={[styles.column, wide && styles.half]}>
                            <AgendaDay day={today} agenda={agenda} />
                            {!!late.length && (
                                <Section title={t("missed") + " · " + late.length} icon="alarm-outline">
                                    {late.slice(-3).reverse().map(item => <AgendaRow key={item.id} item={item} withDay />)}
                                    <Action label={t("homeworkList")} onPress={() => router.push("/registry/homework")} />
                                </Section>
                            )}
                            <GradeSummary />
                        </View>
                        <View style={[styles.column, wide && styles.half]}>
                            <AgendaDay day={tomorrow} tomorrow agenda={agenda} />
                            <Section title={i18n.t("home.upcoming.title")} icon="school-outline">
                                {!agenda.loading && !exams.length && <Note>{t("noExams")}</Note>}
                                {exams.slice(0, 3).map(item => <AgendaRow key={item.id} item={item} withDay />)}
                                <Action label={t("lessonsList")} icon="easel-outline" onPress={() => router.push("/registry/lessons/all")} />
                            </Section>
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
