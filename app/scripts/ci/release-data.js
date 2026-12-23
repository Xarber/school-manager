// SPDX-License-Identifier: AGPL-3.0-only
// One reviewed set of changes feeds the application, PWA and release pages.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { currentNotes } = require("./release-history");
const draft = require("../../data/releaseDraft.json");
const history = require("../../data/publishedReleases.json");
const icons = require("../../data/releaseIcons.json");
const { version, packageIdentifier } = require("../../package.json");
const translations = {
    en: require("../../locales/en.json").releaseNotes,
    it: require("../../locales/it.json").releaseNotes,
};
const root = path.join(__dirname, "../..");

function localized(record = draft, language = "en") {
    const row = key => ({ key, icon: icons[key], ...translations[language][key] });
    return {
        version: record.version,
        identity: record.identity || record.version,
        highlights: record.highlights.map(row),
        details: record.details.map(row),
    };
}

function releaseSummary() {
    return { version: draft.version, identity: draft.identity, critical: draft.critical === true,
        en: localized(draft), it: localized(draft, "it") };
}

function checkRelease(commit, channel) {
    const { expo } = require("../../app.json");
    const tauri = require("../../src-tauri/tauri.conf.json");
    const lock = require("../../package-lock.json");
    for (const other of [expo.version, tauri.version, lock.version, lock.packages[""].version, draft.version]) {
        assert.equal(other, version, "Align package, lock, Tauri, draft and Expo versions.");
    }
    const cargo = fs.readFileSync(path.join(root, "src-tauri/Cargo.toml"), "utf8");
    const packages = fs.readFileSync(path.join(root, "src-tauri/Cargo.lock"), "utf8");
    assert.equal(cargo.match(/^version = "([^"]+)"/m)?.[1], version);
    assert.ok(packages.includes('name = "school-manager"\nversion = "' + version + '"'));
    assert.equal(expo.android.package, packageIdentifier);
    assert.equal(expo.ios.bundleIdentifier, packageIdentifier);
    assert.equal(tauri.identifier, packageIdentifier);
    assert.equal(expo.ios.buildNumber, String(expo.android.versionCode));
    assert.ok(Number.isInteger(expo.android.versionCode) && expo.android.versionCode > 1);
    const identities = new Set();
    for (const entry of [draft, ...history]) {
        const id = entry.identity || entry.version;
        assert.match(id, /^[\dA-Za-z._-]{1,80}$/);
        assert.ok(!identities.has(id), "Release-note ID already exists. Review the release identity.");
        identities.add(id);
        assert.ok(entry.highlights.length >= 1 && entry.highlights.length <= 3 && entry.details.length);
        for (const language of Object.keys(translations)) {
            const { highlights, details } = localized(entry, language);
            for (const row of [...highlights, ...details]) assert.ok(row.icon && row.title && row.description, row.key);
        }
    }

    const record = currentNotes(commit, channel);
    assert.ok(record?.from && record.entries.length, "Use a full checkout with a published ancestor.");
    for (const key of draft.details) {
        const ids = draft.references[key];
        assert.ok(ids?.length, "Missing change history for " + key);
        for (const id of ids) {
            assert.match(id, /^[a-f0-9]{7,40}$/);
            const matches = record.entries.filter(item => item.commit.startsWith(id));
            assert.equal(matches.length, 1, "Change absent or ambiguous in this release range: " + id);
            assert.match(matches[0].title, /^(feat|fix|perf|refactor)(\(.+\))?!?: /);
        }
    }
    return record;
}

if (require.main === module) {
    const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
    const record = checkRelease(head, process.env.APP_CHANNEL || "development");
    console.log(JSON.stringify({ version, revision: head, baseline: record.from, publicChanges: draft.details.length,
        commits: record.entries.length, historicalReleases: history.length }));
}

module.exports = { checkRelease, localized, releaseSummary };
