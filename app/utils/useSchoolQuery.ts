import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useSchoolApi, messageFor, temporaryFailure, ApiError, type AccountScope } from "./useSchoolApi";

type QueryState<T> = {
    key: string;
    version: number;
    request: ReturnType<typeof useSchoolApi>;
    data?: T;
    pending?: boolean;
    temporary?: boolean;
    error?: string;
};

// A class, school or session switch invalidates both the visible data and
// any older response in flight. Screens refetch when navigated back to.
export function useSchoolQuery<T>(path: string, body: object | null = null, enabled = true, scope?: AccountScope) {
    const request = useSchoolApi(scope);
    const [state, setState] = useState<QueryState<T>>();
    const [version, setVersion] = useState(0);
    const serialized = JSON.stringify(body);
    const key = path + ":" + serialized;
    const reload = useCallback(() => setVersion(value => value + 1), []);

    useFocusEffect(useCallback(() => {
        if (!enabled) return;
        const controller = new AbortController();
        const { signal } = controller;
        const run = async () => {
            await Promise.resolve();
            if (signal.aborted) return;
            setState(last => ({
                key, version, request, pending: true,
                data: last?.key === key && last.request === request ? last.data : undefined,
            }));
            try {
                const data = await request<T>(path, JSON.parse(serialized), signal);
                if (!signal.aborted) setState({ key, version, request, data });
            } catch (error) {
                if (!signal.aborted) setState({ key, version, request, error: messageFor(error), temporary: temporaryFailure(error) });
            }
        };
        void run();
        return () => controller.abort();
    }, [key, request, path, serialized, version, enabled]));

    const current = state?.key === key && state.request === request && enabled ? state : undefined;
    const loading = enabled && (!current || current.version !== version || !!current.pending);
    return { data: current?.data, error: current?.error, temporary: current?.temporary, loading, reload };
}

// Disable duplicate actions immediately, even before React updates the button.
export function useSchoolAction(scope?: AccountScope) {
    const request = useSchoolApi(scope);
    const lock = useRef(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const run = useCallback(async <T>(operation: () => Promise<T>, explain?: (error: ApiError) => string | undefined) => {
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        setError("");
        try {
            return await operation();
        } catch (cause) {
            const message = cause instanceof ApiError && explain ? explain(cause) : undefined;
            setError(message || messageFor(cause));
        } finally {
            setBusy(false);
            lock.current = false;
        }
    }, []);
    return { busy, error, run, request, clear: () => setError("") };
}
