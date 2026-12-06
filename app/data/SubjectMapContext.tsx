import { DataLoader, DataManager, SubjectData } from "@/data/datamanager";
import { createContext, useContext, useState } from "react";
import { useClassData } from "./ClassContext";

const SubjectDataContext = createContext<any>(null);

export function SubjectDataProvider({ children }: { children: React.ReactNode }) {
    const classData = useClassData();
    const [subjectMap, setSubjectMap] = useState(({} as {[key: string]: SubjectData}));
    const [reloadToken, setReloadToken] = useState(0);
    const subjectIds = (classData.data.subjects ?? []).map((subject: string | SubjectData) =>
        typeof subject === "string" ? subject : subject._id);
    const subjects = (subjectIds as string[]).map(id => subjectMap[id]).filter(Boolean);
    const unloadedSubjects = (subjectIds as string[]).filter(id => !subjectMap[id]);

    const reload = () => {
        setSubjectMap({});
        setReloadToken(prev => prev + 1);
    }

    return (
        <SubjectDataContext.Provider value={{subjects, unloadedSubjects, subjectMap, reload, loading: unloadedSubjects.length > 0}}>
            {subjectIds.map((id: string) => {
                return (
                    <DataLoader
                        key={`${id}-${reloadToken}`}
                        id={id}
                        keys={DataManager.subjectData}
                        body={{ subjectid: id }}
                        onLoad={(id, subjectdata) =>
                            setSubjectMap(prev => {
                                if (prev[id]?._id === subjectdata.data?._id && prev[id]?.editedAt === subjectdata.data?.editedAt) {
                                    return prev;
                                }
                                return {
                                    ...prev,
                                    [id]: subjectdata.data
                                };
                            })
                        }
                    />
                )
            })}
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