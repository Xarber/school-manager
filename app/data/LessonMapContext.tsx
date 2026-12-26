import { createContext, useContext } from "react";
import { DataManager } from "./datamanager";
import { useRecords, useRequested } from "./recordDemand";
import { recordIds, useLinkedRecords } from "./linkedRecords";
import { useClassSource } from "./ClassContext";
import { useSubjectSource } from "./SubjectMapContext";
import type { SubjectData } from "./datamanager";

const LessonDataContext = createContext<any>(null);

export function LessonDataProvider({ children }: { children: React.ReactNode }) {
    const current = useClassSource().data;
    const subjects: SubjectData[] = useSubjectSource().subjects;
    const active = useRequested("lessons");
    const ids = active ? recordIds(current.lessons, ...subjects.map(subject => subject.lessons)) : [];
    const { map, records, missing, loading, loaders, reload } = useLinkedRecords(DataManager.lessonData, "lessonid", ids);

    return (
        <LessonDataContext.Provider value={{
            lessons: records, lessonMap: map, unloadedLessons: missing, reload, loading,
        }}>
            {loaders}
            {children}
        </LessonDataContext.Provider>
    );
}

export function useLessonSource() {
    const context = useContext(LessonDataContext);

    if (!context) {
        throw new Error("useLessonData must be used inside LessonDataProvider");
    }

    return context;
}

export function useLessonData(enabled = true) {
    useRecords("lessons", enabled);
    return useLessonSource();
}
