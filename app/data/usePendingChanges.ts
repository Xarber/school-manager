// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useMemo, useRef, useState } from "react";
import { useAccountData } from "./AccountDataContext";
import { Change, onQueueChange, pendingChanges, queueKey } from "./outbox";

export function usePendingChanges() {
    const { data: account } = useAccountData();
    const [state, setState] = useState<{ owner: string; changes: Change[]; failed?: boolean }>();

    useEffect(() => {
        let version = 0;
        const owner = queueKey(account);
        const read = async () => {
            const request = ++version;
            try {
                const changes = await pendingChanges(account);
                if (request === version) setState({ owner, changes });
            } catch {
                if (request === version) setState({ owner, changes: [], failed: true });
            }
        };
        void read();
        const stop = onQueueChange(read);
        return () => { version++; stop(); };
    }, [account]);
    return state?.owner === queueKey(account) ? state : undefined;
}

// Refresh after a delivery or cancellation, including from another tab.
// Watching IDs also catches a send and a new submission in one update.
export function usePendingList(matches: (item: Change) => boolean, reload: () => void) {
    const queue = usePendingChanges();
    const items = useMemo(() => queue?.changes.filter(item => item.submission && matches(item)) ?? [], [queue, matches]);
    const previous = useRef<string[]>([]);
    useEffect(() => {
        if (!queue || queue.failed) return;
        const present = new Set(queue.changes.map(item => item.id));
        if (previous.current.some(id => !present.has(id))) reload();
        previous.current = items.map(item => item.id);
    }, [queue, items, reload]);
    return { items, ready: Boolean(queue && !queue.failed), failed: queue?.failed };
}

// Notices and seat requests have only one outstanding decision per record.
// Reload the live result after the queue changes in this window or another.
export function usePendingSubmission(path: string, field: string, id: string, reload: () => void) {
    const { items, ...status } = usePendingList(change => change.path === path && change.body[field] === id, reload);
    return { item: items[0], ...status };
}
