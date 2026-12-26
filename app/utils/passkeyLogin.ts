// SPDX-License-Identifier: AGPL-3.0-only
import * as AuthSession from "expo-auth-session";
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { apiFetch } from "@/utils/apiFetch";
import { getSessionMetadataHeaders } from "@/utils/deviceInfo";

export type PasskeyAction = "add" | "login";
export type RegisteredKey = { id: string; name: string };
export type PasskeyLoginResult = {
    success: true;
    action: "login";
    token: string;
    email: string;
    isNewUser: boolean;
};

type PasskeyResult = PasskeyLoginResult | { success: true; action: "add"; data: RegisteredKey };

export const passkeyCallback = (action: PasskeyAction) => "schoolmanager://passkeys/" + action;

export function passkeyResult(action: PasskeyAction, result: Partial<PasskeyResult>): PasskeyResult {
    // Older browser endpoints omit action. Never accept a native result
    // intended for the other operation, or persist an incomplete session.
    if (result?.success && (!result.action || result.action === action)) {
        if (action === "login" && "email" in result && typeof result.email === "string" && result.email &&
            typeof result.token === "string" && result.token) {
            return { success: true, action, email: result.email, token: result.token, isNewUser: false };
        }
        if (action === "add" && "data" in result && typeof result.data?.id === "string" && result.data.id &&
            typeof result.data.name === "string" && result.data.name) {
            return { success: true, action, data: result.data };
        }
    }
    throw new Error("Missing passkey result");
}

export async function runPasskeyExchange(server: string, action: PasskeyAction, token?: string) {
    if (Platform.OS === "web" || (action === "add" && !token)) {
        throw new Error("Cannot start a native passkey exchange");
    }

    const callbackUrl = AuthSession.makeRedirectUri({
        native: passkeyCallback(action),
        scheme: "schoolmanager",
        path: "passkeys/" + action,
    });
    const random = await Crypto.getRandomBytesAsync(32);
    const codeVerifier = Array.from(random, byte => byte.toString(16).padStart(2, "0")).join("");
    const codeChallenge = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, codeVerifier);

    async function exchange(step: "start" | "complete", payload: Record<string, string>) {
        const response = await apiFetch(server + "/api/passkeys/exchange/" + step, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                ...getSessionMetadataHeaders(),
                ...(action === "add" ? { Authorization: "Bearer " + token } : {}),
            },
            body: JSON.stringify({ action, ...payload }),
        });
        const value = await response.json();
        if (!response.ok || !value?.success) throw new Error("Could not exchange passkey result");
        return value;
    }

    const start = await exchange("start", { callbackUrl, codeChallenge });
    const browser = new URL(start.browserUrl);
    if (browser.protocol !== "https:" || browser.username || browser.password || browser.search ||
        browser.pathname !== "/passkeys/" + action) throw new Error("Unexpected passkey page");

    const result = await WebBrowser.openAuthSessionAsync(browser.href, callbackUrl);
    if (result.type !== "success") return null;

    // Check the whole return address before redeeming the one-use code.
    const url = new URL(result.url);
    const exchangeCode = url.searchParams.get("exchangeCode");
    if (!exchangeCode || !/^[\w-]{43}$/.test(exchangeCode) ||
        result.url !== callbackUrl + "?exchangeCode=" + exchangeCode) {
        throw new Error("Unexpected passkey return");
    }
    return passkeyResult(action, await exchange("complete", { exchangeCode, codeVerifier }));
}

export async function loginWithPasskey(server: string): Promise<PasskeyLoginResult | null> {
    const result = await runPasskeyExchange(server, "login");
    return result?.action === "login" ? result : null;
}

export async function renameKey(server: string, token: string, passkeyId: string, name: string): Promise<string> {
    const response = await apiFetch(server + "/api/passkeys/rename", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ passkeyId, name }),
    });
    const data = await response.json();
    if (!response.ok || !data?.success || typeof data.name !== "string") {
        throw new Error("Could not rename passkey");
    }
    return data.name;
}
