// SPDX-License-Identifier: AGPL-3.0-only
import school from "@/constants/xcenter.json";

// Only the explicitly paired local web preview uses this path. The website,
// installed apps and independent servers never request a preview proof.
export async function previewHeaders(api: string, signal?: AbortSignal): Promise<Record<string, string>> {
    if (api !== school.api || typeof window === "undefined"
        || window.location?.origin !== "http://127.0.0.1:4173") return {};
    const response = await fetch("/.well-known/school-preview", {
        method: "POST", cache: "no-store", credentials: "omit", mode: "same-origin", redirect: "error", signal,
        headers: { "X-School-Client": "web" },
    });
    if (!response.ok) return {};
    const proof = await response.text();
    return /^[a-f0-9]{64}$/.test(proof) ? { "X-School-Preview": proof } : {};
}
