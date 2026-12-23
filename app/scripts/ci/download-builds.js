// SPDX-License-Identifier: AGPL-3.0-only
const fs = require("node:fs");
const { pipeline } = require("node:stream/promises");

function artifact(eas) {
    if (eas?.status !== "FINISHED") throw new Error("The requested cloud build did not finish.");
    const url = new URL(eas.artifacts?.applicationArchiveUrl);
    const domains = ["expo.dev", "expo.io", "storage.googleapis.com", "expo-artifacts.com"];
    if (url.protocol !== "https:" || url.username || url.password || url.port
        || !domains.some(domain => url.hostname === domain || url.hostname.endsWith("." + domain))) {
        throw new Error("Unexpected EAS artifact address.");
    }
    return url;
}

async function download(eas, destination) {
    const url = artifact(eas);
    const response = await fetch(url, { signal: AbortSignal.timeout(600000), credentials: "omit" });
    if (!response.ok || !response.body) throw new Error("Could not retrieve the finished cloud build.");
    await pipeline(response.body, fs.createWriteStream(destination, { flags: "wx" }));
}

module.exports = { artifact, download };
