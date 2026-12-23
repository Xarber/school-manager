import type { Channel } from "./buildInfo";

export type Release = {
    version: string;
    identity: string;
    channel: Channel;
    date?: string;
    highlights: string[];
    details: string[];
    unpublished?: boolean;
    reconstructed?: boolean;
};

export type Announcement = { release: Release; skipped: boolean };

export function mayAnnounce(path: string, ready: boolean, unlocked: boolean, interrupted: boolean) {
    return path === "/home" && ready && unlocked && !interrupted;
}

// A release-note identity changes only for a meaningful release. Build,
// commit, service worker and delivery IDs do not affect acknowledgment.
export function announcement(archive: Release[], current: string, seen: string | null, returning: boolean): Announcement | null {
    if (!returning || !current || seen === current) return null;
    const active = archive.findIndex(entry => entry.identity === current);
    if (active < 0) return null;
    const release = archive[active];
    if (!release.details.length || !release.highlights.length) return null;
    const previous = archive.findIndex(entry => entry.identity === seen);
    if (previous !== -1 && previous < active) return null;
    const missed = previous > active ? archive.slice(active + 1, previous).filter(entry =>
        (entry.channel === "stable" || entry.channel === release.channel) && entry.highlights.length) : [];
    const rows = new Set(release.highlights.slice(0, missed.length ? 2 : 3));
    for (const other of missed) {
        const key = other.highlights.find(item => !rows.has(item) && item !== "fixes");
        if (key) rows.add(key);
        if (rows.size >= 3) break;
    }
    const highlights = [...new Set([...rows, ...release.highlights])].slice(0, 3);
    return { release: { ...release, highlights }, skipped: missed.length > 0 };
}
