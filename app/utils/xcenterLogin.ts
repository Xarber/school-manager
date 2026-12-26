import { isDesktop, openDesktopLogin } from "@/utils/desktop";
import i18n from "@/constants/i18n";
import school from "@/constants/xcenter.json";
import { serializeSessionChange } from "@/utils/sessionChange";
import { apiFetch } from "@/utils/apiFetch";
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import * as SecureStore from "expo-secure-store";
import { dbpaths } from "@/data/db";
import { Linking, Platform } from "react-native";
import { getSessionMetadataHeaders } from "@/utils/deviceInfo";

export const xcenterClientId = () => dbpaths.clientId;
const returnPath = "/welcome/account/login";
let androidSignIn = false;
const pendingKey = "schoolmanager.xcenter.pending";

type Pending = { id: string; verifier: string; server: string; expiresAt: number; migrating?: boolean };
type Proof = { token: string; purpose: "migrate" | "reauthorize" };
type SaveSession = (token: string, userid: string, persistent: boolean, origin: string) => Promise<void>;

// Keep the explanation stable across both sides of the browser handoff.
function checkLoginReason(code: unknown) {
    if (code === "LEGACY_SHARED") throw new Error(i18n.t("accountSync.moveTogether"));
    if (code === "LEGACY_REVIEW") throw new Error(i18n.t("accountSync.checkRoster"));
    if (code === "LEGACY_BUSY") throw new Error(i18n.t("accountSync.finishSaving"));
    if (code === "MIGRATION_PENDING") throw new Error(i18n.t("accountSync.resumeMigration"));
    if (code === "STORAGE_BUSY") throw new Error(i18n.t("accountSync.storageBusy"));
    if (code === "LEGACY_REQUIRED") throw new Error(i18n.t("accountSync.chooseMigration"));
    if (code === "CANCELLED") throw new Error(i18n.t("accountSync.cancelled"));
    if (code === "SIGNIN_UNAVAILABLE") throw new Error(i18n.t("accountSync.signInUnavailable"));
    if (code === "PROFILE_REQUIRED") throw new Error(i18n.t("accountSync.profileRequired"));
    if (code === "SIGNIN_FAILED") throw new Error(i18n.t("accountSync.signInFailed"));
}

async function begin(server: string, proof?: Proof, returnUrl?: string): Promise<{ pending: Pending; url: string }> {
    if (dbpaths.use !== server || !server.startsWith("https://")) throw new Error(i18n.t("accountSync.startFailed"));
    const bytes = await Crypto.getRandomBytesAsync(32);
    const verifier = Array.from(bytes).map(byte => byte.toString(16).padStart(2, "0")).join("");
    const challenge = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier);
    const response = await apiFetch(server + "/api/account/xcenter/start", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...(proof ? { Authorization: "Bearer " + proof.token } : {}),
        },
        body: JSON.stringify({ challenge, returnUrl, migrate: proof?.purpose === "migrate", reauthorize: proof?.purpose === "reauthorize" }),
    }).catch(() => null);
    if (!response) throw new Error(i18n.t("accountSync.startFailed"));
    if (response.status === 429) throw new Error(i18n.t("accountSync.rateLimit"));
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success || typeof result.browserUrl !== "string") {
        checkLoginReason(result?.code);
        if (proof?.purpose === "migrate" && response.status === 403) throw new Error(i18n.t("accountSync.migrationFailed"));
        throw new Error(i18n.t("accountSync.startFailed"));
    }

    // Only School Manager returns through Expo Hosting. A selected school's
    // own registration must keep the callback on that school's exact origin.
    const expected = server === school.api && dbpaths.clientId === school.clientId
        ? school.callback : server + "/api/account/callback";
    let url: URL;
    try {
        url = new URL(result.browserUrl);
    } catch {
        throw new Error(i18n.t("accountSync.startFailed"));
    }
    const matches = (name: string, value: string) =>
        url.searchParams.getAll(name).length === 1 && url.searchParams.get(name) === value;
    if (url.origin !== "https://id.xcenter.it" || url.pathname !== "/auth" || url.username || url.password || url.hash
        || !matches("client_id", dbpaths.clientId) || !matches("redirect_uri", expected)
        || !matches("state", result.id) || !matches("code_challenge_method", "S256")) {
        throw new Error(i18n.t("accountSync.finishLogin"));
    }
    const pending = { id: result.id, verifier, server, expiresAt: Date.now() + 600_000,
        migrating: proof?.purpose === "migrate" };
    return { pending, url: url.href };
}

