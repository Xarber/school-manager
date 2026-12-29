// SPDX-License-Identifier: AGPL-3.0-only
// Delivery runs only after checks for this exact revision. No release tags,
// draft assets, signing credentials or production infrastructure are changed.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");
const { webHosting } = require("../../../config/release-metadata.json");
const { packageWebsite, verifyAccountReturn } = require("./account-return");
const { packageHandoff, verifyHandoff } = require("./handoff");
const { check, environment } = require("./web-candidate");
const root = path.join(__dirname, "../..");
const digest = value => crypto.createHash("sha256").update(value).digest("hex");
const groupId = /^[a-f0-9-]{36}$/;

function address(id = "") {
    if (id) assert.match(id, /^[a-z0-9]{4,24}$/);
    return "https://" + webHosting.domain.replace(".expo.app", (id ? "--" + id : "") + ".expo.app");
}

function target(info) {
    const { SCHOOL_DEPLOYMENT: id } = environment(info);
    const stable = info.channel === "stable";
    return {
        id, stage: address(id), live: address(stable ? "" : info.channel),
        alias: stable ? ["--prod"] : ["--alias", info.channel],
        environment: stable ? "production" : info.channel === "development" ? "development" : "preview",
        branch: stable ? "release" : info.channel,
        message: info.branch + " • " + info.commit,
    };
}

function deployment(html) {
    return html.match(/<meta name="school-manager-deployment" content="([a-z0-9]{4,24})">/)?.[1];
}

function assets(info, read) {
    const index = read("index.html");
    const html = index.toString();
    assert.equal(deployment(html), target(info).id);
    assert.ok(html.includes('name="school-manager-revision" content="' + info.commit + '"'), "Wrong revision in index.");
    const scripts = [...html.matchAll(/<script\b[^>]*src="\/(_expo\/static\/js\/[\w./-]+\.js)"/g)].map(hit => hit[1]);
    assert.ok(scripts.length && scripts.every(file => !file.includes("..")), "Missing Expo scripts.");
    const files = { "/": digest(index) };
    const worker = read("service-worker.js").toString("utf8");
    const { packs } = JSON.parse(/^const SHELL = (.+);$/m.exec(worker)[1]);
    for (const { url } of packs) {
        assert.match(url, /^\/offline-[a-f0-9]{64}\.bin$/);
        const hash = digest(read(url.slice(1)));
        assert.equal(url, "/offline-" + hash + ".bin", "Invalid offline download");
        files[url] = hash;
    }
    for (const file of ["service-worker.js", "manifest.webmanifest", ...scripts]) {
        const bytes = read(file);
        assert.ok(bytes.length > 0, "Empty file in web export.");
        files["/" + file] = digest(bytes);
    }
    return files;
}

async function verify(url, files, read) {
    for (const [file, hash] of Object.entries(files)) {
        const value = await read(url + file);
        if (!value || digest(value) !== hash) throw new Error("Unverified web asset " + file);
    }
}

function updateGroup(info, rows) {
    const { branch, message } = target(info);
    assert.equal(rows.length, 2, "Expected both mobile platforms.");
    assert.deepEqual(rows.map(row => row.platform.toLowerCase()).sort(), ["android", "ios"]);
    const group = rows[0].group;
    assert.match(group, groupId);
    for (const row of rows) {
        assert.match(row.id, groupId);
        assert.equal(row.group, group);
        assert.equal(row.gitCommitHash, info.commit);
        assert.equal(row.message, message);
        assert.equal(row.branch, branch);
        assert.equal(row.runtimeVersion, info.runtimeVersion);
        assert.ok(!row.isRollBackToEmbedded);
    }
    return group;
}

function previousUpdate(cli, info) {
    const { branch, message } = target(info);
    const route = cli("channel:view", branch, "--non-interactive").currentPage;
    assert.ok(route.name === branch && !route.isPaused && route.updateBranches?.length === 1
        && route.updateBranches[0].name === branch, "Unexpected channel mapping. Review before publishing.");
    const groups = cli("update:list", "--branch", branch, "--limit", "25", "--non-interactive").currentPage;
    assert.ok(Array.isArray(groups), "Cannot verify previous update groups.");
    const index = groups.findIndex(row => row.message?.includes(message));
    if (index < 0) return null;
    assert.equal(index, 0, "A later update is already live.");
    const { group } = groups[index];
    assert.match(group, groupId);
    return updateGroup(info, cli("update:view", group));
}

