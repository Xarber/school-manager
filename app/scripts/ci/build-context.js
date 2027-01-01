#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const rules = require("../../../config/release-metadata.json");
const history = require("../../data/publishedReleases.json");
const { expo } = require("../../app.json");
const { version, appName, packageIdentifier, dependencies } = require("../../package.json");
const { checkRelease } = require("./release-data");

const root = path.join(__dirname, "../..");
const readGit = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();

// A retry has a new delivery ID but still belongs to the same build.
function workflowBuildNumber(run) {
    if (!/^[1-9]\d*$/.test(run)) throw new Error("Invalid build number.");
    const number = Math.max(expo.android.versionCode, Number(run) + 1);
    if (!Number.isSafeInteger(number) || number > 2100000000) throw new Error("Invalid build number.");
    return number;
}

function context(branch, commit, from, env = process.env) {
    const channel = Object.keys(rules.channels).find(key => rules.channels[key] === branch);
    if (!channel || !/^[0-9a-f]{40}$/.test(commit) || (env.GITHUB_SHA && env.GITHUB_SHA !== commit)) {
        throw new Error("Release builds require an established channel and the exact checked-out revision.");
    }
    const previous = history.find(record => (record.commit || record.tagCommit) === from);
    if (!previous) throw new Error("Review the last published ancestor before building.");
    const formats = rules.formats[channel];
    const development = channel === "development";
    const tag = "v" + version + (development ? "-dev" : channel === "stable" ? "" : "-" + channel);
    const previousVersion = previous.version.split("-")[0];
    const order = version.localeCompare(previousVersion, "en", { numeric: true });
    if (order < 0 || (previous.channel !== channel && order === 0 && !development)) {
        throw new Error("The new version must follow the published baseline.");
    }
    const versionChanged = !history.some(record => record.tag === tag);
    const mode = env.NATIVE_BUILD_MODE || "local";
    if (!["cloud", "local"].includes(mode)) throw new Error("Unsupported build mode.");
    const number = workflowBuildNumber(env.GITHUB_RUN_NUMBER || "1");
    const buildProfiles = {
        androidApk: development ? "development-client" : "release-apk",
        androidAab: formats.includes("aab") ? "release-aab" : null,
        ios: development ? "development-client" : "release-ios-simulator",
    };
    return {
        appName, packageIdentifier, version, tag, branch, channel, mode, formats, number,
        commit, shortCommit: commit.slice(0, 12), buildDate: new Date().toISOString(),
        workflow: env.GITHUB_RUN_ID || null, attempt: env.GITHUB_RUN_ATTEMPT || null,
        versionChanged, runtimeVersion: version,
        previousTag: previous.tag, previousVersion, previousCommit: from, buildProfiles,
        outputs: { androidApkProfile: buildProfiles.androidApk, androidAabProfile: buildProfiles.androidAab,
            iosProfile: buildProfiles.ios },
        expoSdk: dependencies.expo, reactNative: dependencies["react-native"],
    };
}

function fileName(info, format) {
    if (!info.formats.includes(format)) throw new Error("Format not enabled for this build.");
    const suffix = {
        apk: "android-universal.apk", aab: "android.aab", ipa: "ios-unsigned.ipa", simulator: "ios-simulator.tar.gz",
    }[format];
    return ["school-manager", info.tag, info.number, info.shortCommit, suffix].join("-");
}

if (require.main === module) {
    const commit = readGit("rev-parse", "HEAD");
    const branch = process.env.GITHUB_REF_NAME || readGit("branch", "--show-current");
    const channel = Object.keys(rules.channels).find(key => rules.channels[key] === branch);
    const { from } = checkRelease(commit, channel);
    const info = context(branch, commit, from);
    fs.writeFileSync(path.join(root, "constants/BuildInfo.json"), JSON.stringify(info, null, 2) + "\n");
    if (process.env.GITHUB_OUTPUT) {
        const outputs = {
            versionChanged: info.versionChanged, mode: info.mode, tag: info.tag, channel: info.channel,
            number: info.number, date: info.buildDate,
            android: JSON.stringify(info.formats.filter(key => key === "apk" || key === "aab")),
            simulatorProfile: info.buildProfiles.ios,
        };
        fs.appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(outputs).map(([k, v]) => k + "=" + v + "\n").join(""));
    }
    console.log(info.tag, info.number, info.commit, info.versionChanged ? "Native candidate" : "Same runtime");
}

module.exports = { context, fileName, workflowBuildNumber };
