import type { ReleaseSummary } from "./distribution";

export type Preference = { automatic: boolean; download: boolean; wifi: boolean };
export type Progress = { saved: number; total: number; speed: number };
export type InstallationResult = "requested" | "permission" | "pending" | "cancelled" | "installed" | "failed";
export type Delivery = {
    id: string;
    kind: "web" | "ota" | "android" | "ios" | "play" | "appStore";
    version: string;
    notes: ReleaseSummary;
    size?: number;
    ready?: boolean;
    download?: (progress: (value: Progress) => void, signal: AbortSignal) => Promise<void>;
    // Clear only the selected update's partial download.
    discard?: () => Promise<void>;
    apply: () => Promise<InstallationResult>;
};

export type CheckResult = {
    delivery?: Delivery;
    checked?: number;
    stale?: boolean;
    unsupported?: boolean;
    installation?: InstallationResult;
};

export const defaults: Preference = { automatic: true, download: false, wifi: true };

export function preferences(value: unknown): Preference {
    if (!value || typeof value !== "object") return defaults;
    const stored = value as Partial<Preference>;
    return {
        automatic: stored.automatic !== false,
        download: stored.download === true,
        wifi: stored.wifi !== false,
    };
}

export function autoCheckAllowed(prefs: Preference, attempted: number, now: number) {
    return prefs.automatic && (!attempted || now < attempted || now - attempted >= 60 * 60 * 1000);
}

export function autoDownloadAllowed(prefs: Preference, delivery: Delivery, network: string, expensive?: boolean) {
    if (!prefs.automatic || !prefs.download || !delivery.download || delivery.ready) return false;
    if (expensive && prefs.wifi) return false;
    if (network === "wifi" || network === "ethernet") return true;
    return !prefs.wifi && network === "cellular";
}

export function progressSample(saved: number, total: number, previous: number, elapsed: number): Progress | undefined {
    if (!Number.isSafeInteger(saved) || !Number.isSafeInteger(total) || saved < 0 || total < 1 || saved > total) return;
    return { saved, total, speed: elapsed > 0 && saved >= previous ? Math.round((saved - previous) / elapsed * 1000) : 0 };
}
