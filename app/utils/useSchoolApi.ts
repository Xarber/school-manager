import { useCallback } from "react";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useAccountData } from "@/data/AccountDataContext";
import { DataManager } from "@/data/datamanager";
import { readAccount } from "./accountStorage";
import { apiFetch } from "./apiFetch";

export class ApiError extends Error {
    constructor(message: string, readonly status: number, readonly code?: string) {
        super(message);
    }
}

export function messageFor(error: unknown) {
    return error instanceof ApiError ? error.message : i18n.t("commonActions.unavailable");
}

// Restrict account requests to the configured deployment. An async reply
// from a previous user cannot be applied after switching accounts.
export function useSchoolApi() {
    const { data: account } = useAccountData();
    const { serverPath } = useNetworkContext();
    const { token, origin, xcenter } = account;
    return useCallback(async <T>(path: string, body: object | null = {}, signal?: AbortSignal): Promise<T> => {
        if (!serverPath || !xcenter || !token || serverPath !== origin) {
            throw new ApiError(i18n.t("commonActions.unavailable"), 0);
        }
        const multipart = typeof FormData !== "undefined" && body instanceof FormData;
        const response = await apiFetch(serverPath + "/api/" + path, {
            method: body === null ? "GET" : "POST", signal,
            headers: {
                Authorization: "Bearer " + token, "Accept-Language": i18n.locale,
                ...(body && !multipart ? { "Content-Type": "application/json" } : {}),
            },
            body: body === null ? undefined : multipart ? body : JSON.stringify(body),
        });
        const result = await response.json().catch(() => null);
        const current = await readAccount(DataManager.accountData.app);
        if (current.token !== token || current.origin !== origin || signal?.aborted) throw new Error("Session changed");
        if (!response.ok || !result?.success) {
            const message = result?.code === "MAINTENANCE" ? i18n.t("hosting.maintenance") : result?.error;
            throw new ApiError(message || i18n.t("commonActions.error"), response.status, result?.code);
        }
        return result as T;
    }, [token, serverPath, xcenter, origin]);
}
