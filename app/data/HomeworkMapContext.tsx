import { createContext, useContext } from "react";
import { DataManager } from "./datamanager";
import { useRecords, useRequested } from "./recordDemand";
import { recordIds, useLinkedRecords } from "./linkedRecords";
import { useClassSource } from "./ClassContext";
import { useSubjectSource } from "./SubjectMapContext";
import type { SubjectData } from "./datamanager";

const HomeworkDataContext = createContext<any>(null);

export function HomeworkDataProvider({ children }: { children: React.ReactNode }) {
    const current = useClassSource().data;
    const subjects: SubjectData[] = useSubjectSource().subjects;
    const active = useRequested("homework");
    const ids = active ? recordIds(current.homework, ...subjects.map(subject => subject.homework)) : [];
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

export function useHomeworkData(enabled = true) {
    useRecords("homework", enabled);
    const context = useContext(HomeworkDataContext);

    if (!context) {
        throw new Error("useHomeworkData must be used inside HomeworkDataProvider");
    }

    return context;
}
