import { createContext, useContext } from "react";
import { DataManager } from "./datamanager";
import { recordIds, useLinkedRecords } from "./linkedRecords";
import { useLessonData } from "./LessonMapContext";
import type { LessonData } from "./datamanager";

const LessonScheduleDataContext = createContext<any>(null);

export function LessonScheduleDataProvider({ children }: { children: React.ReactNode }) {
    const lessons: LessonData[] = useLessonData().lessons;
    const ids = recordIds(lessons.filter(lesson => lesson.scheduled && lesson.schedule));
    const { map, records, missing, loading, loaders, reload } = useLinkedRecords(DataManager.lessonScheduleData, "lessonid", ids);

    return (
        <LessonScheduleDataContext.Provider value={{
            lessonSchedules: records, lessonScheduleMap: map, unloadedLessonSchedules: missing, reload, loading,
        }}>
            {loaders}
            {children}
        </LessonScheduleDataContext.Provider>
    );
}

export function useLessonScheduleData() {
    const context = useContext(LessonScheduleDataContext);

    if (!context) {
        throw new Error("useLessonScheduleData must be used inside LessonScheduleDataProvider");
    }

    return context;
}
