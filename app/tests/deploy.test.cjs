// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { assets, target, deliver, updateGroup } = require("../scripts/ci/deliver");
const { environment, compatible } = require("../scripts/ci/web-candidate");
const { always, prepare } = require("../scripts/ci/web-shell");
const rules = require("../../config/release-metadata.json");
const { version } = require("../package.json");

function setup(channel = "development") {
    const info = {
        workflow: "123456789", branch: rules.channels[channel], channel,
        buildDate: "2026-12-24T11:00:00Z", version, runtimeVersion: version,
        number: 88, commit: "a".repeat(40),
    };
    const dest = target(info);
    const previous = rules.webHosting.previous[channel];
    const previousURL = "https://schoolmanager--" + previous + ".expo.app";
    const script = "_expo/static/js/web/entry-123.js";
    const input = new Map(always.map(file => [file, Buffer.from("sample for " + file)]));
    input.set(script, Buffer.from("the browser application"));
    input.set("index.html", Buffer.from('<html><head></head><body><script src="/' + script + '"></script></body></html>'));
    const output = prepare(input, { revision: info.commit, deployment: dest.id });
    for (const [url, bytes] of output.downloads) input.set(url.slice(1), bytes);
    input.set("service-worker.js", Buffer.from(output.code));
    const files = assets(info, name => input.get(name));
    const group = randomUUID();
    const rows = ["android", "ios"].map(platform => ({
        id: randomUUID(), group, platform, gitCommitHash: info.commit, runtimeVersion: info.runtimeVersion,
        message: dest.message, branch: dest.branch,
    }));
    const f = { current: previous, commands: [], receipts: [], info, dest, files, rows, previous, input, elapsed: 0 };
    const old = Buffer.from("first deployment");
    const tools = {
        wait: async ms => {
            f.elapsed += ms;
            if (f.onWait) f.onWait();
        },
        packageSite: () => "staged-website",
        async checkReturn(url) {
            assert.ok([dest.live, dest.stage].includes(url));
            if (f.wrongReturn === url) throw new Error("Unverified callback");
        },
        guard() { if (f.stale) throw new Error("newer commit"); },
        save(result) { f.receipts.push(structuredClone(result)); },
        async read(url) {
            const { origin, pathname } = new URL(url);
            if (origin === previousURL) return old;
            if (origin === dest.live && pathname === "/" && f.elapsed < f.propagatingUntil) {
                assert.equal(f.count("update"), 0);
                return f.current === previous ? input.get("index.html") : old;
            }
            if (origin === dest.live && f.current === previous) return old;
            if (origin === dest.stage && !f.staged) return null;
            if (origin === dest.live && f.unrelated) return Buffer.from("another promotion");
            if (origin === dest.live && f.broken && pathname === "/service-worker.js") return Buffer.from("stale");
            assert.ok([dest.live, dest.stage].includes(origin));
            return input.get(pathname === "/" ? "index.html" : pathname.slice(1));
        },
        cli(command, ...args) {
            f.commands.push(command);
            switch (command) {
                case "channel:view": return { currentPage: {
                    name: dest.branch, isPaused: f.paused, updateBranches: [{ name: dest.branch }],
                } };
                case "update:list": return { currentPage: f.published ? [rows[0]] : [] };
                case "deploy":
                    assert.ok(!args.includes("--alias") && !args.includes("--prod"));
                    assert.equal(args[args.indexOf("--export-dir") + 1], "staged-website");
                    f.staged = true;
                    if (f.afterStage) f.afterStage();
                    return { identifier: dest.id, url: dest.stage };
                case "deploy:alias":
                    f.current = args[1];
                    f.propagatingUntil = f.elapsed + ((f.current === previous ? f.recoveryDelay : f.delay) || 0);
                    assert.ok(args.includes(channel === "stable" ? "--prod" : "--alias"));
                    if (f.concurrent) f.unrelated = true;
                    return { identifier: f.current, ...(channel === "stable" ? { production: { url: dest.live } }
                        : { aliases: [{ url: dest.live, name: channel }] }) };
                case "update":
                    assert.equal(f.current, dest.id);
                    assert.ok(args.includes(dest.branch));
                    f.published = true;
                    if (f.lost) throw new Error("lost receipt");
                    return rows;
                case "update:view":
                    assert.equal(args[0], group);
                    return rows;
                default: throw new Error("Unrecognized operation");
            }
        },
    };
    f.run = () => deliver(info, files, tools);
    f.state = () => f.receipts.at(-1)?.state;
    f.count = name => f.commands.filter(value => name === value).length;
    return f;
}

