import { createContext, useContext } from "react";
import { DataManager } from "./datamanager";
import { useRecords, useRequested } from "./recordDemand";
import { recordIds, useLinkedRecords } from "./linkedRecords";
import { useClassSource } from "./ClassContext";

const ComunicationDataContext = createContext<any>(null);

export function ComunicationDataProvider({ children }: { children: React.ReactNode }) {
    const current = useClassSource().data;
    const active = useRequested("notices");
    const ids = active ? recordIds(current.comunications) : [];
    const { map, records, missing, loading, loaders, reload } = useLinkedRecords(DataManager.comunicationData, "comunicationid", ids);

    return (
        <ComunicationDataContext.Provider value={{
            comunications: records, comunicationMap: map, unloadedComunications: missing, reload, loading,
        }}>
            {loaders}
            {children}
        </ComunicationDataContext.Provider>
    );
}

export function useComunicationData(enabled = true) {
    useRecords("notices", enabled);
    const context = useContext(ComunicationDataContext);

    if (!context) {
        throw new Error("useComunicationData must be used inside ComunicationDataProvider");
    }

    return context;
}
