const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { prepare, always, publicAsset } = require("../scripts/ci/web-shell");
const origin = "https://example.test";
const artwork = "/assets/assets/icons/icon-private/icon-private-light." + "c".repeat(32) + ".png";

function fixture() {
    const entry = "_expo/static/js/web/entry-1234.js";
    const assets = new Map(always.map(key => [key, Buffer.from(key)]));
    assets.set("index.html", Buffer.from('<html><head><title>Expo</title></head><body><script src="/' + entry + '"></script></body></html>'));
    assets.set(entry, Buffer.from("Start the app"));
    assets.set("_expo/static/css/style-123.css", Buffer.from("body { color: azure }"));
    assets.set("_expo/static/js/web/[action]-abcd.js", Buffer.from("Open the editor"));
    assets.set("_expo/static/js/web/[id]-1234.js", Buffer.from("Open an assignment"));
    assets.set("_expo/static/js/web/[page]-1234.js", Buffer.from("Read the release notes"));
    assets.set("_expo/static/js/web/+not-found-1234.js", Buffer.from("Missing route"));
    assets.set("assets/abc.ttf", Buffer.from("A sample font"));
    assets.set(artwork.slice(1), Buffer.from("Alternate icon"));
    return { assets, entry };
}

function browser(blocked, windows = [], adjust = () => {}) {
    const { assets } = fixture();
    adjust(assets);
    const { code, id, downloads } = prepare(assets);
    const handlers = {};
    const caches = new Map([["school-manager-shell-obsolete", new Map()], ["another-app", new Map()]]);
    const requests = [];
    let activated = false;
    let claim = false;
    let update = false;
    const self = {
        location: { origin },
        addEventListener(name, callback) { handlers[name] = callback; },
        skipWaiting: async () => { activated = true; },
        clients: { claim: async () => { claim = true; }, matchAll: async () => windows },
        registration: { update: async () => { update = true; } },
    };
    vm.runInNewContext(code, {
        self, URL, Response, crypto: crypto.webcrypto, btoa,
        fetch: async (target, options) => {
            requests.push(target);
            assert.equal(options.credentials, "omit");
            assert.equal(options.redirect, "error");
            if (blocked?.(target)) throw new Error("Offline");
            const bytes = downloads.get(target) || assets.get(target.slice(1));
            if (options.integrity) {
                assert.equal(options.integrity, "sha256-" + crypto.createHash("sha256").update(bytes).digest("base64"),
                    "Integrity mismatch");
            }
            return new Response(bytes);
        },
        caches: {
            keys: async () => [...caches.keys()],
            delete: async key => caches.delete(key),
            match: async (request, options) => caches.get(options.cacheName)?.get(request.url),
            open: async key => {
                if (!caches.has(key)) caches.set(key, new Map());
                const cache = caches.get(key);
                return {
                    keys: async () => [...cache.keys()].map(url => ({ url })),
                    put: async (name, value) => cache.set(name.url || name, value),
                    match: async name => {
                        const value = cache.get(name.url || name);
                        return value?.clone ? value.clone() : value;
                    },
                };
            },
        },
    });
    function emit(type, params = {}) {
        let response;
        const wait = result => { response = result; };
        handlers[type]({ ...params, waitUntil: wait, respondWith: wait });
        return response;
    }
    function fetch(target, mode, headers, method = "GET") {
        return emit("fetch", { request: { url: new URL(target, origin).href, mode, method, headers: new Headers(headers) } });
    }
    return { id, code, emit, fetch, caches, requests, downloads, assets, current: () => caches.get("school-manager-shell-" + id),
        status: () => ({ activated, claim, update }) };
}

