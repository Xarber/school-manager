import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { getSessionMetadataHeaders } from "@/utils/deviceInfo";

export const xcenterClientId = "xid-dae83359-e118-4768-8413-d466538d66a0";
const pendingKey = "schoolmanager.xcenter.pending";

type Pending = { id: string; verifier: string; server: string; expiresAt: number };
type SaveSession = (token: string, userid: string) => Promise<void>;

async function begin(server: string, legacyToken?: string, returnUrl?: string): Promise<{ pending: Pending; url: string }> {
    if (!server.startsWith("https://")) throw new Error("Sign-in requires the configured HTTPS API.");
    const bytes = await Crypto.getRandomBytesAsync(32);
    const verifier = Array.from(bytes).map(byte => byte.toString(16).padStart(2, "0")).join("");
    const challenge = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier);
    const response = await fetch(server + "/api/account/xcenter/start", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...(legacyToken ? { Authorization: "Bearer " + legacyToken } : {}),
        },
        body: JSON.stringify({ challenge, returnUrl, migrate: Boolean(legacyToken) }),
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error ?? "Unable to start sign-in.");
    const url = new URL(result.browserUrl);
    if (url.origin !== "https://id.xcenter.it") throw new Error("Unexpected identity provider.");
    return { pending: { id: result.id, verifier, server, expiresAt: Date.now() + 600_000 }, url: url.href };
}

async function pickup(pending: Pending, save: SaveSession, signal?: AbortSignal) {
    while (Date.now() < pending.expiresAt && !signal?.aborted) {
        const response = await fetch(pending.server + "/api/account/xcenter/pickup", {
            method: "POST", signal,
            headers: { "Content-Type": "application/json", ...getSessionMetadataHeaders() },
            body: JSON.stringify({ id: pending.id, verifier: pending.verifier }),
        });
        const result = await response.json();
        if (response.ok && result.success && typeof result.token === "string") {
            if (!signal?.aborted) await save(result.token, result.userid);
            return;
        }
        if (response.status !== 202) throw new Error(result.error ?? "Sign-in failed.");
        await new Promise(resolve => setTimeout(resolve, 1500));
    }
    if (!signal?.aborted) throw new Error("Sign-in expired. Please try again.");
}

export function iosBackendSignIn(server: string, save: SaveSession, legacyToken?: string) {
    return {
        begin: async (signal: AbortSignal) => {
            const { pending, url } = await begin(server, legacyToken);
            if (signal.aborted) throw new Error("Sign-in canceled.");
            return { url, complete: (currentSignal: AbortSignal) => pickup(pending, save, currentSignal) };
        },
    };
}

export async function startXCenterLogin(server: string, save: SaveSession, legacyToken?: string) {
    if (Platform.OS === "web") {
        const returnUrl = window.location.origin + "/welcome/account/login";
        const { pending, url } = await begin(server, legacyToken, returnUrl);
        window.sessionStorage.setItem(pendingKey, JSON.stringify(pending));
        window.location.assign(url);
        return;
    }
    const { pending, url } = await begin(server, legacyToken);
    const abort = new AbortController();
    try {
        const browser = WebBrowser.openBrowserAsync(url);
        await Promise.race([
            pickup(pending, save, abort.signal),
            browser.then(result => {
                if (result.type === "cancel" || result.type === "dismiss") abort.abort();
                // Android reports "opened" immediately, so keep polling.
                return new Promise<void>(resolve => {
                    abort.signal.addEventListener("abort", () => resolve(), { once: true });
                    if (abort.signal.aborted) resolve();
                });
            }),
        ]);
    } finally {
        abort.abort();
        WebBrowser.dismissBrowser();
    }
}

export async function resumeWebLogin(save: SaveSession) {
    if (Platform.OS !== "web" || typeof window === "undefined") return false;
    const raw = window.sessionStorage.getItem(pendingKey);
    if (!raw) return false;
    window.sessionStorage.removeItem(pendingKey);
    const pending = JSON.parse(raw) as Pending;
    await pickup(pending, save);
    return true;
}
