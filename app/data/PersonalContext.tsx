import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useNetworkContext } from "@/constants/NetworkContext";
import { readAccount, StoredAccount } from "@/utils/accountStorage";
import { useSchoolApi } from "@/utils/useSchoolApi";
import { useAccountData } from "./AccountDataContext";
import { useUserData } from "./UserDataContext";
import { DataManager } from "./datamanager";
import { cacheKeyFor, onQueueChange, ownerScope } from "./outbox";
import { watchOtherTabs } from "./storageTransactions";
import { Category, Draft, mergeEntries, PersonalEntry, readEntries, writeEntry } from "./personal";
import { useRecords, useRequested } from "./recordDemand";
import { syncNow, watchRefresh } from "./sync";

const prefix = DataManager.appkey;
const categories: Category[] = ["planner", "study"];

type Snapshot = { owner: string; entries: Draft[]; unavailable?: boolean };
type PersonalState = {
    entries: Draft[];
    loading: boolean;
    unavailable: boolean;
    stale: boolean;
    save: (item: Draft) => Promise<void>;
    refresh: () => void;
};

const PersonalContext = createContext<PersonalState | null>(null);

export function PersonalProvider({ children }: { children: React.ReactNode }) {
    const { data: account, loading }: { data: StoredAccount; loading: boolean } = useAccountData();
    const { data: user } = useUserData();
    const { serverPath } = useNetworkContext();
    const api = useSchoolApi();
    const owner = ownerScope(account);
    const active = useRequested("personal");
    const [snapshot, setSnapshot] = useState<Snapshot>();
    const [stale, setStale] = useState(false);
    const [refreshId, setRefreshId] = useState(0);
    const revision = useRef(0);
    const refresh = useCallback(() => setRefreshId(id => id + 1), []);
    const planner = user.syncOptions?.planner !== false;
    const study = user.syncOptions?.study !== false;
    const online = !!(serverPath && account.active && account.xcenter && serverPath === account.origin);

    const local = useCallback(async () => {
        const read = ++revision.current;
        try {
            const entries = await readEntries(prefix, account);
            if (revision.current === read) setSnapshot({ owner, entries });
        } catch {
            if (revision.current === read) setSnapshot({ owner, entries: [], unavailable: true });
        }
    }, [account, owner]);

    useEffect(() => {
        if (!active || loading) return;
        let mounted = true;
        queueMicrotask(() => { if (mounted) void local(); });
        const queue = onQueueChange(() => void local());
        const suffix = cacheKeyFor("", account);
        const changed = watchOtherTabs(key => {
            if (key.startsWith(prefix + ":personal:") && key.endsWith(suffix)) void local();
        });
        const updates = watchRefresh(key => {
            if (!key) refresh();
            else if (key.startsWith(prefix + ":personal:")) void local();
        });
        return () => { mounted = false; queue(); changed(); updates(); };
    }, [account, active, local, loading, refresh]);

    useEffect(() => {
        if (!active || !online || loading) return;
        const controller = new AbortController();
        const { signal } = controller;
        const options = { planner, study };
        const fetchEntries = async () => {
            let failed = false;
            for (const category of categories) {
                if (signal.aborted || !options[category]) continue;
                try {
                    const reply = await api<{ data: PersonalEntry[] }>("personal/list", { category }, signal);
                    if (!signal.aborted) await mergeEntries(prefix, account, category, reply.data);
                } catch { failed = true; }
            }
            if (!signal.aborted) {
                setStale(failed);
                await local();
            }
        };
        void fetchEntries();
        return () => controller.abort();
    }, [active, online, loading, api, account, local, planner, study, refreshId]);

    const save = useCallback(async (item: Draft) => {
        const current = await readAccount(DataManager.accountData.app);
        if (current.token !== account.token || ownerScope(current) !== owner) throw new Error("Account changed");
        await writeEntry(prefix, current, item);
        await local();
        if (online) void syncNow(false).catch(() => setStale(true));
    }, [account.token, owner, local, online]);

    const current = active && snapshot?.owner === owner && !loading ? snapshot : null;
    return (
        <PersonalContext.Provider value={{
            entries: current?.entries ?? [], loading: !current, unavailable: !!current?.unavailable,
            stale: !!account.xcenter && (!online || stale), save, refresh,
        }}>
            {children}
        </PersonalContext.Provider>
    );
}

export function usePersonal(enabled = true) {
    useRecords("personal", enabled);
    const state = useContext(PersonalContext);
    if (!state) throw new Error("Missing PersonalProvider");
    return state;
}
