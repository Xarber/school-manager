import { z } from "zod";
import type { Channel } from "./buildInfo";
import history from "./publishedReleases.json";

export const repository = "https://github.com/Xarber/school-manager";
export const releasesAPI = "https://api.github.com/repos/Xarber/school-manager/releases?per_page=50";
export const altSource = repository + "/releases/download/0.0/apps.json";
export const altDirect = "https://altdirect.app/?url=" + encodeURIComponent(altSource);
export const obtainium = "obtainium://add/" + encodeURIComponent(repository);

const version = /^(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})\.(0|[1-9]\d{0,6})(?:-(alpha|beta)(?:\.(0|[1-9]\d{0,6}))?)?$/;
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const marketing = z.string().regex(/^\d{1,7}\.\d{1,7}\.\d{1,7}$/);
const note = z.object({
    icon: z.string().regex(/^[a-z0-9-]{1,60}$/),
    title: z.string().trim().min(1).max(100),
    description: z.string().trim().min(1).max(500),
});
const notes = z.object({ highlights: z.array(note).min(1).max(3), details: z.array(note).min(1).max(80) });
export const releaseSummary = z.object({
    version: marketing,
    identity: z.string().regex(/^[a-zA-Z0-9._-]{1,80}$/),
    critical: z.boolean().default(false),
    en: notes,
    it: notes,
});
const artifact = z.object({ size: z.number().int().positive().max(2_000_000_000), sha256: digest });
const manifest = releaseSummary.extend({
    schema: z.literal(1),
    package: z.literal("com.xarber.schoolmanager"),
    channel: z.enum(["stable", "beta", "alpha"]),
    revision: z.string().regex(/^[a-f0-9]{40}$/),
    build: z.number().int().min(2).max(2100000000),
    android: artifact.extend({
        universal: z.literal(true), minSdk: z.number().int().min(21), certificate: digest,
    }),
    ios: artifact.extend({ unsigned: z.literal(true), minimum: z.string().regex(/^\d{1,3}(\.\d+){0,2}$/) }),
});
const githubAsset = z.object({
    name: z.string().regex(/^[a-zA-Z0-9_.-]{1,180}$/),
    size: z.number().int().positive().max(2_000_000_000),
    digest: z.string().regex(/^sha256:[a-f0-9]{64}$/),
    state: z.literal("uploaded"),
    browser_download_url: z.string().max(512),
});
const release = z.object({
    tag_name: z.string().max(64), prerelease: z.boolean(), draft: z.literal(false),
    published_at: z.iso.datetime(), body: z.string().max(125000).nullish(),
    assets: z.array(z.unknown()).max(250),
});

export type ReleaseSummary = z.infer<typeof releaseSummary>;
export type ChangeNote = z.infer<typeof note>;
export type ReleaseManifest = z.infer<typeof manifest>;
export type PlatformName = "ios" | "android";
export type Download = { platform: PlatformName; url: string; size: number; sha256: string; debug: boolean };
export type Published = {
    version: string;
    channel: "stable" | "alpha" | "beta";
    date: string;
    page: string;
    downloads: Download[];
    manifest?: ReleaseManifest;
};

function parts(input: string) {
    const match = input.match(version);
    if (!match) return null;
    const [, major, minor, patch, channel, stage] = match;
    return [+major, +minor, +patch, channel === "alpha" ? 0 : channel === "beta" ? 1 : 2, Number(stage || 0)];
}

export function compareVersions(left: string, right: string) {
    const a = parts(left);
    const b = parts(right);
    if (!a || !b) throw new RangeError("Invalid School Manager version.");
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return a[i] - b[i];
    }
    return 0;
}

