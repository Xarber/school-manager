import { DataManager, useAppDataSync } from "@/data/datamanager";
import { createContext, useContext } from "react";
import { useRecords, useRequested } from "./recordDemand";
import { useUserData } from "./UserDataContext";

const ClassDataContext = createContext<any>(null);

export function ClassDataProvider({ children }: { children: React.ReactNode }) {
    const userData = useUserData();
    const active = useRequested("group");
    const selected = userData.data?.settings?.activeClassId;
    const classid = active ? selected : "";

    const classData = useAppDataSync(
        classid ? DataManager.classData.db : null,
        classid ? `${DataManager.classData.app}:${classid}` : null,
        DataManager.classData.default,
        { classid }
    );

    return (
        <ClassDataContext.Provider value={{ ...classData, loading: classData.loading || !!selected && !active }}>
            {children}
        </ClassDataContext.Provider>
    );
}

export function useClassSource() {
    const context = useContext(ClassDataContext);

    if (!context) {
        throw new Error("useClassData must be used inside ClassDataProvider");
    }

    return context;
}

export function useClassData() {
    useRecords("group");
    return useClassSource();
}
