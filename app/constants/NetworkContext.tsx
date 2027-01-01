import { dbpaths, verifyDeployment, watchServer } from "@/data/db";
import { previewHeaders } from "@/utils/previewAccess";
import { restoreServer } from "@/data/serverProfiles";
import * as NetInfo from "@react-native-community/netinfo";
import { AppState } from "react-native";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

type NetworkState = {
    ready: boolean;
    isOnline: boolean | null;
    serverReachable: boolean | null;
    uploadsAllowed: boolean | null;
    serverPath: string | null;
    type: NetInfo.NetInfoStateType | null;
};

const initial: NetworkState = {
    ready: false, isOnline: null, serverReachable: null,
    uploadsAllowed: null, serverPath: null, type: null,
};

const NetworkContext = createContext<(NetworkState & { refresh: () => void }) | null>(null);

export async function checkServer(origin: string, signal?: AbortSignal) {
    if (!origin || !await verifyDeployment(origin, true)) return null;
    const headers = await previewHeaders(origin, signal);
    const response = await fetch(origin + "/", { headers, signal, redirect: "error", credentials: "omit", cache: "no-store" });
    if (!response.ok) return null;
    const body = await response.json();
    return body.success && typeof body.serverTime === "number" && typeof body.uploadsEnabled === "boolean"
        ? body : null;
}

export function NetworkProvider({ children }: { children: React.ReactNode }) {
    const [origin, setOrigin] = useState<string>();
    useEffect(() => {
        let active = true;
        const update = () => { if (active) setOrigin(dbpaths.use); };
        const unsubscribe = watchServer(update);
        void restoreServer().then(update);
        return () => { active = false; unsubscribe(); };
    }, []);
    if (origin === undefined) return null;
    return <Connection key={origin}>{children}</Connection>;
}

function Connection({ children }: { children: React.ReactNode }) {
    const [state, setState] = useState(initial);
    const active = useRef<AbortController | null>(null);

    const refresh = useCallback(async () => {
        active.current?.abort();
        const abort = new AbortController();
        const origin = dbpaths.use;
        active.current = abort;
        const timer = setTimeout(() => abort.abort(), 8000);
        const network = await NetInfo.fetch().catch(() => null);
        const server = network?.isConnected === false ? null : await checkServer(origin, abort.signal).catch(() => null);
        clearTimeout(timer);
        if (active.current !== abort || origin !== dbpaths.use) return;
        active.current = null;
        setState({
            ready: true, serverReachable: Boolean(server), serverPath: server ? origin : null,
            uploadsAllowed: (server?.resourceUploadsEnabled ?? server?.uploadsEnabled) === true,
            type: network?.type ?? null,
            isOnline: Boolean(server || (network?.isInternetReachable ?? network?.isConnected)),
        });
    }, []);

    useEffect(() => {
        const unsubscribe = NetInfo.addEventListener(() => void refresh());
        const foreground = AppState.addEventListener("change", stage => {
            if (stage === "active") void refresh();
        });
        const timer = setInterval(() => {
            if (AppState.currentState === "active" && !active.current) void refresh();
        }, state.serverReachable ? 120_000 : 30_000);
        return () => {
            unsubscribe();
            foreground.remove();
            clearInterval(timer);
            active.current?.abort();
            active.current = null;
        };
    }, [refresh, state.serverReachable]);

    return <NetworkContext.Provider value={{ ...state, refresh }}>{children}</NetworkContext.Provider>;
}

export function useNetworkContext() {
    const ctx = useContext(NetworkContext);
    if (!ctx) throw new Error("useNetworkContext must be used inside NetworkProvider");
    return ctx;
}