// The public release body includes a machine-readable block so clients
// never need a GitHub access token or a cross-origin binary metadata fetch.
function readManifest(body: string, releaseVersion: string, channel: string) {
    const prefix = "<!-- school-manager-release-v1\n";
    const start = body.indexOf(prefix);
    const end = body.indexOf("\n-->", start);
    if (start < 0 || end < 0 || body.lastIndexOf(prefix) !== start) return;
    try {
        const info = manifest.parse(JSON.parse(body.slice(start + prefix.length, end)));
        if (info.version === releaseVersion.split("-")[0] && info.channel === channel) return info;
    } catch {
        // Ignore an incomplete or unrecognized manifest, even on GitHub.
    }
}

export function publishedRelease(input: unknown): Published | null {
    const parsed = release.safeParse(input);
    if (!parsed.success) return null;
    const item = parsed.data;
    const tag = item.tag_name;
    const label = tag.slice(1);
    const matched = version.exec(label);
    if (!tag.startsWith("v") || !matched || item.prerelease !== !!matched[4]) return null;
    const channel = !matched[4] ? "stable" : matched[4] === "beta" ? "beta" : "alpha";
    const info = readManifest(item.body || "", label, channel);
    const legacy = history.find(record => record.tag === tag)?.legacyAssets;
    if (!info && !legacy) return null;
    const base = repository + "/releases/download/" + tag + "/";
    const downloads: Download[] = [];
    for (const raw of item.assets) {
        const check = githubAsset.safeParse(raw);
        if (!check.success) continue;
        const asset = check.data;
        if (!asset.name.toLowerCase().startsWith("school-manager-") || asset.browser_download_url !== base + asset.name
            || /(?:simulator|arm64|armeabi|x86|debug|unsigned-apk)/i.test(asset.name)) continue;
        const platform = asset.name.endsWith(".apk") ? "android" : asset.name.endsWith(".ipa") ? "ios" : null;
        if (!platform) continue;
        const expected = info?.[platform] || legacy?.[platform];
        if (!expected || expected.size !== asset.size || "sha256:" + expected.sha256 !== asset.digest
            || downloads.some(file => file.platform === platform)) return null;
        downloads.push({
            platform, url: asset.browser_download_url, size: asset.size, sha256: expected.sha256,
            debug: platform === "android" && !!legacy?.android.debug,
        });
    }
    // A verified publication currently has both device packages. Never
    // offer one part of a failed or partially removed release.
    if (downloads.length !== 2) return null;
    return { version: label, channel, date: item.published_at, page: repository + "/releases/tag/" + tag, downloads, manifest: info };
}

export function selectReleases(input: unknown) {
    if (!Array.isArray(input) || input.length > 100) throw new Error("Missing GitHub release list.");
    return input.map(publishedRelease).filter((entry): entry is Published => !!entry)
        .sort((a, b) => compareVersions(b.version, a.version) || (b.manifest?.build ?? 0) - (a.manifest?.build ?? 0));
}

export type Installed = {
    channel: Channel;
    version: string;
    platform: PlatformName;
    os: string;
    number: string | null;
    variant: string;
};

function supportsIOS(device: string, minimum: string) {
    const normalize = (value: string) => value.split(".").concat(["0", "0"]).slice(0, 3).join(".");
    return /^\d{1,3}(\.\d+){0,2}$/.test(device)
        && compareVersions(normalize(device), normalize(minimum)) >= 0;
}

export function nextBinary(entries: Published[], installed: Installed) {
    return installed.variant === "direct" ? compatibleRelease(entries, installed) : undefined;
}

export function compatibleRelease(entries: Published[], installed: Installed) {
    if (!parts(installed.version) || !["store", "direct"].includes(installed.variant) || installed.channel === "development"
        || !installed.number || !/^[1-9]\d*$/.test(installed.number)) return;
    return entries.find(entry => {
        const info = entry.manifest;
        if (!info || entry.channel !== installed.channel || info.build <= Number(installed.number)
            || compareVersions(info.version, installed.version) < 0) return false;
        return installed.platform === "ios" ? supportsIOS(installed.os, info.ios.minimum)
            : Number.isInteger(Number(installed.os)) && Number(installed.os) >= info.android.minSdk;
    });
}
