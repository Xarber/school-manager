// SPDX-License-Identifier: AGPL-3.0-only
// One-time return route for the existing single-page site. No app export,
// alias change, mobile update, API credentials or login request here.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");
const { callback, destination, packageWebsite, verifyAccountReturn, writeAccountReturn } = require("./account-return");

const app = path.join(__dirname, "../..");
const original = "https://schoolmanager--l357tu6ohf.expo.app";
const source = "b92291cd00814a66b72300e543b7cf3c21d8d6ca";
const worker = "service-worker.js";
const output = path.join(app, ".expo/callback-site");
const receipt = path.join(app, ".expo/callback-files.json");
const hash = data => crypto.createHash("sha256").update(data).digest("hex");
const git = (...args) => execFileSync("git", args, { cwd: path.dirname(app), maxBuffer: 8 * 1024 * 1024 });

// The old service worker uses a cache-first handler for every request. Hand
// these two URLs straight to the network even when another route is offline.
function excludeReturn(code) {
    const marker = "  const url = new URL(e.request.url);";
    assert.equal(code.split(marker).length, 2, "Unrecognized legacy worker");
    return code.replace(marker, [
        marker,
        "  // An account callback must never be served from or saved in Cache Storage.",
        "  if ((url.origin === self.location.origin && url.pathname === " + JSON.stringify(callback.pathname) + ") ||",
        "      (url.origin + url.pathname === " + JSON.stringify(destination) + ")) return;",
    ].join("\n"));
}

function filesIn(name, data) {
    const files = [];
    if (name === "metadata.json") {
        const { fileMetadata, bundler } = JSON.parse(data);
        assert.equal(bundler, "metro");
        assert.deepEqual(Object.keys(fileMetadata).sort(), ["android", "ios"]);
        for (const { bundle, assets } of Object.values(fileMetadata)) {
            files.push(bundle, ...assets.map(asset => asset.path));
        }
    }
    if (/\.(js|css|html|json)$/.test(name)) {
        // Metro writes absolute URLs for chunks, images and fonts. Never
        // crawl external links, execute the bundles or follow redirects.
        for (const match of data.toString().matchAll(/["'(]\/((?:_expo\/static|assets|icons|images)\/[^"'()\s?]+)["')?]/g)) {
            if (/\.(js|css|ttf|woff2?|otf|png|jpg|webp|svg|ico)$/i.test(match[1])) files.push(match[1]);
        }
    }
    return files;
}

function safe(name) {
    assert.ok(/^[A-Za-z0-9_@.+\-/[\]]+$/.test(name) && !name.startsWith("/") &&
        !name.split("/").some(part => !part || part.startsWith(".")), "Unexpected asset path");
    return name;
}

function retryDelay(value, now = Date.now()) {
    const requested = value && (/^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now);
    if (!requested || !Number.isFinite(requested) || requested < 0) return 60_000;
    return Math.max(1000, requested);
}

async function download(site, name, request = fetch, wait = delay) {
    const url = site + "/" + (name && safe(name));
    for (let attempt = 0; ; attempt++) {
        try {
            const response = await request(url, {
                cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(45000),
            });
            if (response.status === 429) {
                await response.body?.cancel();
                const interval = retryDelay(response.headers.get("retry-after"));
                assert.ok(attempt < 2 && interval <= 5 * 60_000,
                    "Hosting is still rate limiting the inventory. Retry later.");
                await wait(interval);
                continue;
            }
            assert.equal(response.status, 200, "Missing " + name);
            // The original Hosting export sends no MIME type for Hermes bundles.
            const mime = response.headers.get("content-type");
            assert.ok(mime || name.endsWith(".hbc") || name.startsWith("assets/"), "Missing type for " + name);
            const html = Boolean(mime?.startsWith("text/html"));
            assert.equal(html, !name || name === "index.html", "Wrong content for " + name);
            const data = Buffer.from(await response.arrayBuffer());
            assert.ok(data.length && data.length < 50 * 1024 * 1024, "Invalid asset size for " + name);
            return data;
        } catch (error) {
            if (error instanceof assert.AssertionError || attempt === 2) throw error;
            await wait(400 * (attempt + 1));
        }
    }
}

