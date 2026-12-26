import { useCallback, useState } from "react";
import { useAccountData } from "./AccountDataContext";
import { DataLoader } from "./datamanager";
import { ownerScope } from "./outbox";

type Reference = string | { _id: string };
type DataSource<T> = { app: string; db: string; default: T };

export function recordIds(...groups: (Reference[] | undefined)[]) {
    const ids = groups.flatMap(group => group?.map(item => typeof item === "string" ? item : item?._id) ?? []);
    return [...new Set(ids.filter(Boolean))];
}

// The list of references belongs to the current parent record. Keep it
// derived so changing class never shows rows from the previous class.
export function useLinkedRecords<T>(keys: DataSource<T>, field: string, ids: string[]) {
    const account = useAccountData();
    const owner = ownerScope(account.data);
    const [version, setVersion] = useState(0);
    const references = JSON.stringify(ids);
    type Cache = { owner: string; references: string; values: Record<string, T | null> };
    const [cache, setCache] = useState<Cache>({ owner, references, values: {} });

    // A withdrawn grant can later be restored under the same ID. Retain
    // only uninterrupted references, never a previous member's records.
    if (cache.owner !== owner || cache.references !== references) {
        const values: Cache["values"] = {};
        if (cache.owner === owner) {
            for (const id of ids) {
                if (cache.values[id] !== undefined) values[id] = cache.values[id];
            }
        }
        setCache({ owner, references, values });
    }

    const receive = useCallback((id: string, entry: { data: T } | null) => {
        const value = entry?.data ?? null;
        setCache(previous => {
            if (previous.owner !== owner || previous.values[id] === value) return previous;
            return { ...previous, values: { ...previous.values, [id]: value } };
        });
    }, [owner]);

    const map: Record<string, T> = {};
    const missing: string[] = [];
    let loading = false;
    for (const id of ids) {
        const record = cache.owner === owner ? cache.values[id] : undefined;
        if (record) map[id] = record;
        else missing.push(id);
        if (record === undefined) loading = true;
    }

    const reload = useCallback(() => setVersion(previous => previous + 1), []);
    const loaders = ids.map(id => (
        <DataLoader key={owner + ":" + id + ":" + version}
            id={id} keys={keys} body={{ [field]: id }} onLoad={receive} onUnavailable={receive} />
    ));

    return { map, records: Object.values(map), missing, loading, loaders, reload };
}
