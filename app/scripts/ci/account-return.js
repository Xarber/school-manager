// SPDX-License-Identifier: AGPL-3.0-only
// This is an Expo Hosting route. The authorization response must never
// need a React page, browser storage, or a destination supplied in the URL.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const school = require("../../constants/xcenter.json");

const callback = new URL(school.callback);
const destination = school.api + "/api/account/callback";
const namedRegex = "^/xcenter-id/callback$";
const redirect = {
    file: callback.pathname, page: destination, namedRegex, routeKeys: {},
    methods: ["GET", "HEAD"], permanent: false, generated: true,
};

function withAccountReturn(manifest = {}) {
    assert.equal(callback.origin, "https://schoolmanager.expo.app");
    assert.match(callback.pathname, new RegExp(namedRegex));
    const redirects = manifest.redirects || [];
    const matches = rule => rule.namedRegex === namedRegex || rule.file === callback.pathname;
    for (const rule of redirects.filter(matches)) {
        assert.deepEqual(rule, redirect, "Conflicting sign-in redirect");
    }
    const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
    const others = (manifest.pageHeaders || []).filter(rule => rule.namedRegex !== namedRegex);
    const previous = (manifest.pageHeaders || []).filter(rule => rule.namedRegex === namedRegex);
    return {
        ...manifest,
        redirects: [redirect, ...redirects.filter(rule => !matches(rule))],
        pageHeaders: [...others, { namedRegex, headers: Object.assign({}, ...previous.map(rule => rule.headers), headers) }],
    };
}

// The single-page export has no server routes by default. Keep the route
// file visible so the web delivery artifact includes it across CI jobs.
function writeAccountReturn(root) {
    const files = ["_expo/routes.json", "_expo/.routes.json", ".expo-routes.json"]
        .map(name => path.join(root, name));
    const existing = files.filter(name => fs.existsSync(name));
    assert.ok(existing.length <= 1, "Review competing Expo Hosting manifests");
    const current = existing.length ? JSON.parse(fs.readFileSync(existing[0], "utf8")) : {};
    fs.writeFileSync(existing[0] || files[0], JSON.stringify(withAccountReturn(current), null, 2) + "\n");
}

// Expo Hosting serves the SPA fallback before redirects on a static upload.
// In the server layout it checks redirects first. Keep the original client
// tree and supply the same index for every other navigation, without a server
// function, a second JavaScript bundle or any private configuration.
function packageWebsite(root, output) {
    const source = path.resolve(root);
    const target = path.resolve(output);
    assert.ok(!target.startsWith(source + path.sep) && target !== source, "Keep the deployment outside the export");
    const route = path.join(source, "_expo/routes.json");
    const manifest = JSON.parse(fs.readFileSync(route, "utf8"));
    assert.deepEqual(manifest, withAccountReturn(manifest));
    for (const key of ["apiRoutes", "htmlRoutes", "notFoundRoutes", "rewrites", "middleware"]) {
        assert.ok(!Object.hasOwn(manifest, key), "Review server routes before uploading a single-page app");
    }

    const server = path.join(target, "server");
    fs.mkdirSync(target);
    fs.cpSync(source, path.join(target, "client"), { recursive: true, filter: file => file !== route });
    fs.mkdirSync(path.join(server, "_expo"), { recursive: true });
    fs.copyFileSync(path.join(source, "index.html"), path.join(server, "index.html"));
    const routes = {
        htmlRoutes: [{ file: "index.html", page: "/index", namedRegex: "^/.*$", routeKeys: {} }],
        apiRoutes: [], notFoundRoutes: [], rewrites: [], ...manifest,
    };
    fs.writeFileSync(path.join(server, "_expo/routes.json"), JSON.stringify(routes, null, 2) + "\n");
}

// Probe with public sentinel values. Do not follow the redirect, open a real
// login transaction or print a location containing authorization parameters.
async function verifyAccountReturn(site, request = fetch) {
    for (const reply of [{ code: "test+/=" }, { error: "access_denied" }]) {
        const source = new URL(callback.pathname, site);
        source.search = new URLSearchParams({ state: "route-check", ...reply }).toString();
        const response = await request(source, {
            redirect: "manual", credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(15000),
        });
        await response.body?.cancel();
        const expected = new URL(destination);
        expected.search = source.search;
        if (response.status !== 302 || response.headers.get("location") !== expected.href) {
            throw new Error("Unverified X-Center ID return route.");
        }
    }
}

module.exports = { callback, destination, withAccountReturn, writeAccountReturn, packageWebsite, verifyAccountReturn };
