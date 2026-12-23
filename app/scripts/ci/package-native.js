#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { fileName } = require("./build-context");
const { checkRelease } = require("./release-data");

const root = path.join(__dirname, "../..");

function prepare(kind) {
    const info = require("../../constants/BuildInfo.json");
    const revision = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
    if (revision !== info.commit || info.workflow !== process.env.GITHUB_RUN_ID) throw new Error("Wrong build context.");
    const variant = info.channel === "development" ? "development" : kind === "aab" ? "store" : "direct";
    const file = fileName(info, kind);
    const directory = path.join(root, ".ci/artifacts");
    fs.mkdirSync(directory, { recursive: true });
    const data = {
        APP_CHANNEL: info.channel, APP_VARIANT: variant,
        BUILD_NUMBER: String(info.number), BUILD_COMMIT: revision, BUILD_DATE: info.buildDate,
        DELIVERY_ID: "github-" + info.workflow,
    };
    const variables = { ...data, CANDIDATE: path.join(directory, file) };
    fs.appendFileSync(process.env.GITHUB_ENV, Object.entries(variables).map(([k, v]) => k + "=" + v + "\n").join(""));

    if (kind === "ipa" || (kind !== "simulator" && info.mode === "local")) return;
    // EAS supplies only the uploaded tree and profile, without the Git directory.
    // Forward public, allowlisted values and the already reviewed history.
    const profile = { apk: info.buildProfiles.androidApk, aab: info.buildProfiles.androidAab,
        simulator: info.buildProfiles.ios }[kind];
    const eas = require("../../eas.json");
    const build = eas.build[profile];
    build.env = { ...build.env, ...data };
    build.channel = info.channel === "stable" ? "release" : info.channel;
    fs.writeFileSync(path.join(root, "data/buildHistory.json"), JSON.stringify(checkRelease(revision, info.channel)));
    fs.writeFileSync(path.join(root, "eas.json"), JSON.stringify(eas, null, 2) + "\n");
    fs.appendFileSync(process.env.GITHUB_ENV, "EAS_PROFILE=" + profile + "\nEAS_PLATFORM="
        + (kind === "simulator" ? "ios" : "android") + "\n");
}

if (require.main === module) prepare(process.argv[2]);
