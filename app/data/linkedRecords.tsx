import { useCallback, useMemo, useState } from "react";
import { useAccountData } from "./AccountDataContext";
import { DataLoader } from "./datamanager";
import { ownerScope } from "./outbox";

type Reference = string | { _id: string };
type DataSource<T> = { app: string; db: string; default: T };
type Link = { id: string };
type Cache<T> = {
    owner: string;
    references: string;
    links: Map<string, Link>;
    values: Map<Link, T | null>;
};

export function recordIds(...groups: (Reference[] | undefined)[]) {
    const ids = groups.flatMap(group => group?.map(item => typeof item === "string" ? item : item?._id) ?? []);
    return [...new Set(ids.filter(Boolean))];
}

// A withdrawn grant can later be restored under the same ID. Only a
// continuous reference keeps its identity, including replies still in flight.
function reconcile<T>(owner: string, ids: string[], references: string, previous?: Cache<T>): Cache<T> {
    const links = new Map<string, Link>();
    const values = new Map<Link, T | null>();
    for (const id of ids) {
        const link = previous?.owner === owner && previous.links.get(id);
        links.set(id, link || { id });
        if (link) {
            const value = previous.values.get(link);
            if (value !== undefined) values.set(link, value);
        }
    }
    return { owner, references, links, values };
}

// Cached rows often arrive in the same commit. Copy the map once for the
// whole group instead of once for each lesson in the school year.
function collect<T>(links: Map<string, Link>, publish: (batch: Map<Link, T | null>) => void) {
    let pending = new Map<Link, T | null>();
    return (id: string, entry: { data: T } | null) => {
        const link = links.get(id);
        if (!link) return;
        if (!pending.size) queueMicrotask(() => {
            const batch = pending;
            pending = new Map();
            publish(batch);
        });
        pending.set(link, entry?.data ?? null);
    };
}

export function useLinkedRecords<T>(keys: DataSource<T>, field: string, ids: string[]) {
    const account = useAccountData();
    const owner = ownerScope(account.data);
    const [version, setVersion] = useState(0);
    const references = JSON.stringify(ids);
    const [cache, setCache] = useState(() => reconcile<T>(owner, ids, references));
    if (cache.owner !== owner || cache.references !== references) {
        setCache(reconcile(owner, ids, references, cache));
    }

    const { links, values } = cache;
    const receive = useMemo(() => collect<T>(links, batch => {
        setCache(previous => {
            let next = previous.values;
            for (const [link, value] of batch) {
                if (previous.links.get(link.id) !== link || previous.values.get(link) === value) continue;
                if (next === previous.values) next = new Map(next);
                next.set(link, value);
            }
            return next === previous.values ? previous : { ...previous, values: next };
        });
    }), [links]);

    const result = useMemo(() => {
        const map: Record<string, T> = Object.create(null);
        const records: T[] = [];
        const missing: string[] = [];
        for (const link of links.values()) {
            const record = values.get(link);
            if (record) {
                map[link.id] = record;
                records.push(record);
            } else missing.push(link.id);
        }
        return { map, records, missing, loading: values.size < links.size };
    }, [links, values]);

    const reload = useCallback(() => setVersion(previous => previous + 1), []);
    const loaders = useMemo(() => Array.from(links.keys(), id => (
        <DataLoader key={owner + ":" + id + ":" + version}
            id={id} owner={owner} keys={keys} body={{ [field]: id }} onLoad={receive} onUnavailable={receive} />
    )), [links, owner, version, keys, field, receive]);

    return { ...result, loaders, reload };
}
