import { invoke, isTauri } from "@tauri-apps/api/core";

// A regular browser must never switch from a protected cookie to a bearer
// token just because a script defines a global named isTauri.
const origins = ["tauri://localhost", "http://tauri.localhost", "https://tauri.localhost"];
export const isDesktop = typeof window !== "undefined" && isTauri() && (
    origins.includes(window.location.protocol + "//" + window.location.host)
    || (__DEV__ && window.location.origin === "http://localhost:8081")
);

export async function openDesktopLogin(url: string) {
    if (!isDesktop) throw new Error("Desktop sign-in is unavailable.");
    await invoke<void>("open_identity", { url });
}
