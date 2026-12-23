import AsyncStorage from "@react-native-async-storage/async-storage";
import { Published, releasesAPI, selectReleases } from "./distribution";

export type Catalog = {
    releases: Published[];
    checked: number;
    stale: boolean;
};

const key = "schoolmanager.public.releases.v1";
const hour = 60 * 60 * 1000;
let reading: Promise<Catalog> | undefined;
let retryAfter = 0;

type Cache = { records: unknown[]; etag?: string; checked: number };

async function cached(): Promise<Cache | undefined> {
    try {
        const value = JSON.parse(await AsyncStorage.getItem(key) || "null");
        if (Array.isArray(value?.records) && value.records.length <= 100 && Number.isSafeInteger(value.checked)
            && value.checked > 0 && value.checked <= Date.now() && (!value.etag || typeof value.etag === "string")) {
            return value;
        }
    } catch {
        // Reading the public catalog does not depend on writable storage.
    }
}

async function refresh(force: boolean): Promise<Catalog> {
    const prior = await cached();
    const previous = prior && { checked: prior.checked, releases: selectReleases(prior.records) };
    if (previous && !force && Date.now() - previous.checked < hour) return { ...previous, stale: false };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    try {
        if (Date.now() < retryAfter) throw new Error("Release service throttled.");
        const response = await fetch(releasesAPI, {
            signal: controller.signal, credentials: "omit", redirect: "error", cache: "no-store",
            headers: { Accept: "application/vnd.github+json", ...(prior?.etag && { "If-None-Match": prior.etag }) },
        });
        if (response.status === 429 || response.status === 403) {
            const seconds = Number(response.headers.get("Retry-After"));
            retryAfter = Date.now() + Math.min(Math.max(seconds || 300, 60), 3600) * 1000;
        }
        if (!response.ok && !(prior && response.status === 304)) throw new Error("GitHub unavailable.");
        const records = response.status === 304 ? prior?.records : await response.json();
        const releases = selectReleases(records);
        const checked = Date.now();
        const etag = response.status === 304 ? prior?.etag : response.headers.get("ETag");
        await AsyncStorage.setItem(key, JSON.stringify({ records, checked, etag })).catch(() => {});
        return { releases, checked, stale: false };
    } catch (error) {
        if (previous) return { ...previous, stale: true };
        throw error;
    } finally {
        clearTimeout(timeout);
    }
}

export function releaseCatalog(force = false) {
    if (!reading) reading = refresh(force).finally(() => { reading = undefined; });
    return reading;
}
