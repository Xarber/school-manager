import { useWindowDimensions, View } from "react-native";
import { router } from "expo-router";
import { AgendaStatus } from "@/components/Agenda";
import GradeSummary from "@/components/GradeSummary";
import { openPlan } from "@/components/PersonalEditor";
import { Action, Note, Page, Row, Section } from "@/components/SchoolControls";
import { useAgenda } from "@/data/useAgenda";
import { useNetworkContext } from "@/constants/NetworkContext";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("agenda." + key);

export default function RegistryTab() {
    const agenda = useAgenda();
    const { width, fontScale } = useWindowDimensions();
    const { serverReachable } = useNetworkContext();
    const { classid, group, local, subjects, canEdit } = agenda;
    const wide = width / fontScale >= 820;
    const canCreate = local || !!serverReachable;
    const column = { gap: 16, flex: wide ? 1 : undefined, minWidth: 0 };
    return (
        <Page title={i18n.t("registry.stack.title")} wide refresh={agenda}>
            <AgendaStatus agenda={agenda} />
            <View style={{ flexDirection: wide ? "row" : "column", gap: 16, alignItems: wide ? "flex-start" : "stretch" }}>
                <View style={column}>
                    {!!classid && (
                        <Section title={local ? i18n.t("profile.class.offlineclass.name") : group.name} icon="school-outline">
                            {local && <Note>{t("offlineHint")}</Note>}
                            <Row>
                                <Action label={i18n.t("profile.class.subjects.header.title")} icon="book-outline"
                                    onPress={() => router.push({ pathname: "/profile/class/[id]", params: { id: classid, page: "subjects" } })} />
                                {canEdit && <Action label={t("addSubject")} icon="add-circle-outline" primary={!subjects.length}
                                    disabled={!canCreate} onPress={() => router.push({
                                        pathname: "/modal/subject/[action]", params: { action: "create", classid },
                                    })} />}
                            </Row>
                            <Action label={t("homeworkList")} icon="checkbox-outline" onPress={() => router.push("/registry/homework")} />
                            <Action label={t("lessonsList")} icon="easel-outline" onPress={() => router.push("/registry/lessons/all")} />
                            <Action label={i18n.t("registry.class.schedule.title")} icon="time-outline"
                                onPress={() => router.push("/registry/schedule")} />
                            <Action label={t("switch")} icon="swap-horizontal-outline" onPress={() => router.push("/profile/class/all")} />
                        </Section>
                    )}
                    <Section title={i18n.t("planner.title")} icon="lock-closed-outline">
                        <Note>{t("personalHint")}</Note>
                        <Row>
                            <Action label={t("ownHomework")} onPress={() => openPlan({ add: "homework" })} />
                            <Action label={t("ownExam")} onPress={() => openPlan({ add: "exam" })} />
                            <Action label={t("allPlans")} icon="list-outline" primary onPress={() => openPlan()} />
                        </Row>
                    </Section>
                </View>
                {!!classid && <View style={column}>
                    {canEdit && (
                        <Section title={t("create")} icon="add-circle-outline">
                            <Row>
                                <Action label={t("addLesson")} icon="easel-outline" disabled={!canCreate}
                                    onPress={() => router.push({ pathname: "/modal/lesson/[action]", params: { action: "create", classid } })} />
                                <Action label={t("addHomework")} icon="book-outline" disabled={!canCreate}
                                    onPress={() => router.push({ pathname: "/modal/homework/[action]", params: { action: "create", classid } })} />
                            </Row>
                        </Section>
                    )}
                    {local ? (
                        <Section title={t("connect")} icon="people-outline">
                            <Note>{t("connectHint")}</Note>
                            <Action label={i18n.t("profile.stack.title")} icon="person-circle-outline" onPress={() => router.push("/profile")} />
                        </Section>
                    ) : (
                        <>
                            <GradeSummary />
                            <Section title={t("shared")} icon="people-outline">
                                {!agenda.teacher && (
                                    <Row>
                                        <Action label={i18n.t("register.grades")} icon="ribbon-outline" onPress={() => router.push("/registry/grades")} />
                                        <Action label={i18n.t("register.attendance")} icon="calendar-outline" onPress={() => router.push("/registry/attendance")} />
                                    </Row>
                                )}
                                <Action label={i18n.t("registry.class.comunications.title")} icon="megaphone-outline"
                                    onPress={() => router.push("/registry/comunications/all")} />
                                <Action label={i18n.t("registry.class.resources.title")} icon="documents-outline"
                                    onPress={() => router.push("/registry/resources/all")} />
                                <Action label={i18n.t("chat.title")} icon="chatbubbles-outline" onPress={() => router.push("/profile/chat")} />
                            </Section>
                        </>
                    )}
                </View>}
            </View>
        </Page>
    );
}
