import { createContext, useContext } from "react";
import { DataManager } from "./datamanager";
import { useRecords, useRequested } from "./recordDemand";
import { recordIds, useLinkedRecords } from "./linkedRecords";
import { useClassSource } from "./ClassContext";

const SubjectDataContext = createContext<any>(null);

export function SubjectDataProvider({ children }: { children: React.ReactNode }) {
    const current = useClassSource().data;
    const active = useRequested("subjects");
    const ids = active ? recordIds(current.subjects) : [];
    const { map, records, missing, loading, loaders, reload } = useLinkedRecords(DataManager.subjectData, "subjectid", ids);

    return (
        <SubjectDataContext.Provider value={{
            subjects: records, subjectMap: map, unloadedSubjects: missing, reload, loading,
        }}>
            {loaders}
            {children}
        </SubjectDataContext.Provider>
    );
}

export function useSubjectSource() {
    const context = useContext(SubjectDataContext);

    if (!context) {
        throw new Error("useSubjectData must be used inside SubjectDataProvider");
    }

    return context;
}

export function useSubjectData(enabled = true) {
    useRecords("subjects", enabled);
    return useSubjectSource();
}