async function redeem(pending: Pending, save: SaveSession, signal?: AbortSignal) {
    if (signal?.aborted) return true;
    const response = await apiFetch(pending.server + "/api/account/xcenter/pickup", {
        method: "POST", signal,
        headers: { "Content-Type": "application/json", ...getSessionMetadataHeaders() },
        body: JSON.stringify({ id: pending.id, verifier: pending.verifier }),
    }).catch(() => null);
    if (signal?.aborted) return true;
    if (!response) throw new Error(i18n.t("accountSync.interrupted"));
    if (response.status === 429) throw new Error(i18n.t("accountSync.rateLimit"));
    const result = await response.json().catch(() => null);
    if (response.ok && result?.success && typeof result.token === "string" && result.token && typeof result.userid === "string" && result.userid) {
        if (Platform.OS === "web" && !isDesktop) {
            if (!/^web\.[a-f0-9]{64}$/.test(result.token)) throw new Error(i18n.t("accountSync.sessionFailed"));
            // Check the HttpOnly cookie round trip before accepting a marker.
            const probe = await apiFetch(pending.server + "/api/account/xcenter/profile", {
                headers: { Authorization: "Bearer " + result.token }, signal,
            }).catch(() => null);
            if (!probe) throw new Error(i18n.t("accountSync.interrupted"));
            if (probe.status === 429) throw new Error(i18n.t("accountSync.rateLimit"));
            if (probe.status >= 500) throw new Error(i18n.t("accountSync.signInUnavailable"));
            if (!probe.ok) throw new Error(i18n.t("accountSync.sessionFailed"));
        }
        if (!signal?.aborted) await save(result.token, result.userid, result.persistent === true, pending.server);
        return true;
    }
    if (response.status !== 202) {
        checkLoginReason(result?.code);
        if (response.status >= 500) throw new Error(i18n.t("accountSync.signInUnavailable"));
        if (!result) throw new Error(i18n.t("accountSync.interrupted"));
        throw new Error(i18n.t("accountSync.finishLogin"));
    }
    // The browser is redirected only after the API stores the outcome. Back
    // before consent can reopen this screen with an unapproved request.
    // Only the desktop and native flows wait for a separate browser.
    if (Platform.OS === "web" && !isDesktop) throw new Error(i18n.t("accountSync.interrupted"));
    return false;
}

async function pickup(pending: Pending, save: SaveSession, signal?: AbortSignal) {
    if (!pending || pending.server !== dbpaths.use || !pending.server.startsWith("https://")
        || typeof pending.id !== "string" || typeof pending.verifier !== "string"
        || !/^[A-Za-z0-9_-]{20,100}$/.test(pending.id) || !/^[a-f0-9]{64}$/.test(pending.verifier)
        || !Number.isSafeInteger(pending.expiresAt) || pending.expiresAt > Date.now() + 600_000) {
        throw new Error(i18n.t("accountSync.finishLogin"));
    }
    while (Date.now() < pending.expiresAt && !signal?.aborted) {
        // Only serialize an HTTP exchange, never time spent waiting for the browser.
        if (await serializeSessionChange(() => redeem(pending, save, signal))) return;
        await new Promise(resolve => setTimeout(resolve, 1500));
    }
    if (!signal?.aborted) throw new Error(i18n.t("accountSync.interrupted"));
}

