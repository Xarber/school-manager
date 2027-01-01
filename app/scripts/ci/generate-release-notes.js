#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { context, fileName } = require("./build-context");
const { checkRelease, releaseSummary } = require("./release-data");

function categories(entries) {
    const groups = {};
    for (const entry of entries) {
        const parts = entry.title.split(/;\s*(?=[a-z]+(?:\([^)]+\))?!?:\s*)/i);
        for (const title of parts) {
            const match = title.match(/^([a-z]+)(?:\([^)]+\))?(!)?:\s+/i);
            const type = match?.[2] ? "breaking" : match?.[1].toLowerCase() || "other";
            if (!Object.hasOwn(groups, type)) groups[type] = [];
            groups[type].push(entry.commit);
        }
    }
    return groups;
}

function describe(info, validation) {
    const { artifacts } = validation;
    assert.equal(validation.revision, info.commit, "Receipt does not match the candidate");
    assert.equal(validation.build, info.number);
    assert.deepEqual(Object.keys(artifacts).sort(), [...info.formats].sort());
    for (const [kind, file] of Object.entries(artifacts)) {
        assert.equal(file.name, fileName(info, kind));
        assert.match(file.sha256, /^[0-9a-f]{64}$/);
        assert.ok(Number.isInteger(file.size) && file.size > 0);
    }
    const summary = releaseSummary();
    assert.equal(info.version, summary.version);
    const description = [
        "## School Manager " + info.tag,
        "",
        ...summary.en.highlights.map(row => "- **" + row.title + "** " + row.description),
        "",
        "### All changes",
        "",
        ...summary.en.details.map(row => "- **" + row.title + "** " + row.description),
        "",
        "### Installation",
        "",
        "The iOS device package requires signing. The simulator archive is for Xcode.",
    ];
    if (info.channel === "development") {
        description.push("This development client needs a development server.");
    } else {
        const manifest = {
            schema: 1, package: info.packageIdentifier, channel: info.channel, revision: info.commit,
            build: info.number, ...summary, android: artifacts.apk, ios: artifacts.ipa,
        };
        assert.ok(manifest.android.universal && manifest.ios.unsigned);
        assert.match(manifest.android.certificate, /^[0-9a-f]{64}$/);
        assert.ok(manifest.android.minSdk >= 21 && manifest.ios.minimum);
        description.push("Use the universal APK for Android. The app bundle is intended for store distribution.",
            "", "**Upgrading from Android 1.0.5?** Copy your offline work before removing the old app. " +
            "This APK has a different signing key and needs a fresh install.",
            "", "<!-- school-manager-release-v1", JSON.stringify(manifest).replaceAll("<", "\\u003c")
                .replaceAll(">", "\\u003e"), "-->");
    }
    const markdown = description.join("\n") + "\n";
    assert.ok(markdown.length < 125000);
    return markdown;
}

function generate() {
    const info = require("../../constants/BuildInfo.json");
    const validation = require("../../.ci/validated.json");
    const { from, entries } = checkRelease(info.commit, info.channel);
    const expected = context(info.branch, info.commit, from);
    for (const key of ["formats", "tag", "channel", "commit", "previousCommit", "number", "version", "packageIdentifier"]) {
        assert.deepEqual(info[key], expected[key], key);
    }
    const root = path.join(__dirname, "../../.ci");
    const notes = describe(info, validation);
    const artifacts = Object.values(validation.artifacts);
    const hashes = artifacts.map(entry => entry.sha256 + "  " + entry.name + "\n").join("");
    const checksums = path.join(root, "SHA256SUMS");
    fs.writeFileSync(checksums, hashes);
    // Verify the exact bytes that will be attached before creating a draft.
    execFileSync("sha256sum", ["--check", checksums], { cwd: path.join(root, "artifacts") });
    fs.writeFileSync(path.join(root, "release-notes.md"), notes);
    const receipt = {
        schema: 1, ...validation, workflow: info.workflow, attempt: info.attempt,
        version: info.version, tag: info.tag, channel: info.channel, from,
        changes: categories(entries), buildDate: info.buildDate,
        screenshots: require("../../assets/images/screenshots.json").captures.map(item => ({
            file: item.file, sha256: item.sha256, revision: item.revision, source: item.source,
        })),
        state: "Validated",
    };
    fs.writeFileSync(path.join(root, "build-manifest.json"), JSON.stringify(receipt, null, 2) + "\n");
}

if (require.main === module) generate();
module.exports = { describe, categories };
