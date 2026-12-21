import { createContext, useContext } from "react";
import { DataManager } from "./datamanager";
import { recordIds, useLinkedRecords } from "./linkedRecords";
import { useClassData } from "./ClassContext";
import { useSubjectData } from "./SubjectMapContext";
import type { SubjectData } from "./datamanager";

const LessonDataContext = createContext<any>(null);

export function LessonDataProvider({ children }: { children: React.ReactNode }) {
    const current = useClassData().data;
    const subjects: SubjectData[] = useSubjectData().subjects;
    const ids = recordIds(current.lessons, ...subjects.map(subject => subject.lessons));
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

export function useLessonData() {
    const context = useContext(LessonDataContext);

    if (!context) {
        throw new Error("useLessonData must be used inside LessonDataProvider");
    }

    return context;
}