export function iosBackendSignIn(server: string, save: SaveSession, proof?: Proof) {
    return {
        begin: async (signal: AbortSignal) => {
            const { pending, url } = await begin(server, proof);
            if (signal.aborted) throw new Error("Sign-in canceled.");
            return { url, complete: (currentSignal: AbortSignal) => pickup(pending, save, currentSignal) };
        },
    };
}

export async function startXCenterLogin(server: string, save: SaveSession, proof?: Proof, signal?: AbortSignal) {
    if (isDesktop) {
        const { pending, url } = await begin(server, proof);
        if (signal?.aborted) return;
        await openDesktopLogin(url);
        return pickup(pending, save, signal);
    }
    if (Platform.OS === "web" && !isDesktop) {
        const returnUrl = window.location.origin + returnPath;
        const { pending, url } = await begin(server, proof, returnUrl);
        try {
            window.sessionStorage.setItem(pendingKey, JSON.stringify(pending));
        } catch {
            throw new Error(i18n.t("accountSync.sessionFailed"));
        }
        window.location.assign(url);
        return;
    }
    if (Platform.OS !== "android" || androidSignIn) return;
    androidSignIn = true;
    try {
        const androidReturn = server + returnPath;
        const { pending, url } = await begin(server, proof, androidReturn);
        // Keep only the proof for this short-lived login. Android may reclaim
        // the application while the system browser is authenticating.
        await SecureStore.setItemAsync(pendingKey, JSON.stringify(pending));
        const result = await WebBrowser.openAuthSessionAsync(url, androidReturn);
        if (result.type === "success" && result.url === androidReturn) {
            await pickup(pending, save);
        } else if (result.type === "cancel" || result.type === "dismiss") {
            // If Android opened the HTTPS link in a browser, require an
            // explicit confirmation back in the app before redeeming it.
            const check = await apiFetch(server + "/api/account/xcenter/pickup", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: pending.id, verifier: pending.verifier, checkOnly: true }),
            }).catch(() => undefined);
            const status = await check?.json().catch(() => null);
            checkLoginReason(status?.code);
            if (check?.ok && status?.ready === true) {
                return { finish: () => pickup(pending, save), expiresAt: Math.min(pending.expiresAt, Date.now() + 120_000) };
            }
        }
    } finally {
        await SecureStore.deleteItemAsync(pendingKey).catch(() => {});
        androidSignIn = false;
    }
}

async function finishReturn(raw: string, save: SaveSession, onReturn?: (migrating: boolean) => void) {
    let pending: Pending;
    try {
        pending = JSON.parse(raw);
    } catch {
        throw new Error(i18n.t("accountSync.interrupted"));
    }
    onReturn?.(pending?.migrating === true);
    await pickup(pending, save);
    return true;
}

export async function resumeLogin(save: SaveSession, onReturn?: (migrating: boolean) => void) {
    let raw: string | null;
    if (Platform.OS === "android") {
        if (androidSignIn) return false;
        const initialUrl = await Linking.getInitialURL();
        if (initialUrl !== dbpaths.use + returnPath || androidSignIn) return false;
        androidSignIn = true;
        try {
            raw = await SecureStore.getItemAsync(pendingKey);
            if (!raw) return false;
            await SecureStore.deleteItemAsync(pendingKey);
            return await finishReturn(raw, save, onReturn);
        } finally {
            androidSignIn = false;
        }
    }
    if (isDesktop || Platform.OS !== "web" || typeof window === "undefined") return false;
    try {
        raw = window.sessionStorage.getItem(pendingKey);
        if (!raw) return false;
        window.sessionStorage.removeItem(pendingKey);
    } catch {
        throw new Error(i18n.t("accountSync.sessionFailed"));
    }
    return finishReturn(raw, save, onReturn);
}
