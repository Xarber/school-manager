// SPDX-License-Identifier: AGPL-3.0-only
// The issuer permits a form submission to the registered Expo origin. A
// cross-origin 302 here would still be part of that form submission. Finish
// it with a standalone document before navigating to the School Manager API.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const school = require("../../constants/xcenter.json");

const callback = new URL(school.callback);
const destination = school.api + "/api/account/callback";
const namedRegex = "^/xcenter-id/callback$";
const route = { file: "account-return.html", page: "/account-return", namedRegex, routeKeys: {} };
const fallback = { file: "index.html", page: "/index", namedRegex: "^/.*$", routeKeys: {} };

// The document is byte-identical for every request. Never interpolate a
// response, load app code or take the destination from the query string.
const script = `
const query = location.search;
const reply = new URLSearchParams(query);
if (self === top && reply.has("state") && (reply.has("code") || reply.has("error"))) {
    location.replace(${JSON.stringify(destination)} + query);
} else {
    const italian = navigator.language.startsWith("it");
    document.documentElement.lang = italian ? "it" : "en";
    document.body.textContent = italian
        ? "Torna a School Manager e avvia di nuovo l’accesso."
        : "Return to School Manager and start sign-in again.";
}
`;
const digest = createHash("sha256").update(script).digest("base64");
const headers = {
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; script-src 'sha256-" + digest +
        "'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
};
const returnPage = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex, nofollow">
<title>School Manager</title>
</head>
<body>
<noscript>Enable JavaScript and start sign-in again in School Manager.
<span lang="it">Attiva JavaScript e riavvia l’accesso in School Manager.</span></noscript>
<script>${script}</script>
</body>
</html>
`;

function withAccountReturn(manifest = {}) {
    assert.equal(callback.origin, "https://schoolmanager.expo.app");
    assert.match(callback.pathname, new RegExp(namedRegex));
    // Accept only the previous exact redirect when repackaging the existing site.
    const redirects = (manifest.redirects || []).filter(rule => {
        if (rule.namedRegex !== namedRegex && rule.file !== callback.pathname) return true;
        assert.deepEqual(rule, {
            file: callback.pathname, page: destination, namedRegex, routeKeys: {},
            methods: ["GET", "HEAD"], permanent: false, generated: true,
        }, "Conflicting sign-in redirect");
        return false;
    });
    if (manifest.htmlRoutes) assert.deepEqual(manifest.htmlRoutes, [route], "Review existing HTML routes");
    const others = (manifest.pageHeaders || []).filter(rule => rule.namedRegex !== namedRegex);
    const previous = (manifest.pageHeaders || []).filter(rule => rule.namedRegex === namedRegex);
    return {
        ...manifest,
        redirects, htmlRoutes: [route],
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

// Expo Hosting serves the SPA fallback first on a static upload. In the
// server layout we can match the registered path before that fallback and
// leave every client asset unchanged.
function packageWebsite(root, output) {
    const source = path.resolve(root);
    const target = path.resolve(output);
    assert.ok(!target.startsWith(source + path.sep) && target !== source, "Keep the deployment outside the export");
    const route = path.join(source, "_expo/routes.json");
    const manifest = withAccountReturn(JSON.parse(fs.readFileSync(route, "utf8")));
    for (const key of ["apiRoutes", "notFoundRoutes", "rewrites", "middleware"]) {
        assert.ok(!Object.hasOwn(manifest, key), "Review server routes before uploading a single-page app");
    }

    const server = path.join(target, "server");
    fs.mkdirSync(target);
    fs.cpSync(source, path.join(target, "client"), { recursive: true, filter: file => file !== route });
    fs.mkdirSync(path.join(server, "_expo"), { recursive: true });
    fs.copyFileSync(path.join(source, "index.html"), path.join(server, "index.html"));
    fs.writeFileSync(path.join(server, manifest.htmlRoutes[0].file), returnPage);
    const routes = {
        apiRoutes: [], notFoundRoutes: [], rewrites: [], ...manifest,
        htmlRoutes: [...manifest.htmlRoutes, fallback],
    };
    fs.writeFileSync(path.join(server, "_expo/routes.json"), JSON.stringify(routes, null, 2) + "\n");
}

// CI runs against the raw Expo export. To repeat a browser check on the
// exact hosted artifact, also accept its paired client and server trees.
function previewRoutes(directory) {
    if (!directory) return withAccountReturn();
    const root = path.resolve(directory);
    const file = path.join(root, "_expo/routes.json");
    if (fs.existsSync(file)) return withAccountReturn(JSON.parse(fs.readFileSync(file, "utf8")));

    assert.equal(path.basename(root), "client", "Expected an export or a packaged testing site.");
    const server = path.join(root, "../server");
    const routes = JSON.parse(fs.readFileSync(path.join(server, "_expo/routes.json"), "utf8"));
    const { apiRoutes, notFoundRoutes, rewrites, htmlRoutes, ...manifest } = routes;
    assert.deepEqual([apiRoutes, notFoundRoutes, rewrites], [[], [], []]);
    assert.deepEqual(htmlRoutes, [route, fallback]);
    assert.ok(!Object.hasOwn(manifest, "middleware"));
    assert.equal(fs.readFileSync(path.join(server, route.file), "utf8"), returnPage);
    assert.ok(fs.readFileSync(path.join(server, "index.html")).equals(fs.readFileSync(path.join(root, "index.html"))));
    const checked = withAccountReturn({ ...manifest, htmlRoutes: [route] });
    assert.deepEqual(checked, { ...manifest, htmlRoutes: [route] });
    return checked;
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
        const protectedPage = response.status === 200 && !response.headers.has("location") &&
            response.headers.get("content-type")?.startsWith("text/html") &&
            Object.entries(headers).every(([name, value]) => response.headers.get(name) === value);
        if (!protectedPage || await response.text() !== returnPage) {
            if (!response.bodyUsed) await response.body?.cancel();
            throw new Error("Unverified X-Center ID return route.");
        }
    }
}

module.exports = { callback, destination, returnPage, withAccountReturn, writeAccountReturn, packageWebsite, previewRoutes, verifyAccountReturn };
