import { createContext, useContext } from "react";
import { DataManager } from "./datamanager";
import { useRecords, useRequested } from "./recordDemand";
import { recordIds, useLinkedRecords } from "./linkedRecords";
import { useLessonSource } from "./LessonMapContext";
import type { LessonData } from "./datamanager";

const LessonScheduleDataContext = createContext<any>(null);

export function LessonScheduleDataProvider({ children }: { children: React.ReactNode }) {
    const lessons: LessonData[] = useLessonSource().lessons;
    const active = useRequested("seats");
    const ids = active ? recordIds(lessons.filter(lesson => lesson.scheduled && lesson.schedule)) : [];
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

export function useLessonScheduleData(enabled = true) {
    useRecords("seats", enabled);
    const context = useContext(LessonScheduleDataContext);

    if (!context) {
        throw new Error("useLessonScheduleData must be used inside LessonScheduleDataProvider");
    }

    return context;
}
