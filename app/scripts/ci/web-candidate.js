// SPDX-License-Identifier: AGPL-3.0-only
// Prepare the same public build identity for the exported site and OTA.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const rules = require("../../../config/release-metadata.json");
const { expo } = require("../../app.json");

function environment(info) {
    assert.equal(rules.channels[info.channel], info.branch);
    assert.ok(Object.hasOwn(rules.channels, info.channel));
    assert.match(info.commit, /^[a-f0-9]{40}$/);
    assert.match(info.workflow, /^[1-9]\d{2,18}$/);
    assert.equal(info.runtimeVersion, expo.version);
    assert.equal(expo.runtimeVersion.policy, "appVersion");
    assert.ok(Number.isSafeInteger(info.number) && info.number >= expo.android.versionCode);
    const deployment = "sm" + BigInt(info.workflow).toString(36);
    return {
        APP_CHANNEL: info.channel, APP_VARIANT: info.channel === "development" ? "development" : "direct",
        BUILD_COMMIT: info.commit, BUILD_NUMBER: String(info.number), BUILD_DATE: new Date(info.buildDate).toISOString(),
        DELIVERY_ID: "github-" + info.workflow, SCHOOL_DEPLOYMENT: deployment,
    };
}

// With the appVersion policy, an existing installed runtime can receive only
// JS and asset changes. Review native dependencies before changing the version.
function compatible(files) {
    const native = /^(?:app\.(?:config\.js|json)|package(-lock)?\.json|eas\.json|(?:plugins|ios|android|modules|patches)\/.*|scripts\/patch-[^/]+\.js)$/;
    return files.every(file => !native.test(file));
}

function check(info, env = process.env) {
    const root = path.join(__dirname, "../..");
    const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
    assert.equal(env.GITHUB_REPOSITORY, "Xarber/school-manager");
    assert.equal(env.GITHUB_REF, "refs/heads/" + info.branch);
    assert.equal(env.GITHUB_RUN_ID, info.workflow);
    assert.equal(env.GITHUB_SHA, info.commit);
    assert.equal(git("rev-parse", "HEAD"), info.commit);
    if (!info.versionChanged) {
        assert.equal(info.previousTag, info.tag, "The installed runtime must be a published ancestor on this channel.");
        assert.equal(info.previousVersion, info.runtimeVersion);
        assert.match(info.previousCommit, /^[a-f0-9]{40}$/);
        git("merge-base", "--is-ancestor", info.previousCommit, info.commit);
        const changed = git("diff", "--relative", "--name-only", info.previousCommit, info.commit, "--", ".");
        assert.ok(compatible(changed.split("\n")), "Native changes require a new runtime before OTA delivery.");
    }
    return environment(info);
}

if (require.main === module) {
    const env = check(require("../../constants/BuildInfo.json"));
    fs.appendFileSync(process.env.GITHUB_ENV, Object.entries(env).map(pair => pair.join("=")).join("\n") + "\n");
}
module.exports = { check, environment, compatible };