test("single-page export prepares metadata, versions cache by content and refuses missing chunks", () => {
    const { assets, entry } = fixture();
    const first = prepare(assets);
    assert.ok(first.html.includes("/manifest.webmanifest") && first.html.includes("School Manager"));
    assert.deepEqual(prepare(assets), first);
    assets.set(entry, Buffer.from("Updated"));
    assert.notEqual(prepare(assets).id, first.id);
    assets.delete(entry);
    assert.throws(() => prepare(assets), /Missing web chunk/);
    for (const name of ["_expo/static/js/web/main.js.map", ".env", "api/records.json", "assets/../file.js",
        "welcome/account/index.html", "assets/data-42.json", "assets/.DS_Store", "assets/foo?email=one.ttf"]) {
        assert.equal(publicAsset(name), false);
    }
});

test("offline readiness requires every public file, including the entry and deferred routes", async () => {
    const app = browser();
    const check = async () => {
        let reply;
        await app.emit("message", {
            data: { type: "CHECK_OFFLINE" },
            ports: [{ postMessage: value => { reply = value; } }],
        });
        return reply;
    };

    assert.equal(await check(), false);
    await app.emit("install");
    await app.emit("activate");
    const requests = app.requests.length;
    assert.equal(await check(), true);
    for (const file of ["/index.html", "/_expo/static/js/web/[page]-1234.js"]) {
        const previous = app.current().get(file);
        assert.ok(previous);
        app.current().delete(file);
        // A stale or unrelated URL must not make up the missing entry.
        app.current().set(file + "?old", previous);
        assert.equal(await check(), false);
        app.current().set(file, previous);
        assert.equal(await check(), true);
    }
    assert.equal(app.requests.length, requests);
});

test("incomplete install preserves the active release and discards the partial copy", async () => {
    const app = browser(target => target.endsWith(".bin"));
    await assert.rejects(app.emit("install"), /Offline/);
    assert.equal(app.current(), undefined);
    assert.equal(app.caches.has("school-manager-shell-obsolete"), true);
    assert.equal(app.status().activated, false);
});

test("a cold install groups small files without caching the archive, private artwork or account URLs", async () => {
    const large = Buffer.alloc(250_000, 42);
    const app = browser(undefined, [], assets => {
        for (let i = 0; i < 160; i++) assets.set("assets/tour-" + i + ".png", Buffer.alloc(28_000, i));
        assets.set("assets/large.wasm", large);
        assets.set("api/account/callback", Buffer.from("Must never leave the server"));
    });
    await app.emit("install");
    assert.equal(app.requests[0], "/index.html");
    assert.equal(app.downloads.size, 3);
    assert.equal(app.requests.length, 5);
    assert.ok(app.requests.includes("/assets/large.wasm"));
    for (const [url, bytes] of app.downloads) {
        assert.ok(!app.current().has(url));
        assert.ok(!bytes.includes("Must never leave the server") && !bytes.includes("Alternate icon"));
        assert.ok(bytes.length <= 2 * 1024 * 1024);
    }
    for (const [name, bytes] of app.assets) {
        if (!publicAsset(name) || name === artwork.slice(1)) continue;
        const cached = app.current().get("/" + name);
        assert.ok(cached, name);
        assert.deepEqual(Buffer.from(await cached.clone().arrayBuffer()), bytes);
    }
    assert.equal(app.current().get("/assets/tour-1.png").headers.get("Content-Type"), "image/png");
    assert.equal(app.current().get("/_expo/static/js/web/[id]-1234.js").headers.get("Content-Type"), "text/javascript");
});

test("a corrupt offline group stops installation without a burst of individual fallback requests", async () => {
    const app = browser();
    const bytes = app.downloads.values().next().value;
    bytes[0] ^= 1;
    await assert.rejects(app.emit("install"), /Integrity mismatch/);
    assert.equal(app.requests.length, 2);
    assert.equal(app.current(), undefined);
    assert.ok(app.caches.has("school-manager-shell-obsolete"));
});

