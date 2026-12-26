import { useLocalSearchParams } from "expo-router";
import { AgendaStatus } from "@/components/Agenda";
import RegistryList from "@/components/RegistryList";
import { Note, Page, Section } from "@/components/SchoolControls";
import ExamSchedule from "@/components/ExamSchedule";
import EditClasswork from "@/components/EditClasswork";
import i18n from "@/constants/i18n";
import { useAgenda } from "@/data/useAgenda";
import { useLessonData } from "@/data/LessonMapContext";
import type { LessonData, UserInfo } from "@/data/datamanager";
import { refId } from "@/data/agenda";
import { memberLabel } from "@/data/register";

function LessonDetails({ id }: { id: string }) {
    const agenda = useAgenda("lessons");
    const lesson: LessonData | undefined = useLessonData().lessonMap[id];
    const item = agenda.items.find(entry => entry.id === id && !entry.personal);
    const teachers = agenda.group.teachers as (UserInfo | string)[];
    const teacher = lesson && teachers.find((member): member is UserInfo => typeof member !== "string"
        && !!lesson.teacher && member._id === refId(lesson.teacher));

    return (
        <Page title={i18n.t(lesson?.isExam ? "registry.lessons.exam" : "planner.lesson")} refresh={agenda}>
            <AgendaStatus agenda={agenda} />
            {lesson && item ? (
                <>
                    <Section title={lesson.title} icon={lesson.isExam ? "school-outline" : "easel-outline"}>
                        {!!item.subject && <Note strong>{item.subject}</Note>}
                        {teacher && <Note>{memberLabel(teacher)}</Note>}
                        {(!item.scheduled || item.booked) && (
                            <Note>{item.date.toLocaleString(i18n.locale, { dateStyle: "long", timeStyle: "short" })}</Note>
                        )}
                        {!!lesson.room && <Note>{lesson.room}</Note>}
                        {!!lesson.description && <Note>{lesson.description}</Note>}
                        <EditClasswork key={item.id} item={item} record={lesson} />
                    </Section>
                    {lesson.isExam && lesson.scheduled && (
                        <ExamSchedule key={lesson._id} lesson={lesson} subjectid={item.subjectid} />
                    )}
                </>
            ) : !agenda.loading && <Note>{i18n.t("examSchedule.lessonUnavailable")}</Note>}
        </Page>
    );
}

export default function LessonsTab() {
    const { id, view } = useLocalSearchParams<{ id: string; view?: string }>();
    return id === "all" ? <RegistryList key={view} kind="lessons" /> : <LessonDetails id={id} />;
}
