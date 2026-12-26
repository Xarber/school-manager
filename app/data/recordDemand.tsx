import { useFocusEffect } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAccountData } from "./AccountDataContext";
import { useUserData } from "./UserDataContext";
import { ownerScope } from "./outbox";

// Only a screen can request data. Providers merely observe these dependencies,
// so mounting the entire provider tree doesn't start a download for each list.
const sources = {
    group: ["group"],
    subjects: ["group", "subjects"],
    homework: ["group", "subjects", "homework"],
    lessons: ["group", "subjects", "lessons"],
    seats: ["group", "subjects", "lessons", "seats"],
    notices: ["group", "notices"],
    personal: ["personal"],
} as const;

type Source = keyof typeof sources;

function readers() {
    const counts = new Map<string, number>();
    const listeners = new Set<() => void>();

    function change(keys: string[], amount: number) {
        let changed = false;
        for (const key of keys) {
            const count = counts.get(key) || 0;
            if (count + amount) counts.set(key, count + amount);
            else counts.delete(key);
            if (!count || !counts.has(key)) changed = true;
        }
        if (changed) listeners.forEach(notify => notify());
    }

    return {
        load(scope: string, source: Source) {
            const keys = sources[source].map(name => scope + ":" + name);
            change(keys, 1);
            return () => change(keys, -1);
        },
        requested: (scope: string, source: Source) => counts.has(scope + ":" + source),
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
    };
}

type Demand = { store: ReturnType<typeof readers>; owner: string; group: string };
const DemandContext = createContext<Demand | null>(null);

export function RecordDemandProvider({ children }: { children: React.ReactNode }) {
    const [store] = useState(readers);
    const owner = ownerScope(useAccountData().data);
    const classid = useUserData().data.settings?.activeClassId || "";
    const group = JSON.stringify([owner, classid]);
    return <DemandContext.Provider value={{ store, owner, group }}>{children}</DemandContext.Provider>;
}

function useDemand(source: Source) {
    const demand = useContext(DemandContext);
    if (!demand) throw new Error("Missing RecordDemandProvider");
    return { store: demand.store, scope: source === "personal" ? demand.owner : demand.group };
}

export function useRequested(source: Source) {
    const { store, scope } = useDemand(source);
    return useSyncExternalStore(store.subscribe, () => store.requested(scope, source), () => false);
}

export function useRecords(source: Source, enabled = true) {
    const { store, scope } = useDemand(source);
    const release = useRef<(() => void) | null>(null);

    // Keep an open editor and its subscriptions intact under a sheet. A
    // retained tab needs to regain focus before reading a different class.
    useEffect(() => () => {
        release.current?.();
        release.current = null;
    }, [store, source, scope, enabled]);

    useFocusEffect(useCallback(() => {
        if (enabled) release.current ??= store.load(scope, source);
    }, [store, source, scope, enabled]));
}