test("installation omits assigned artwork, verifies it on use and keeps it available offline", async () => {
    let offline = false;
    const app = browser(() => offline);
    await app.emit("install");
    assert.doesNotMatch(app.code, /icon-private/);
    assert.ok(!app.requests.includes(artwork));
    const image = (path, destination = "image") => app.emit("fetch", { request: {
        url: new URL(path, origin).href, method: "GET", headers: new Headers(), destination,
    } });
    assert.equal(image(artwork, "document"), undefined);
    assert.equal(image(artwork + "?profile=data"), undefined);
    assert.equal(image(artwork.replace("c".repeat(32), "d".repeat(32))), undefined);
    assert.equal(await (await image(artwork)).text(), "Alternate icon");
    offline = true;
    assert.equal(await (await image(artwork)).text(), "Alternate icon");
    assert.equal(app.requests.filter(name => name === artwork).length, 1);
    assert.ok(![...app.current().keys()].some(key => key.includes("icon-private")));
});

test("navigation and authentication never add private addresses or responses to the public cache", async () => {
    const app = browser();
    await app.emit("install");
    const keys = [...app.current().keys()];
    const count = app.requests.length;
    for (const target of ["/", "/registry/lessons/abc-42?owner=1", "/welcome/account/login?state=sensitive", "/calendar"]) {
        const shell = await (await app.fetch(target, "navigate")).text();
        assert.match(shell, /<title>School Manager/);
        assert.match(shell, /name="apple-mobile-web-app-title" content="School Manager"/);
        assert.match(shell, /name="application-name" content="School Manager"/);
    }
    assert.equal(await (await app.fetch("/assets/abc.ttf")).text(), "A sample font");
    for (const [chunk, text] of [
        ["[action]-abcd", "Open the editor"], ["[id]-1234", "Open an assignment"],
        ["[page]-1234", "Read the release notes"], ["+not-found-1234", "Missing route"],
    ]) {
        assert.equal(await (await app.fetch("/_expo/static/js/web/" + chunk + ".js")).text(), text);
    }
    for (const target of ["/api/me", "/api/account/callback?code=private", "/xcenter-id/callback?state=test&code=private", "https://elsewhere.test/registry",
        "/.well-known/assetlinks.json", "/assets/abc.ttf?data=personal"]) {
        assert.equal(app.fetch(target, "navigate"), undefined);
    }
    assert.equal(app.fetch("/assets/abc.ttf", "cors", { Authorization: "Example" }), undefined);
    assert.equal(app.fetch("/index.html", "navigate", { "X-School-Session": "Example" }), undefined);
    assert.equal(app.fetch("/index.html", "navigate", {}, "POST"), undefined);
    assert.deepEqual([...app.current().keys()], keys);
    assert.equal(app.requests.length, count);
});

test("only the user-approved worker activation claims pages and prunes app caches", async () => {
    const app = browser();
    await app.emit("install");
    let received;
    app.emit("message", { data: { type: "GET_RELEASE" }, ports: [{ postMessage: value => { received = value; } }] });
    assert.equal(received.id, app.id);
    assert.equal(received.notes.it.highlights.length, 3);
    await app.emit("message", { data: { type: "ACTIVATE_UPDATE", id: "another" } });
    assert.equal(app.status().activated, false);
    await app.emit("message", { data: { type: "ACTIVATE_UPDATE", id: app.id } });
    assert.equal(app.status().activated, true);
    await app.emit("activate");
    assert.equal(app.status().claim, true);
    assert.ok(app.caches.has("another-app") && !app.caches.has("school-manager-shell-obsolete"));
});

test("restore evicted files with integrity checks and show an explicit offline fallback on a second failure", async () => {
    let offline = false;
    const app = browser(() => offline);
    await app.emit("install");
    app.current().delete("/assets/abc.ttf");
    assert.equal(await (await app.fetch("/assets/abc.ttf")).text(), "A sample font");
    for (const [chunk, text] of [
        ["[action]-abcd", "Open the editor"], ["[id]-1234", "Open an assignment"],
        ["[page]-1234", "Read the release notes"], ["+not-found-1234", "Missing route"],
    ]) {
        assert.equal(await (await app.fetch("/_expo/static/js/web/" + chunk + ".js")).text(), text);
    }
    assert.ok(app.current().has("/assets/abc.ttf"));
    app.current().delete("/index.html");
    offline = true;
    const failed = await app.fetch("/registry", "navigate");
    assert.equal(failed.status, 503);
    assert.match(await failed.text(), /Offline/);
    assert.equal(app.status().update, true);
});

