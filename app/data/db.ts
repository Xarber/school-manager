import { devMode } from "./devMode";

// One configured deployment at a time. Never race untrusted LAN addresses
// with the production API or forward a product session to a different host.
export function serverOrigin(value: string, local = false) {
    try {
        const url = new URL(value.trim());
        const loopback = ["localhost", "127.0.0.1", "[::1]", "10.0.2.2"].includes(url.hostname);
        if (url.protocol !== "https:" && !(local && loopback && url.protocol === "http:")) return "";
        if (url.username || url.password || url.search || url.hash || url.pathname !== "/") return "";
        return url.origin;
    } catch {
        return "";
    }
}

export const defaultServer = serverOrigin(process.env.EXPO_PUBLIC_API_URL
    ?? (devMode ? "http://127.0.0.1:3000" : "https://schoolmanager-api.xcenter.it"), devMode);
export const dbpaths = { use: defaultServer };

export function selectServer(value: string) {
    const origin = serverOrigin(value, devMode);
    if (!origin) throw new Error("Choose a valid HTTPS server.");
    dbpaths.use = origin;
}
