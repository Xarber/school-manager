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
    const commit = revision();
    const notes = currentNotes(commit, channel);
    return {
        ...config,
        extra: {
            ...config.extra,
            ...(notes && { technicalNotes: notes }),
            build: {
                ...(commit && { revision: commit }), channel, variant,
                date: new Date(process.env.BUILD_DATE || Date.now()).toISOString(),
                ...(/^\d+$/.test(process.env.BUILD_NUMBER || "") && { number: process.env.BUILD_NUMBER }),
            },
        },
    };
};