test("localized public manifests agree on the installed identity and provide real assets and shortcuts", () => {
    const directory = path.resolve(__dirname, "../public");
    for (const filename of ["manifest-en.json", "manifest-it.json", "manifest.webmanifest"]) {
        const manifest = JSON.parse(fs.readFileSync(path.join(directory, filename), "utf8"));
        assert.equal(manifest.id, "/com.xarber.schoolmanager");
        assert.equal(manifest.scope, "/");
        assert.equal(manifest.start_url, "/");
        assert.equal(manifest.display, "standalone");
        assert.deepEqual(manifest.display_override, ["window-controls-overlay", "standalone"]);
        assert.equal(manifest.lang, filename.includes("-it") ? "it" : "en");
        assert.ok(manifest.icons.some(item => item.purpose === "maskable"));
        assert.equal(manifest.shortcuts.length, 4);
        for (const item of [...manifest.icons, ...manifest.shortcuts.flatMap(shortcut => shortcut.icons)]) {
            assert.ok(publicAsset(item.src.slice(1)) && fs.existsSync(path.join(directory, item.src)), item.src);
        }
    }
});

test("a second tab keeps only the last release's public versioned files", async () => {
    const hash = "3".repeat(32);
    const script = origin + "/_expo/static/js/web/[page]-" + hash + ".js";
    const icon = origin + "/assets/brand/school." + hash + ".png";
    const blocked = origin + "/_expo/static/js/web/editor-" + hash + ".js";
    const old = "school-manager-shell-" + "0".repeat(24);
    const stale = "school-manager-previous-" + "9".repeat(24);
    for (const count of [1, 2]) {
        const app = browser(undefined, Array(count).fill({}));
        await app.emit("install");
        const earlier = new Map();
        for (const url of [script, icon, blocked, script + "?key=private", "https://outside.test" + new URL(script).pathname,
            origin + "/index.html", origin + "/api/messages/" + hash + ".js", origin + "/_expo/static/js/web/editor.js"]) {
            const headers = new Headers({ "Cache-Control": url === blocked ? "no-store" : "no-cache" });
            earlier.set(url, { type: "basic", url, headers, ok: true, redirected: false });
        }
        app.caches.set(old, earlier);
        app.caches.set(stale, new Map(earlier));
        await app.emit("activate");
        assert.ok(!app.caches.has(old) && !app.caches.has(stale));
        const retained = app.caches.get("school-manager-previous-" + app.id);
        if (count === 1) {
            assert.equal(retained, undefined);
            continue;
        }
        assert.deepEqual([...retained.keys()], [script, icon]);
        const request = { method: "GET", headers: new Headers(), destination: "script", url: script };
        const fetch = patch => app.emit("fetch", { clientId: "tab", request: { ...request, ...patch } });
        assert.equal((await fetch()).url, script);
        assert.equal((await fetch({ url: icon, destination: "image" })).url, icon);
        assert.equal(fetch({ headers: new Headers({ Authorization: "Example" }) }), undefined);
        assert.equal(fetch({ destination: "document" }), undefined);
        assert.equal(fetch({ url: script + "?private" }), undefined);
        assert.equal(app.emit("fetch", { request }), undefined);
    }
});

test("the browser installs the two web sizes and skips packaged device frames", () => {
    const { assets } = fixture();
    const prefix = "assets/assets/images/tour-calendar-";
    const pathFor = name => prefix + name + "-light-it." + "a".repeat(32) + ".png";
    for (const name of ["webDesktop", "webMobile", "desktop", "androidPhone", "androidTablet", "iphone", "ipad"]) {
        assets.set(pathFor(name), Buffer.from(name));
    }
    const { files } = prepare(assets);
    const matches = files.map(([path]) => path).filter(path => path.startsWith("/" + prefix));
    assert.deepEqual(matches, ["/" + pathFor("webDesktop"), "/" + pathFor("webMobile")]);
});
