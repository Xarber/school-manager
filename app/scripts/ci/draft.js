#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// A draft may be resumed only with the same commit, notes and file bytes.
// Never replace a published tag, an older draft, or an uploaded binary.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

function plan(info, body, release, files) {
    if (!release) return files;
    assert.equal(release.draft, true, "This tag was already published.");
    assert.equal(release.tag_name, info.tag);
    assert.equal(release.prerelease, info.channel !== "stable");
    assert.equal(release.target_commitish, info.commit, "An existing draft targets a different commit.");
    assert.equal(release.body.replaceAll("\r\n", "\n").trim(), body.trim(), "An existing draft has different notes.");
    const pending = new Map(files.map(file => [file.name, file]));
    for (const asset of release.assets) {
        const file = pending.get(asset.name);
        assert.ok(file && asset.state === "uploaded" && asset.size === file.size
            && asset.digest === "sha256:" + file.sha256, "Existing draft asset differs. Inspect the draft before retrying.");
        pending.delete(asset.name);
    }
    return [...pending.values()];
}

async function digest(file) {
    const hash = crypto.createHash("sha256");
    for await (const part of fs.createReadStream(file)) hash.update(part);
    return { file, name: path.basename(file), sha256: hash.digest("hex"), size: fs.statSync(file).size };
}

function gh(...args) {
    return execFileSync("gh", args, { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
}

async function main() {
    const app = path.join(__dirname, "../..");
    const dir = path.join(app, ".ci");
    const info = require("../../constants/BuildInfo.json");
    const record = require("../../.ci/build-manifest.json");
    assert.equal(process.env.GITHUB_REPOSITORY, "Xarber/school-manager");
    assert.equal(process.env.GITHUB_REF, "refs/heads/" + info.branch);
    assert.equal(info.commit, process.env.GITHUB_SHA);
    assert.equal(record.state, "Validated");
    assert.equal(record.revision, info.commit);
    const notes = path.join(dir, "release-notes.md");
    const body = fs.readFileSync(notes, "utf8");
    const files = [];
    for (const artifact of Object.values(record.artifacts)) {
        const file = await digest(path.join(dir, "artifacts", artifact.name));
        assert.equal(file.sha256, artifact.sha256);
        files.push(file);
    }
    for (const name of ["constants/BuildInfo.json", ".ci/SHA256SUMS", ".ci/build-manifest.json"]) {
        files.push(await digest(path.join(app, name)));
    }
    const route = "repos/" + process.env.GITHUB_REPOSITORY + "/releases";
    function existing() {
        const releases = JSON.parse(gh("api", route + "?per_page=100", "--paginate", "--slurp")).flat()
            .filter(item => item.tag_name === info.tag);
        assert.ok(releases.length <= 1, "Ambiguous release tag.");
        return releases[0];
    }
    let release = existing();
    if (!release) {
        const tag = "refs/tags/" + info.tag;
        assert.equal(gh("api", "repos/" + process.env.GITHUB_REPOSITORY + "/git/matching-refs/tags/" + info.tag,
            "--jq", ".[].ref").trim().split("\n").includes(tag), false, "Tag is already in use.");
        gh("release", "create", info.tag, "--draft", "--target", info.commit, "--notes-file", notes, "--title",
            "School Manager " + info.tag, ...(info.channel !== "stable" ? ["--prerelease"] : []));
        release = existing();
        assert.ok(release, "Missing release after draft creation.");
    }
    for (const item of plan(info, body, release, files)) gh("release", "upload", info.tag, item.file);
    const result = existing();
    assert.equal(plan(info, body, result, files).length, 0, "Incomplete upload");
    const receipt = { state: "Validated", draft: true, published: false, id: result.id, url: result.html_url,
        revision: info.commit, workflow: info.workflow, time: new Date().toISOString(),
        assets: result.assets.map(({ id, name, size, digest }) => ({ id, name, size, digest })) };
    fs.writeFileSync(path.join(dir, "draft-receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
    console.log("Verified private draft assets", result.assets.length);
}

if (require.main === module) main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
module.exports = { plan };
