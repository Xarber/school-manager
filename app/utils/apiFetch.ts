import { trackRequest } from "@/data/diagnostics";
import { previewHeaders } from "@/utils/previewAccess";
import { isDesktop } from "@/utils/desktop";
import { Platform } from "react-native";
import { dbpaths, verifyDeployment } from "@/data/db";

type Listener = (token: string) => void;
const expired = new Set<Listener>();
const signInPaths = new Set([
    "/api/auth/send", "/api/auth/verify",
    "/api/passkeys/get", "/api/passkeys/add", "/api/passkeys/update",
    "/api/passkeys/exchange/start", "/api/passkeys/exchange/complete",
    "/api/account/xcenter/start", "/api/account/xcenter/pickup",
]);

export function onSessionExpired(listener: Listener) {
    expired.add(listener);
    return () => { expired.delete(listener); };
}

// The web marker selects the expected session. Only the API's HttpOnly
// cookie authenticates it. This prevents a second tab silently swapping users.
export async function apiFetch(url: string, init: RequestInit = {}) {
    const target = new URL(url);
    if (target.origin !== dbpaths.use || !target.pathname.startsWith("/api/") || target.username || target.password) {
        throw new Error("Unexpected School Manager server.");
    }
    if (!await verifyDeployment(target.origin) || target.origin !== dbpaths.use) {
        throw new Error("Unverified School Manager server.");
    }
    const headers = new Headers(init.headers);
    const token = headers.get("Authorization")?.replace(/^Bearer /, "");
    if (Platform.OS === "web" && !isDesktop) {
        headers.set("X-School-Client", "web");
        if (token?.startsWith("web.")) {
            headers.delete("Authorization");
            headers.set("X-School-Session", token.slice(4));
        }
    }
    const timeout = new AbortController();
    const abort = () => timeout.abort();
    if (init.signal?.aborted) abort();
    init.signal?.addEventListener("abort", abort, { once: true });
    const upload = typeof FormData !== "undefined" && init.body instanceof FormData;
    // A cold sign-in can wake the API. Pickup can also transfer existing
    // classes. Neither operation is safe to repeat automatically on timeout.
    const timer = setTimeout(abort, upload || signInPaths.has(target.pathname) ? 120_000 : 25_000);
    const record = trackRequest(target, init.method);
    let response: Response;
    try {
        if (Platform.OS === "web" && !isDesktop) {
            const preview = await previewHeaders(target.origin, timeout.signal);
            for (const [name, value] of Object.entries(preview)) headers.set(name, value);
        }
        if (target.origin !== dbpaths.use) throw new Error("School Manager server changed.");
        response = await fetch(url, {
            ...init, headers, signal: timeout.signal, credentials: Platform.OS === "web" && !isDesktop ? "include" : "omit",
            redirect: "error", cache: "no-store",
        });
        record?.(response.status);
    } catch (error) {
        record?.(null);
        throw error;
    } finally {
        clearTimeout(timer);
        init.signal?.removeEventListener("abort", abort);
    }
    if (response.status === 401 && token) {
        const body = await response.clone().json().catch(() => null);
        const reason = typeof body?.error === "string" ? body.error.toLowerCase() : "";
        if (body?.code === "SESSION_EXPIRED" || reason === "invalid token" || reason === "token non valido") {
            for (const listener of expired) listener(token);
        }
    }
    return response;
}
