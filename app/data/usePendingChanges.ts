// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from "react";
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

// Notices and seat requests have only one outstanding decision per record.
// Reload the live result after the queue changes in this window or another.
export function usePendingSubmission(path: string, field: string, id: string, reload: () => void) {
    const queue = usePendingChanges();
    const item = queue?.changes.find(change => change.submission && change.path === path && change.body[field] === id);
    const previous = useRef<string | undefined>(undefined);

    useEffect(() => {
        if (!queue || queue.failed) return;
        if (previous.current === id && !item) reload();
        previous.current = item ? id : undefined;
    }, [queue, id, item, reload]);

    return { item, ready: Boolean(queue && !queue.failed), failed: queue?.failed };
}
