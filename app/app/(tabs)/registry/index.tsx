import { View } from "react-native";
import { router } from "expo-router";
import { AgendaStatus } from "@/components/Agenda";
import ClassActions from "@/components/ClassActions";
import GradeSummary from "@/components/GradeSummary";
import { openPlan } from "@/components/PersonalEditor";
import { OptionLine } from "@/components/OptionList";
import { Page, Section } from "@/components/SchoolControls";
import { useAgenda } from "@/data/useAgenda";
import i18n from "@/constants/i18n";

const t = (key: string) => i18n.t("agenda." + key);
const column = { flexGrow: 1, flexBasis: 350, maxWidth: "100%", gap: 16 } as const;

export default function RegistryTab() {
    const agenda = useAgenda();
    const { classid, group, local } = agenda;
    return (
        <Page title={i18n.t("registry.stack.title")} wide refresh={agenda}>
            <AgendaStatus agenda={agenda} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 16 }}>
                <View style={column}>
                    {!!classid && group._id === classid && (
                        <Section title={local ? i18n.t("profile.class.offlineclass.name") : group.name} icon="school-outline">
                            <OptionLine title={t("lessonsList")} icon="easel-outline" onPress={() => router.push("/registry/lessons/all")} />
                            {!local && (agenda.teacher || agenda.items.some(item => item.scheduled)) && (
                                <OptionLine title={i18n.t("booking.oral")} icon="calendar-number-outline"
                                    onPress={() => router.push({ pathname: "/registry/lessons/[id]", params: { id: "all", view: "scheduled" } })} />
                            )}
                            <OptionLine title={t("homeworkList")} icon="checkbox-outline" onPress={() => router.push("/registry/homework")} />
                            <OptionLine title={i18n.t("registry.class.schedule.title")} icon="time-outline"
                                onPress={() => router.push("/registry/schedule")} />
                            <OptionLine title={i18n.t("profile.class.subjects.header.title")} icon="book-outline"
                                onPress={() => router.push({ pathname: "/profile/class/[id]", params: { id: classid, page: "subjects" } }, { withAnchor: true })} />
                            <OptionLine title={t("switch")} icon="swap-horizontal-outline" onPress={() => router.push("/profile/class/all", { withAnchor: true })} />
                        </Section>
                    )}
                    <Section>
                        <OptionLine title={i18n.t("planner.title")} icon="lock-closed-outline" detail={t("personalHint")}
                            onPress={() => openPlan()} />
                    </Section>
                </View>
                {!!classid && group._id === classid && <View style={column}>
                    <ClassActions agenda={agenda} />
                    {local ? (
                        <Section>
                            <OptionLine title={t("connect")} detail={t("connectHint")} icon="people-outline"
                                onPress={() => router.push("/profile/class/all", { withAnchor: true })} />
                        </Section>
                    ) : (
                        <>
                            <GradeSummary />
                            <Section title={t("shared")} icon="people-outline">
                                {!agenda.teacher && <OptionLine title={i18n.t("register.attendance")} icon="calendar-outline"
                                    onPress={() => router.push("/registry/attendance")} />}
                                <OptionLine title={i18n.t("registry.class.comunications.title")} icon="megaphone-outline"
                                    onPress={() => router.push("/registry/comunications/all")} />
                                <OptionLine title={i18n.t("registry.class.resources.title")} icon="documents-outline"
                                    onPress={() => router.push("/registry/resources/all")} />
                                <OptionLine title={i18n.t("chat.title")} icon="chatbubbles-outline" onPress={() => router.push("/profile/chat", { withAnchor: true })} />
                            </Section>
                        </>
                    )}
                </View>}
            </View>
        </Page>
    );
}
