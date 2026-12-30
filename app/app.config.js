const draft = require("./data/releaseDraft.json");
const { withHandoff } = require("./scripts/ci/handoff");
const { releaseSummary } = require("./scripts/ci/release-data");
const { currentNotes } = require("./scripts/ci/release-history");
const { execFileSync } = require("node:child_process");

function revision() {
    const supplied = process.env.BUILD_COMMIT || process.env.GITHUB_SHA || process.env.EAS_BUILD_GIT_COMMIT_HASH;
    if (/^[a-f0-9]{40}$/i.test(supplied || "")) return supplied;
    try {
        return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
        return null;
    }
}

// Expo embeds extra in every client. Only publish this allowlist of build
// metadata, never the build environment or the server configuration.
module.exports = ({ config }) => {
    const branch = process.env.GITHUB_REF_NAME;
    const channel = process.env.APP_CHANNEL || ({ master: "stable", beta: "beta", alpha: "alpha" }[branch] ?? "development");
    if (!["stable", "beta", "alpha", "development"].includes(channel)) throw new Error("Unknown School Manager channel.");
    const variant = process.env.APP_VARIANT || "direct";
    if (!["direct", "store", "development"].includes(variant)) throw new Error("Unknown School Manager variant.");
    const number = Number(process.env.BUILD_NUMBER || config.android.versionCode);
    if (!Number.isSafeInteger(number) || number < config.android.versionCode || number > 2100000000) {
        throw new Error("Invalid School Manager build number.");
    }
    const delivery = process.env.DELIVERY_ID;
    if (delivery && !/^[a-zA-Z0-9._-]{1,120}$/.test(delivery)) throw new Error("Invalid delivery identifier.");
    config = withHandoff(config, process.env.SCHOOL_HANDOFF_TEAM_ID);
    const commit = revision();
    const otaChannel = channel === "stable" ? "release" : channel;
    const notes = currentNotes(commit, channel);
    return {
        ...config,
        plugins: [
            "./plugins/withThemeIcons",
            "./plugins/withAndroidFontScale",
            "./plugins/withTaskPrivacy",
            "./plugins/withSchoolAssistants",
            ...(config.plugins || []),
            ["./plugins/withAndroidUpdates", { variant }],
        ],
        updates: { ...config.updates, requestHeaders: {
            ...config.updates?.requestHeaders, "expo-channel-name": otaChannel,
        } },
        ios: {
            ...config.ios, buildNumber: String(number),
            infoPlist: {
                ...config.ios.infoPlist, SchoolManagerBuildChannel: channel,
                ...(commit && { SchoolManagerBuildRevision: commit }),
            },
        },
        android: { ...config.android, versionCode: number },
        extra: {
            ...config.extra,
            releaseSummary: releaseSummary(),
            ...(notes && { technicalNotes: notes }),
            build: {
                ...(commit && { revision: commit }), channel, variant,
                date: new Date(process.env.BUILD_DATE || Date.now()).toISOString(),
                number: String(number), noteIdentity: draft.identity, ...(delivery && { delivery }),
            },
        },
    };
};
