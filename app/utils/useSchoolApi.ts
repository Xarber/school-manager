import { useCallback } from "react";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useAccountData } from "@/data/AccountDataContext";
import { DataManager } from "@/data/datamanager";
import { readAccount } from "./accountStorage";
import { ownerScope, queueSubmission, type Fields } from "@/data/outbox";
import type { LocalMedia } from "@/data/chatMedia";
import { apiFetch } from "./apiFetch";

export class ApiError extends Error {
    constructor(message: string, readonly status: number, readonly code?: string, readonly slowPolling = false) {
        super(message);
    }
}

export function messageFor(error: unknown) {
    return error instanceof ApiError ? error.message : i18n.t("commonActions.unavailable");
}

export function temporaryFailure(cause: unknown) {
    return cause instanceof TypeError || (cause instanceof Error && cause.name === "AbortError") ||
        (cause instanceof ApiError && [0, 408, 429, 502, 503, 504].includes(cause.status));
}

// Only retry ambiguous transport failures. Refusals from the service need
// a decision by the author. Do not retain a submission after switching users.
export function useOfflineDelivery() {
    const { data: account } = useAccountData();
    return useCallback(async (cause: unknown, path: string, body: Fields, id: string, files?: LocalMedia[]) => {
        if (!temporaryFailure(cause) || !account.xcenter || !ownerScope(account)) throw cause;
        const current = await readAccount(DataManager.accountData.app);
        if (current.token !== account.token || ownerScope(current) !== ownerScope(account)) throw cause;
        try {
            await queueSubmission(account, "/api/" + path, body, id, files);
        } catch {
            throw new ApiError(i18n.t("accountSync.saveFailed"), 0);
        }
    }, [account]);
}

export type AccountScope = "xcenter" | "legacySecurity";
const securityPaths = new Set([
    "passkeys/get", "passkeys/rename", "passkeys/delete", "account/sessions", "account/sessions/revoke",
]);

// Restrict account requests to the configured deployment. An async reply
// from a previous user cannot be applied after switching accounts.
export function useSchoolApi(scope: AccountScope = "xcenter", format: "json" | "binary" = "json") {
    const { data: account } = useAccountData();
    const { serverPath } = useNetworkContext();
    const { token, origin, xcenter } = account;
    return useCallback(async <T>(path: string, body: object | null = {}, signal?: AbortSignal): Promise<T> => {
        const permitted = scope === "legacySecurity" ? !xcenter && securityPaths.has(path) : xcenter;
        if (!serverPath || !permitted || !token || serverPath !== origin) {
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
        const binary = response.ok && format === "binary";
        const result = binary ? await response.arrayBuffer() : await response.json().catch(() => null);
        const current = await readAccount(DataManager.accountData.app);
        if (current.token !== token || current.origin !== origin || signal?.aborted) throw new Error("Session changed");
        if (!response.ok || (!binary && !result?.success)) {
            const message = result?.code === "MAINTENANCE" ? i18n.t("hosting.maintenance")
                : scope === "legacySecurity" ? i18n.t("commonActions.unavailable") : result?.error;
            throw new ApiError(message || i18n.t("commonActions.error"), response.status, result?.code,
                response.status === 503 && result?.code === "STORAGE_BUSY" && result.slowPolling === true);
        }
        return result as T;
    }, [token, serverPath, xcenter, origin, scope, format]);
}
