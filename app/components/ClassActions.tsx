import { View } from "react-native";
import { router } from "expo-router";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import type { Agenda } from "./Agenda";
import { Disclosure, OptionLine } from "./OptionList";
import { Action, Note, Section } from "./SchoolControls";
import { openPlan } from "./PersonalEditor";
import { useCanQueue } from "./QueuedWork";

const t = (key: string) => i18n.t("agenda." + key);

export default function ClassActions({ agenda }: { agenda: Agenda }) {
    const { serverReachable } = useNetworkContext();
    const canQueue = useCanQueue();
    const { canEdit, classid, local, subjects, group, loading } = agenda;
    if (!classid || loading || group._id !== classid) return null;
    const enabled = local || !!serverReachable || canQueue;
    const addSubject = () => router.push({ pathname: "/modal/subject/[action]", params: { action: "create", classid } });
    const addLesson = (mode: "lesson" | "exam" | "scheduled") => router.push({
        pathname: "/modal/lesson/[action]", params: { action: "create", classid, mode },
    });
    if (canEdit && !subjects.length && !agenda.incomplete) {
        return (
            <Section title={t("first")} icon="book-outline">
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
                    <View style={{ flexGrow: 1, flexBasis: 390, maxWidth: "100%" }}>
                        <Note>{t(local ? "firstHint" : "teacherHint")}</Note>
                    </View>
                    <Action label={t("addSubject")} primary icon="add-circle-outline" disabled={!enabled} onPress={addSubject} />
                    {local && <Action label={i18n.t("sampleClass.try")} plain icon="play-circle-outline"
                        onPress={() => router.push("/sample-class")} />}
                </View>
                {!enabled && <Note>{i18n.t("commonActions.unavailable")}</Note>}
            </Section>
        );
    }

    return (
        <Section>
            <Disclosure title={t(canEdit ? "addWork" : "addPersonal")} icon="add-circle-outline">
                {canEdit && <>
                    <OptionLine title={t("addLesson")} icon="easel-outline" disabled={!enabled} onPress={() => addLesson("lesson")} />
                    <OptionLine title={t("addHomework")} icon="book-outline" disabled={!enabled}
                        onPress={() => router.push({ pathname: "/modal/homework/[action]", params: { action: "create", classid } })} />
                    <OptionLine title={t("addExam")} icon="school-outline" disabled={!enabled} onPress={() => addLesson("exam")} />
                    {!local && <OptionLine title={i18n.t("booking.scheduled")} icon="calendar-outline"
                        disabled={!serverReachable} onPress={() => addLesson("scheduled")} />}
                    <OptionLine title={t("addSubject")} icon="library-outline" disabled={!enabled} onPress={addSubject} />
                    {!enabled && <Note>{i18n.t("commonActions.unavailable")}</Note>}
                </>}
                <OptionLine title={t("ownHomework")} icon="lock-closed-outline" onPress={() => openPlan({ add: "homework" })} />
                <OptionLine title={t("ownExam")} icon="lock-closed-outline" onPress={() => openPlan({ add: "exam" })} />
            </Disclosure>
        </Section>
    );
}