test("all four established channels verify the stage before promotion and publish at most one matching group", async () => {
    for (const channel of Object.keys(rules.channels)) {
        const f = setup(channel);
        const env = environment(f.info);
        assert.equal(env.APP_CHANNEL, channel);
        assert.equal(env.SCHOOL_DEPLOYMENT, f.dest.id);
        assert.equal(f.dest.environment, channel === "stable" ? "production" : channel === "development" ? "development" : "preview");
        await f.run();
        assert.equal(f.state(), "Verified");
        assert.ok(f.commands.indexOf("deploy:alias") < f.commands.indexOf("update"));
        assert.equal(f.current, f.dest.id);
        await f.run();
        assert.equal(f.count("deploy"), 1);
        assert.equal(f.count("deploy:alias"), 1);
        assert.equal(f.count("update"), 1);
        assert.equal(f.state(), "Verified");
    }
});

test("incompatible runtimes and mismatched deployment identities cannot proceed", async () => {
    const { info, rows, input } = setup();
    assert.throws(() => target({ ...info, branch: "testing" }));
    assert.throws(() => target({ ...info, runtimeVersion: "0.9.4" }));
    assert.throws(() => assets({ ...info, commit: "b".repeat(40) }, file => input.get(file)));
    assert.throws(() => assets({ ...info, workflow: "123456790" }, file => input.get(file)));
    assert.ok(compatible(["app/index.tsx", "assets/images/agenda.png"]));
    for (const file of ["app.json", "package-lock.json", "plugins/Example.kt", "ios/App.swift", "scripts/patch-native.js"]) {
        assert.equal(compatible([file]), false);
    }
    for (const patch of [{ gitCommitHash: "b".repeat(40) }, { branch: "beta" }, { runtimeVersion: "0" },
        { platform: "android" }, { group: randomUUID() }, { isRollBackToEmbedded: true }]) {
        assert.throws(() => updateGroup(info, [rows[0], { ...rows[1], ...patch }]));
    }
    assert.throws(() => updateGroup(info, rows.slice(0, 1)));
});

test("a stale branch, paused channel or bad preview cannot move an alias", async () => {
    for (const flag of ["paused", "stale", "broken"]) {
        const f = setup();
        f.paused = flag === "paused";
        f.afterStage = () => {
            if (flag === "stale") f.stale = true;
            if (flag === "broken") f.input.set("service-worker.js", Buffer.from("wrong worker"));
        };
        await assert.rejects(f.run());
        assert.equal(f.state(), "Failed");
        assert.equal(f.count("deploy:alias"), 0);
        assert.equal(f.count("update"), 0);
    }
});

test("a missing offline group prevents promotion even when the entry and scripts match", async () => {
    const f = setup("development");
    const pack = Object.keys(f.files).find(url => url.startsWith("/offline-"));
    assert.ok(pack);
    f.afterStage = () => f.input.set(pack.slice(1), Buffer.from("Incomplete download"));
    await assert.rejects(f.run(), /Unverified web asset/);
    assert.equal(f.count("deploy:alias"), 0);
    assert.equal(f.count("update"), 0);
});

test("only the exact previous index can extend activation while the alias propagates", async () => {
    const f = setup();
    f.delay = 315_000;
    await f.run();
    assert.ok(f.elapsed >= f.delay && f.elapsed <= 360_000);
    assert.equal(f.state(), "Verified");
    assert.equal(f.count("deploy:alias"), 1);
    assert.equal(f.count("update"), 1);
});

test("a stuck alias cannot publish an update or repeat the assignment", async () => {
    const f = setup();
    f.delay = Infinity;
    await assert.rejects(f.run(), /Unverified web asset/);
    assert.ok(f.elapsed >= 315_000 && f.elapsed <= 370_000);
    assert.equal(f.state(), "Partial");
    assert.equal(f.count("deploy:alias"), 1);
    assert.equal(f.count("update"), 0);
});