async function deliver(info, files, tools) {
    const { read, cli, guard, save, wait } = tools;
    const dest = target(info);
    const receipt = {
        revision: info.commit, channel: info.channel, workflow: info.workflow, version: info.version,
        build: info.number, site: dest.live, deployment: dest.id, files, events: [],
    };
    function record(state) {
        receipt.state = state;
        receipt.events.push({ state, time: new Date().toISOString() });
        save(receipt);
    }
    const assign = id => {
        const change = cli("deploy:alias", "--id", id, ...dest.alias, "--non-interactive");
        assert.equal(change.identifier, id);
        const live = change.production?.url || change.aliases?.find(alias => alias.name === info.channel)?.url;
        assert.equal(new URL(live).origin, dest.live);
    };
    const confirm = async (url, expected, previousHash) => {
        // Expo can acknowledge an alias while the old index is still
        // served. Only wait longer for the exact bytes verified before
        // the switch. Never repeat the move or trust a partial export.
        const intervals = [5_000, 10_000, 15_000, ...Array(11).fill(30_000)];
        const deadline = Date.now() + 360_000;
        let awaitingIndex = !!previousHash;
        const readAsset = async path => {
            let bytes = await read(path);
            if (!awaitingIndex || path !== url + "/") return bytes;
            while (bytes && digest(bytes) === previousHash && intervals.length) {
                const ms = intervals.shift();
                if (Date.now() + ms > deadline) break;
                await wait(ms);
                bytes = await read(path);
            }
            awaitingIndex = false;
            return bytes;
        };
        for (const ms of [0, 1000, 3000, 6000]) {
            if (ms) await wait(ms);
            try {
                await verify(url, expected, readAsset);
                if (expected === files) await tools.checkReturn(url);
                return;
            } catch (error) {
                if (ms === 6000) throw error;
            }
        }
    };

    let moving = false;
    record("Planned");
    try {
        guard();
        receipt.update = previousUpdate(cli, info);
        const current = await read(dest.live + "/");
        assert.ok(current, "Missing current alias.");
        const prior = deployment(current.toString()) || webHosting.previous[info.channel];
        const hash = digest(current);
        await verify(address(prior), { "/": hash }, read);
        receipt.previous = { id: prior, hash };
        record("Rollback target checked");

        // A retry can reuse an immutable stage only when its bytes agree.
        if (!await read(dest.stage + "/")) {
            guard();
            const upload = cli("deploy", "--id", dest.id, "--export-dir", tools.packageSite(),
                "--environment", dest.environment, "--non-interactive");
            assert.equal(upload.identifier, dest.id);
            assert.equal(new URL(upload.url).origin, dest.stage);
        }
        await confirm(dest.stage, files);
        record("Staged");

        if (prior !== dest.id) {
            guard();
            await verify(dest.live, { "/": hash }, read);
            moving = true;
            assign(dest.id);
        }
        await confirm(dest.live, files, moving ? hash : undefined);
        moving = false;
        receipt.webVerified = true;
        record("Web verified");

        guard();
        if (!receipt.update) {
            // A previous attempt may have completed after its runner lost
            // the response. Always re-read the branch before creating a group.
            receipt.update = previousUpdate(cli, info);
            if (!receipt.update) {
                const rows = cli("update", "--channel", dest.branch, "--platform", "all", "--environment",
                    dest.environment, "--message", dest.message, "--non-interactive");
                receipt.update = updateGroup(info, rows);
            }
        }
        record("Update recorded");
        assert.equal(updateGroup(info, cli("update:view", receipt.update)), receipt.update);
        record("Verified");
        return receipt;
    } catch (error) {
        if (moving) {
            // A competing deployment can win between the check and the
            // alias request. Never overwrite an unknown third deployment.
            try {
                const current = await read(dest.live + "/");
                if (current && deployment(current.toString()) === dest.id) {
                    assign(receipt.previous.id);
                    await confirm(dest.live, { "/": receipt.previous.hash }, files["/"]);
                    receipt.restored = true;
                }
            } catch {
                receipt.restored = false;
            }
        }
        record(receipt.restored ? "Rolled back" : receipt.webVerified || moving ? "Partial" : "Failed");
        throw error;
    }
}

function command(program, args) {
    const env = { ...process.env };
    if (program === "eas") delete env.GH_TOKEN;
    if (program === "gh") delete env.EXPO_TOKEN;
    const output = execFileSync(program, args, {
        cwd: root, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 8 * 1024 * 1024,
    });
    return output.trim();
}

async function main() {
    const info = require("../../constants/BuildInfo.json");
    Object.assign(process.env, check(info));
    const files = assets(info, file => fs.readFileSync(path.join(root, "dist", file)));
    const receipt = path.join(root, "delivery-receipt.json");
    const result = await deliver(info, files, {
        wait: delay,
        async checkReturn(url) {
            await verifyAccountReturn(url);
            await verifyHandoff(url, process.env.SCHOOL_HANDOFF_TEAM_ID);
        },
        packageSite() {
            const folder = ".expo/hosting-" + target(info).id;
            fs.mkdirSync(path.join(root, ".expo"), { recursive: true });
            packageWebsite(path.join(root, "dist"), path.join(root, folder));
            packageHandoff(path.join(root, folder), process.env.SCHOOL_HANDOFF_TEAM_ID);
            return folder;
        },
        guard() {
            const route = "repos/Xarber/school-manager/git/ref/heads/" + info.branch;
            const head = command("gh", ["api", route, "--jq", ".object.sha"]);
            assert.equal(head, info.commit, "A newer revision is on this branch.");
        },
        async read(url) {
            const response = await fetch(url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(20000) });
            if (response.status === 404) return null;
            if (!response.ok) throw new Error("Web request failed (" + response.status + ").");
            return Buffer.from(await response.arrayBuffer());
        },
        cli: (...args) => JSON.parse(command("eas", [...args, "--json"])),
        save: record => {
            fs.writeFileSync(receipt, JSON.stringify(record, null, 2) + "\n");
            console.log("Delivery", record.state);
        },
    });
    console.log("Verified web and OTA", result.revision, result.site, result.update);
}

if (require.main === module) main().catch(error => {
    // The full output of an unsuccessful CLI call may contain credentials.
    const reason = error.status ? "Command exited " + error.status :
        error instanceof SyntaxError ? "Invalid command response." : error.message.slice(0, 240);
    console.error("Delivery failed.", reason);
    process.exitCode = 1;
});

module.exports = { assets, target, verify, deliver, updateGroup };
