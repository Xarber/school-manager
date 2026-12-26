import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { recheckLiveWork } from "./sync";
import { useClassData } from "./ClassContext";
import { useUserData } from "./UserDataContext";
import { useSubjectData } from "./SubjectMapContext";
import { useHomeworkData } from "./HomeworkMapContext";
import { useLessonData } from "./LessonMapContext";
import { useLessonScheduleData } from "./LessonScheduleContext";
import { usePersonal } from "./PersonalContext";
import { assembleAgenda } from "./agenda";
import { ClassData, SubjectData } from "./datamanager";
import { localClassId } from "./localClass";
import { recordIds } from "./linkedRecords";

export function useAgenda() {
    const user = useUserData();
    const current = useClassData();
    const group: ClassData = current.data;
    const subjects = useSubjectData();
    const homework = useHomeworkData();
    const lessons = useLessonData();
    const schedules = useLessonScheduleData();
    const personal = usePersonal();
    const [refreshing, setRefreshing] = useState(false);
    const member: string = user.data.userInfo?._id;
    const classid: string = user.data.settings?.activeClassId || "";
    const local = classid === localClassId;
    useFocusEffect(useCallback(() => {
        if (!local && classid) void recheckLiveWork();
    }, [classid, local]));

    const teacher = !!member && recordIds(group.teachers).includes(member);
    const loading = user.loading || current.loading || subjects.loading || homework.loading || lessons.loading
        || schedules.loading || personal.loading;
    const incomplete = !loading && (subjects.unloadedSubjects.length || homework.unloadedHomework.length
        || lessons.unloadedLessons.length || schedules.unloadedLessonSchedules.length);
    const items = assembleAgenda({
        classid, member, teacher, subjects: subjects.subjects, homework: homework.homework, lessons: lessons.lessons,
        completed: user.data.completedhomework || [], schedules: schedules.lessonScheduleMap, personal: personal.entries,
    });
    const reload = async () => {
        setRefreshing(true);
        try {
            await Promise.all([user.load(true), current.load(true)]);
            subjects.reload();
            homework.reload();
            lessons.reload();
            schedules.reload();
            personal.refresh();
        } finally {
            setRefreshing(false);
        }
    };
    return {
        classid, group, local, teacher, canEdit: local || teacher, items, loading,
        incomplete: !!incomplete, refreshing, reload, subjects: subjects.subjects as SubjectData[],
    };
}