test("a newer commit during propagation stops mobile delivery after checking the live website", async () => {
    const f = setup();
    f.delay = 45_000;
    f.onWait = () => { f.stale = true; };
    await assert.rejects(f.run(), /newer commit/);
    assert.equal(f.state(), "Partial");
    assert.ok(f.receipts.at(-1).webVerified);
    assert.equal(f.count("deploy:alias"), 1);
    assert.equal(f.count("update"), 0);
});

test("recovery waits for the old site when the faulty version is still served", async () => {
    const f = setup();
    f.recoveryDelay = 310_000;
    f.broken = true;
    await assert.rejects(f.run(), /Unverified web asset/);
    assert.equal(f.state(), "Rolled back");
    assert.equal(f.count("deploy:alias"), 2);
    assert.equal(f.count("update"), 0);
    assert.equal(f.current, f.previous);
});

test("bad live files restore the exact previous web deployment, without replacing an unrelated promotion", async () => {
    for (const concurrent of [false, true]) {
        const f = setup("beta");
        f.broken = true;
        f.concurrent = concurrent;
        await assert.rejects(f.run());
        assert.ok(f.elapsed <= 10_000);
        assert.equal(f.count("update"), 0);
        assert.equal(f.count("deploy:alias"), concurrent ? 1 : 2);
        assert.equal(f.state(), concurrent ? "Partial" : "Rolled back");
        if (!concurrent) assert.equal(f.current, f.previous);
    }
});

test("a lost OTA response records partial delivery and the retry verifies the existing group", async () => {
    const f = setup("stable");
    f.lost = true;
    await assert.rejects(f.run(), /lost receipt/);
    assert.equal(f.state(), "Partial");
    assert.equal(f.current, f.dest.id);
    await f.run();
    assert.equal(f.count("update"), 1);
    assert.equal(f.state(), "Verified");
});

test("deployment is a gated child of the candidate workflow and has no independent push trigger", () => {
    const read = name => fs.readFileSync(path.resolve(__dirname, "../../.github/workflows", name), "utf8");
    const releases = read("releases.yaml");
    const updates = read("updates.yaml");
    assert.doesNotMatch(updates, /^  (?:push|workflow_dispatch|workflow_run):/m);
    assert.match(updates, /^  workflow_call:/m);
    assert.match(releases, /branches: \[master, development, alpha, beta\]/);
    for (const job of ["prepare", "quality", "web", "draft"]) assert.ok(releases.includes("needs." + job + ".result == 'success'"));
    assert.match(releases, /npm run test:web/);
    assert.match(releases, /npm run capture:web -- --from-export/);
    assert.match(updates, /node scripts\/ci\/deliver.js/);
});

test("Metro keeps the same public manifest cacheable and separates build revisions and channels", () => {
    const { execFileSync } = require("node:child_process");
    const cache = (commit, channel) => execFileSync(process.execPath, ["-p", "require('./metro.config.js').cacheVersion"], {
        cwd: path.join(__dirname, ".."), encoding: "utf8",
        env: { ...process.env, APP_CHANNEL: channel, BUILD_COMMIT: commit, BUILD_DATE: "" },
    }).trim();
    const commit = "a".repeat(40);
    const key = cache(commit, "development");
    assert.equal(cache(commit, "development"), key);
    assert.notEqual(cache("b".repeat(40), "development"), key);
    assert.notEqual(cache(commit, "beta"), key);
});

test("a missing callback blocks promotion and a broken live return page restores the previous web version", async () => {
    for (const key of ["stage", "live"]) {
        const f = setup("stable");
        f.wrongReturn = f.dest[key];
        await assert.rejects(f.run(), /Unverified callback/);
        assert.equal(f.current, f.previous);
        assert.equal(f.count("deploy:alias"), key === "stage" ? 0 : 2);
        assert.equal(f.count("update"), 0);
        assert.equal(f.state(), key === "stage" ? "Failed" : "Rolled back");
    }
});
