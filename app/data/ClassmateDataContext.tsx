import { createContext, useContext } from "react";
import { useRecords } from "./recordDemand";
import { useClassSource } from "./ClassContext";
import type { UserInfo } from "./datamanager";
import { useUserData } from "./UserDataContext";

const ClassmateDataContext = createContext<any>(null);

export function ClassmateDataProvider({ children }: { children: React.ReactNode }) {
    const user = useUserData();
    const current = useClassSource();
    // The roster already contains display names. Avoid one extra network
    // request per member on every launch.
    const classmates = [...current.data.students, ...current.data.teachers].filter((member): member is UserInfo =>
        Boolean(member?._id) && member._id !== user.data.userInfo?._id);
    const classmateMap = Object.fromEntries(classmates.map(member => [member._id, member]));

    return (
        <ClassmateDataContext.Provider value={{
            classmates, classmateMap, unloadedClassmates: [], reload: current.load, loading: current.loading,
        }}>
            {children}
        </ClassmateDataContext.Provider>
    );
}

export function useClassmateData() {
    useRecords("group");
    const context = useContext(ClassmateDataContext);

    if (!context) {
        throw new Error("useClassmateData must be used inside ClassmateDataProvider");
    }

    return context;
}
