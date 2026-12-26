import AsyncStorage from "@react-native-async-storage/async-storage";
import { buildInfo, Channel } from "./buildInfo";
import { introductionKey } from "./firstVisit";
import published from "./publishedReleases.json";
import draft from "./releaseDraft.json";
import { announcement, Release } from "./releasePolicy";

export const acknowledgmentKey = "schoolmanager.release.acknowledged";
let dismissed = false;

export const releaseHistory: Release[] = published.map(entry => ({
    ...entry,
    channel: entry.channel as Channel,
    identity: "identity" in entry && typeof entry.identity === "string" ? entry.identity : entry.version,
    reconstructed: entry.channel === "development",
}));

if (draft.version === buildInfo.version && draft.identity === buildInfo.identity
    && !releaseHistory.some(entry => entry.identity === draft.identity)) {
    const { version, identity, highlights, details } = draft;
    releaseHistory.unshift({ version, identity, highlights, details, channel: buildInfo.channel,
        unpublished: buildInfo.channel === "development" });
}

export async function pendingAnnouncement(existing: boolean) {
    if (dismissed) return null;
    try {
        const [[, introduced], [, seen]] = await AsyncStorage.multiGet([introductionKey, acknowledgmentKey]);
        const returning = existing || introduced === "yes" || !!seen;
        return dismissed ? null : announcement(releaseHistory, buildInfo.identity, seen, returning);
    } catch {
        // A failed storage read cannot establish that this release is new.
        return null;
    }
}

export async function acknowledgeRelease() {
    dismissed = true;
    if (buildInfo.identity) await AsyncStorage.setItem(acknowledgmentKey, buildInfo.identity);
}
