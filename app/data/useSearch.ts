import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import type { StoredAccount } from "@/utils/accountStorage";
import { useAccountData } from "./AccountDataContext";
import { useUserData } from "./UserDataContext";
import { usePersonal } from "./PersonalContext";
import { DataManager, UserData } from "./datamanager";
import { ownerScope } from "./outbox";
import { readIndex, Source } from "./search";
import { watchLocalClass } from "./localClass";
import { watchRefresh } from "./sync";

type Index = { revision: number; owner: string; user: UserData; rows: Source[]; failed?: boolean };

export function useSearch() {
    const { data: account, loading }: { data: StoredAccount; loading: boolean } = useAccountData();
    const user = useUserData();
    const { entries, loading: fetching } = usePersonal();
    const [snapshot, setSnapshot] = useState<Index>();
    const [revision, setRevision] = useState(0);
    const reload = useCallback(() => setRevision(id => id + 1), []);
    const owner = ownerScope(account);
    const ready = !loading && !user.loading && !fetching;

    useFocusEffect(useCallback(() => {
        if (!ready) return;
        const controller = new AbortController();
        const { signal } = controller;
        const unwatch = watchRefresh(reload);
        const unsubscribe = watchLocalClass(reload);
        const read = async () => {
            try {
                const rows = await readIndex(DataManager.appkey, account, user.data, entries, signal);
                if (!signal.aborted) setSnapshot({ owner, revision, user: user.data, rows });
            } catch {
                if (!signal.aborted) setSnapshot({ owner, revision, user: user.data, rows: [], failed: true });
            }
        };
        void read();
        return () => { controller.abort(); unwatch(); unsubscribe(); };
    }, [account, entries, owner, ready, reload, revision, user.data]));

    const current = ready && snapshot?.owner === owner && snapshot.revision === revision && snapshot.user === user.data ? snapshot : null;
    return { rows: current?.rows || [], loading: !current, failed: current?.failed, reload };
}
