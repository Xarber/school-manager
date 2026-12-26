// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const { createRequestHandler } = require("expo-server/adapter/abstract");
const { callback, destination, withAccountReturn, verifyAccountReturn } = require("../scripts/ci/account-return");

function hosting() {
    const rules = withAccountReturn();
    const compile = entries => entries.map(entry => ({ ...entry, namedRegex: new RegExp(entry.namedRegex) }));
    return createRequestHandler({
        getRoutesManifest: () => ({
            htmlRoutes: [], apiRoutes: [], notFoundRoutes: [],
            redirects: compile(rules.redirects), pageHeaders: compile(rules.pageHeaders),
        }),
    });
}

test("Expo preserves both replies, always targets the API and leaves sibling routes alone", async () => {
    const handle = hosting();
    assert.equal(callback.href, "https://schoolmanager.expo.app/xcenter-id/callback");
    assert.equal(destination, "https://schoolmanager-api.xcenter.it/api/account/callback");
    await verifyAccountReturn(callback.origin, (url, init) => {
        assert.equal(init.redirect, "manual");
        assert.equal(init.credentials, "omit");
        return handle(new Request(url, init));
    });
    const answer = await handle(new Request(callback + "?state=test&next=https%3A%2F%2Fexample.org"));
    const target = new URL(answer.headers.get("location"));
    assert.equal(target.origin + target.pathname, destination);
    assert.equal(target.searchParams.get("state"), "test");
    for (const path of ["/", "/xcenter-id/callback/other", "/xcenter-id/callback-wrong"]) {
        const response = await handle(new Request(new URL(path, callback)));
        assert.equal(response.status, 404);
    }
    const post = await handle(new Request(callback, { method: "POST" }));
    assert.equal(post.status, 404);
});

test("installing the callback twice keeps other routes and rejects a conflicting destination", () => {
    const ordinary = { namedRegex: "^/docs$", page: "/help" };
    const installed = withAccountReturn({ redirects: [ordinary], headers: { "X-Test": "yes" } });
    assert.deepEqual(withAccountReturn(installed), installed);
    assert.equal(installed.redirects.at(-1), ordinary);
    assert.equal(installed.headers["X-Test"], "yes");
    assert.equal(installed.pageHeaders[0].headers["Cache-Control"], "private, no-store");
    assert.throws(() => withAccountReturn({
        redirects: [...installed.redirects, { ...installed.redirects[0], page: "https://example.test/" }],
    }), /Conflicting/);
});

test("a static fallback, a permanent redirect or a lost query prevents promotion", async () => {
    for (const [status, location] of [
        [200, ""], [301, destination], [302, destination], [302, "https://elsewhere.test/"],
    ]) {
        await assert.rejects(verifyAccountReturn(callback.origin,
            () => new Response(null, { status, headers: { location } })), /Unverified/);
    }
});

test("the legacy worker bypasses only the two exact return paths", () => {
    const { excludeReturn } = require("../scripts/ci/callback-site");
    const vm = require("node:vm");
    const code = [
        'self.addEventListener("fetch", (e) => {',
        "  const url = new URL(e.request.url);",
        "  e.respondWith('legacy');",
        "});",
    ].join("\n");
    let listener;
    const self = { location: callback, addEventListener(name, fn) { listener = fn; } };
    vm.runInNewContext(excludeReturn(code), { self, URL });
    for (const [url, expected] of [
        [callback + "?code=sample", false], [destination + "?state=sample", false],
        [callback.origin + "/profile", true], [callback + "/more", true],
        ["https://another.test" + callback.pathname, true],
    ]) {
        let intercepted = false;
        listener({ request: { url }, respondWith() { intercepted = true; } });
        assert.equal(intercepted, expected);
    }
    assert.throws(() => excludeReturn("an updated service worker"), /Unrecognized/);
});

test("the recovery inventory accepts local, referenced assets without following links off site", () => {
    const { safe, filesIn } = require("../scripts/ci/callback-site");
    const bundle = '["/_expo/static/js/web/topic.js","/assets/@expo/icons.png","https://example.test/a.png","/api/user"]';
    assert.deepEqual(filesIn("app.js", bundle), ["_expo/static/js/web/topic.js", "assets/@expo/icons.png"]);
    for (const name of ["/index.html", "assets/../profile", ".env", "file?code=example", "https://example.test/a.png"]) {
        assert.throws(() => safe(name), /Unexpected/);
    }
});

test("the delivery artifact keeps the same web shell and places the callback before SPA navigation", async t => {
    const fs = require("node:fs");
    const path = require("node:path");
    const { packageWebsite, writeAccountReturn } = require("../scripts/ci/account-return");
    const dir = fs.mkdtempSync(path.join(__dirname, "../node_modules/school-hosting-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const root = path.join(dir, "web");
    fs.mkdirSync(path.join(root, "_expo"), { recursive: true });
    fs.writeFileSync(path.join(root, "index.html"), "same index");
    fs.writeFileSync(path.join(root, "_expo/entry.js"), "same bundle");
    writeAccountReturn(root);
    const output = path.join(dir, "hosted");
    packageWebsite(root, output);
    assert.equal(fs.readFileSync(path.join(output, "client/_expo/entry.js"), "utf8"), "same bundle");
    assert.equal(fs.existsSync(path.join(output, "client/_expo/routes.json")), false);
    assert.equal(fs.readFileSync(path.join(output, "server/index.html"), "utf8"), "same index");
    const manifest = JSON.parse(fs.readFileSync(path.join(output, "server/_expo/routes.json"), "utf8"),
        (key, value) => key === "namedRegex" ? new RegExp(value) : value);
    const handle = createRequestHandler({
        getRoutesManifest: () => manifest,
        getHtml: (_, route) => fs.readFileSync(path.join(output, "server", route.page + ".html"), "utf8"),
    });
    await verifyAccountReturn(callback.origin, (url, init) => handle(new Request(url, init)));
    const deepLink = await handle(new Request(callback.origin + "/profile/settings"));
    assert.equal(deepLink.status, 200);
    assert.equal(await deepLink.text(), "same index");
    assert.throws(() => packageWebsite(root, root), /outside/);
    fs.writeFileSync(path.join(root, "_expo/.routes.json"), "{}");
    assert.throws(() => writeAccountReturn(root), /competing/);
});

test("a throttled callback-site inventory respects the server delay and still checks the returned asset", async () => {
    const { download, retryDelay } = require("../scripts/ci/callback-site");
    const now = Date.parse("2026-01-01T10:00:00Z");
    assert.equal(retryDelay("Thu, 01 Jan 2026 10:00:10 GMT", now), 10_000);
    assert.equal(retryDelay(null), 60_000);
    const delays = [];
    const site = "https://school.example.test";
    const rateLimit = () => new Response("", { status: 429, headers: { "Retry-After": "9" } });
    const pause = async value => delays.push(value);
    const request = async () => delays.length ? new Response("javascript") : rateLimit();
    const data = await download(site, "entry.js", request, pause);
    assert.equal(data.toString(), "javascript");
    assert.deepEqual(delays, [9000]);
    await assert.rejects(download(site, "entry.js", rateLimit, pause), /rate limiting/);
    const longDelay = () => new Response("", { status: 429, headers: { "Retry-After": "301" } });
    await assert.rejects(download(site, "entry.js", longDelay, pause), /rate limiting/);
    await assert.rejects(download(site, "entry.js", async () => new Response("", { status: 404 }), pause), /Missing/);
    assert.deepEqual(delays, [9000, 9000, 9000]);
});
