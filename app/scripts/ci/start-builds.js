#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// One cloud build per matrix job. EAS returns signed download URLs in
// JSON, so keep its response in process memory and out of artifact logs.
const { execFileSync } = require("node:child_process");
const { download } = require("./download-builds");

async function start() {
    const platform = process.env.EAS_PLATFORM;
    const profile = process.env.EAS_PROFILE;
    const destination = process.env.CANDIDATE;
    if (!profile || !["ios", "android"].includes(platform) || !destination) throw new Error("Missing EAS profile.");
    const result = execFileSync("eas", ["build", "--platform", platform, "--profile", profile,
        "--non-interactive", "--wait", "--json"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    const files = JSON.parse(result);
    if (!Array.isArray(files) || files.length !== 1) throw new Error("Unexpected EAS build response.");
    await download(files[0], destination);
}

start().catch(() => {
    console.error("Cloud build or download failed. Check this profile in the EAS dashboard.");
    process.exitCode = 1;
});
