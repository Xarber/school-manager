import { createContext, useContext } from "react";
import { DataManager } from "./datamanager";
import { recordIds, useLinkedRecords } from "./linkedRecords";
import { useClassData } from "./ClassContext";

const SubjectDataContext = createContext<any>(null);

export function SubjectDataProvider({ children }: { children: React.ReactNode }) {
    const current = useClassData().data;
    const ids = recordIds(current.subjects);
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

export function useSubjectData() {
    const context = useContext(SubjectDataContext);

    if (!context) {
        throw new Error("useSubjectData must be used inside SubjectDataProvider");
    }

    return context;
}
