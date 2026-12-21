import { createContext, useContext } from "react";
import { DataManager } from "./datamanager";
import { recordIds, useLinkedRecords } from "./linkedRecords";
import { useClassData } from "./ClassContext";
import { useSubjectData } from "./SubjectMapContext";
import type { SubjectData } from "./datamanager";

const HomeworkDataContext = createContext<any>(null);

export function HomeworkDataProvider({ children }: { children: React.ReactNode }) {
    const current = useClassData().data;
    const subjects: SubjectData[] = useSubjectData().subjects;
    const ids = recordIds(current.homework, ...subjects.map(subject => subject.homework));
    const { map, records, missing, loading, loaders, reload } = useLinkedRecords(DataManager.homeworkData, "homeworkid", ids);

    return (
        <HomeworkDataContext.Provider value={{
            homework: records, homeworkMap: map, unloadedHomework: missing, reload, loading,
        }}>
            {loaders}
            {children}
        </HomeworkDataContext.Provider>
    );
}

export function useHomeworkData() {
    const context = useContext(HomeworkDataContext);

    if (!context) {
        throw new Error("useHomeworkData must be used inside HomeworkDataProvider");
    }

    return context;
}
