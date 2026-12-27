// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useNetworkContext } from "@/constants/NetworkContext";
import { ApiError, useSchoolApi } from "@/utils/useSchoolApi";
import { useAccountData } from "./AccountDataContext";
import { useUserData } from "./UserDataContext";
import { localClassId } from "./localClass";
import { readLibrary, withLibrary, type LibraryPage } from "./librarySearch";
import type { Source } from "./search";

type Snapshot = {
    classid: string;
    version: number;
    request: ReturnType<typeof useSchoolApi>;
    resourceId?: string;
    items: LibraryPage["resources"];
    failed?: boolean;
};

// The query stays on the device. Fetch the active library once when a
// search begins, then match subsequent keystrokes against the same snapshot.
export function useLibraryResults(rows: Source[], enabled: boolean, resourceId?: string) {
    const { data: account } = useAccountData();
    const { data: user } = useUserData();
    const { serverPath } = useNetworkContext();
    const request = useSchoolApi();
    const active = user.settings.activeClassId;
    const group = enabled && serverPath && account.active && account.xcenter && serverPath === account.origin
        && active && active !== localClassId
        ? rows.find(row => row.kind === "class" && row.id === active) : undefined;
    const classid = group ? String(group.id) : undefined;
    const [snapshot, setSnapshot] = useState<Snapshot>();
    const [version, setVersion] = useState(0);
    const reload = useCallback(() => setVersion(value => value + 1), []);

    useFocusEffect(useCallback(() => {
        if (!classid) return;
        const controller = new AbortController();
        const { signal } = controller;
        const scope = { classid, request, resourceId, version };
        const read = (cursor?: string) => request<LibraryPage>("resources/list",
            { classid, summary: true, resourceId, cursor }, signal);

        readLibrary(read, signal, resourceId).then(items => {
            if (!signal.aborted) setSnapshot({ ...scope, items });
        }).catch(error => {
            if (signal.aborted) return;
            const missing = resourceId && error instanceof ApiError && [403, 404].includes(error.status);
            setSnapshot({ ...scope, items: [], failed: !missing });
        });
        return () => {
            controller.abort();
            setSnapshot(undefined);
        };
    }, [classid, request, resourceId, version]));

    const current = snapshot && snapshot.version === version && snapshot.classid === classid && snapshot.request === request
        && snapshot.resourceId === resourceId ? snapshot : undefined;
    return {
        rows: group ? withLibrary(rows, group, current?.items) : rows,
        loading: !!group && !current, failed: !!current?.failed, reload,
    };
}
