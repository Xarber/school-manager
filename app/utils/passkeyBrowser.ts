// SPDX-License-Identifier: AGPL-3.0-only
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { apiFetch } from "@/utils/apiFetch";
import { getSessionMetadataHeaders } from "@/utils/deviceInfo";
import { passkeyCallback, passkeyResult, type PasskeyAction } from "./passkeyLogin";

export type AppRequest = { api?: string; code?: string };

// A phone may launch a browser that already belongs to someone else.
// Only the pending exchange identifies the phone's registration account.
export async function browserPasskey(server: string, action: PasskeyAction, token?: string, app?: AppRequest) {
    if (app && (app.api?.replace(/\/$/, "") !== server || !app.code || !/^[\w-]{43}$/.test(app.code))) {
        throw new Error("Invalid app request");
    }
    if (action === "add" && !app && !token) throw new Error("Missing legacy session");

    async function request(body: Record<string, unknown>) {
        const route = action === "add" ? "add" : "update";
        const response = await apiFetch(server + "/api/passkeys/" + route, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                ...getSessionMetadataHeaders(),
                ...(action === "add" && !app ? { Authorization: "Bearer " + token } : {}),
            },
            body: JSON.stringify(body),
        });
        const result = await response.json();
        if (!response.ok || !result?.success) throw new Error("Passkey request failed");
        return result;
    }

    const options = await request({ mode: "options", exchangeCode: app?.code });
    const optionsJSON = options.data;
    const credential = action === "add"
        ? await startRegistration({ optionsJSON })
        : await startAuthentication({ optionsJSON });
    const result = await request({ mode: "verify", challengeId: options.challengeId, credential });
    if (!app) return passkeyResult(action, result);

    if (result.callbackUrl !== passkeyCallback(action) || typeof result.exchangeCode !== "string" ||
        !/^[\w-]{43}$/.test(result.exchangeCode)) {
        throw new Error("Invalid app response");
    }
    window.location.replace(result.callbackUrl + "?exchangeCode=" + result.exchangeCode);
    return null;
}
