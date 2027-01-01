import { createContext, useContext, useMemo } from "react";
import { useRecords } from "./recordDemand";
import { useClassSource } from "./ClassContext";
import { useUserData } from "./UserDataContext";
import { Member, rosterMembers } from "./register";
import type { ClassData } from "./datamanager";

type MemberReference = string | { _id: string } | null | undefined;
type Directory = {
    classmates: Member[];
    classmateMap: Record<string, Member>;
    findMember: (person: MemberReference) => Member | undefined;
    reload: () => Promise<void>;
    loading: boolean;
};

const ClassmateDataContext = createContext<Directory | null>(null);

export function useClassDirectory({ students, teachers }: ClassData) {
    const user = useUserData();
    const self = user.data.userInfo?._id;

    // Lessons and notices refer to people by ID. They share the same
    // display names and never need a separate lookup for each classmate.
    return useMemo(() => {
        const members = rosterMembers([...students, ...teachers]);
        const byId = new Map(members.map(person => [person._id, person]));
        const classmates = members.filter(person => person._id !== self);
        const classmateMap = Object.fromEntries(classmates.map(person => [person._id, person]));
        const findMember = (person: MemberReference) => {
            const id = typeof person === "string" ? person : person?._id;
            return id ? byId.get(id) : undefined;
        };
        return { classmates, classmateMap, findMember };
    }, [students, teachers, self]);
}

export function ClassmateDataProvider({ children }: { children: React.ReactNode }) {
    const current = useClassSource();
    const directory = useClassDirectory(current.data);
    return (
        <ClassmateDataContext.Provider value={{ ...directory, reload: current.load, loading: current.loading }}>
            {children}
        </ClassmateDataContext.Provider>
    );
}

export function useClassmateData() {
    useRecords("group");
    const context = useContext(ClassmateDataContext);
    if (!context) throw new Error("Missing ClassmateDataProvider");
    return context;
}