async function each(files, run) {
    const remaining = files.values();
    let failure;
    // The deployment, production alias and rollback share a hosting quota.
    // Verify one inventory at a time and pace the individual requests.
    await Promise.all(Array.from({ length: 2 }, async () => {
        for (const file of remaining) {
            if (failure) return;
            try {
                await run(file);
                await delay(275);
            } catch (error) {
                failure ??= error;
            }
        }
    }));
    if (failure) throw failure;
}

async function collect() {
    const manifest = git("ls-tree", "-r", "--name-only", source, "--", "app/public").toString().trim().split("\n");
    const published = new Set(manifest.map(name => name.slice("app/public/".length)));
    const queue = new Set(["index.html", "metadata.json", "favicon.ico", ...published]);
    const files = new Map();
    const records = {};
    while (queue.size > files.size) {
        const batch = [...queue].filter(name => !files.has(name));
        await each(batch, async name => {
            const [archived, current] = await Promise.all([
                download(original, name), download(callback.origin, name),
            ]);
            assert.equal(hash(archived), hash(current), "Live deployment moved at " + name);
            if (published.has(name)) {
                assert.equal(hash(archived), hash(git("show", source + ":app/public/" + name)), "Review " + name);
            }
            const data = name === worker ? Buffer.from(excludeReturn(archived.toString())) : archived;
            files.set(name, data);
            records[name] = { original: hash(archived), candidate: hash(data) };
            for (const other of filesIn(name, archived)) queue.add(safe(other));
            assert.ok(queue.size < 600, "Unexpected deployment size");
        });
        console.log("Checked", files.size, "files. Discovered", queue.size);
    }
    for (const site of [original, callback.origin]) {
        assert.equal(hash(await download(site, "")), records["index.html"].original);
    }
    assert.ok([...files.keys()].some(file => file.endsWith("entry-497f426ba86b81fec4a16f82ad5378fe.js")));
    assert.ok([...files.keys()].filter(file => file.endsWith(".js")).length > 30);
    assert.deepEqual(Object.keys(records).filter(key => records[key].original !== records[key].candidate), [worker]);
    return { records, files };
}

async function prepare() {
    assert.ok(!fs.existsSync(output) && !fs.existsSync(receipt), "Review existing candidate first");
    const { records, files } = await collect();
    fs.mkdirSync(output);
    for (const [file, bytes] of files) {
        const dest = path.join(output, file);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, bytes, { flag: "wx" });
    }
    writeAccountReturn(output);
    packageWebsite(output, path.join(app, ".expo/callback-hosting"));
    fs.writeFileSync(receipt, JSON.stringify(records, null, 2) + "\n", { flag: "wx" });
    console.log("Callback candidate prepared. Original HTML", records["index.html"].original);
}

async function verify(target) {
    const before = target === "rollback" || target === "baseline";
    const site = target === "rollback" ? original : ["baseline", "live"].includes(target)
        ? callback.origin : "https://schoolmanager--" + target + ".expo.app";
    assert.match(target, /^[a-z0-9]{4,24}$/);
    if (!before) await verifyAccountReturn(site);
    const records = JSON.parse(fs.readFileSync(receipt, "utf8"));
    const names = Object.keys(records);
    const check = async name => {
        const expected = records[name || "index.html"][before ? "original" : "candidate"];
        assert.equal(hash(await download(site, name)), expected, "Review deployed file " + name);
    };
    await check("");
    await each(names, check);
    console.log("Verified", names.length, "files on", site);
}

if (require.main === module) {
    const action = process.argv[2];
    (action === "prepare" ? prepare() : verify(action)).catch(error => {
        console.error("Site verification failed.", error.cause?.code || error.message.slice(0, 170));
        process.exitCode = 1;
    });
}

module.exports = { excludeReturn, filesIn, safe, retryDelay, download };
