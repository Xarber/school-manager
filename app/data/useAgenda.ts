import { useCallback, useMemo, useState } from "react";
import { useFocusEffect } from "expo-router";
import { recheckLiveWork } from "./sync";
import { useClassData } from "./ClassContext";
import { useUserData } from "./UserDataContext";
import { useSubjectData } from "./SubjectMapContext";
import { useHomeworkData } from "./HomeworkMapContext";
import { useLessonData } from "./LessonMapContext";
import { useLessonScheduleData } from "./LessonScheduleContext";
import { usePersonal } from "./PersonalContext";
import { assembleAgenda, examStartAt } from "./agenda";
import { ClassData, SubjectData } from "./datamanager";
import { localClassId } from "./localClass";
import { recordIds } from "./linkedRecords";

type AgendaView = "all" | "registry" | "homework" | "lessons";

export function useAgenda(view: AgendaView = "all", now?: number) {
    const withHomework = view === "all" || view === "homework";
    const withLessons = view === "all" || view === "lessons";
    const withPersonal = view === "all";
    const user = useUserData();
    const current = useClassData();
    const group: ClassData = current.data;
    const subjects = useSubjectData();
    const homework = useHomeworkData(withHomework);
    const lessons = useLessonData(withLessons);
    const schedules = useLessonScheduleData(withLessons);
    const personal = usePersonal(withPersonal);
    const [refreshing, setRefreshing] = useState(false);
    const member: string = user.data.userInfo?._id;
    const classid: string = user.data.settings?.activeClassId || "";
    const local = classid === localClassId;
    useFocusEffect(useCallback(() => {
        if (!local && classid) void recheckLiveWork();
    }, [classid, local]));

    const teacher = !!member && recordIds(group.teachers).includes(member);
    const loading = user.loading || current.loading || subjects.loading
        || (withHomework && homework.loading) || (withLessons && (lessons.loading || schedules.loading))
        || (withPersonal && personal.loading);
    const incomplete = !loading && (subjects.unloadedSubjects.length
        || (withHomework && homework.unloadedHomework.length)
        || (withLessons && (lessons.unloadedLessons.length || schedules.unloadedLessonSchedules.length)));
    const tasks = withHomework ? homework.homework : undefined;
    const lessonRows = withLessons ? lessons.lessons : undefined;
    const entries = withPersonal ? personal.entries : undefined;
    const completed = user.data.completedhomework;
    const lastStart = useMemo(() => examStartAt(schedules.lessonScheduleMap), [schedules.lessonScheduleMap]);
    const asOf = now === undefined ? undefined : lastStart(now);
    const items = useMemo(() => assembleAgenda({
        classid, member, teacher, subjects: subjects.subjects,
        homework: tasks ?? [], lessons: lessonRows ?? [], completed: completed ?? [],
        schedules: schedules.lessonScheduleMap, personal: entries ?? [],
    }, asOf), [classid, member, teacher, subjects.subjects, tasks, lessonRows, completed, schedules.lessonScheduleMap, entries, asOf]);
    const reload = async () => {
        setRefreshing(true);
        try {
            await Promise.all([user.load(true), current.load(true)]);
            subjects.reload();
            if (withHomework) homework.reload();
            if (withLessons) {
                lessons.reload();
                schedules.reload();
            }
            if (withPersonal) personal.refresh();
        } finally {
            setRefreshing(false);
        }
    };
    return {
        classid, group, local, teacher, canEdit: local || teacher, items, loading,
        incomplete: !!incomplete, refreshing, reload, subjects: subjects.subjects as SubjectData[],
    };
}
