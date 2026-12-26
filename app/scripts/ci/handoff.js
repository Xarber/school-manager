// SPDX-License-Identifier: AGPL-3.0-only
// Only a deliberately provisioned Apple release can request the entitlement.
// Keep the unsigned and sideloaded defaults free of extra signing requirements.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { origin, paths } = require("../../constants/handoff.json");
const { expo } = require("../../app.json");

const host = new URL(origin).hostname;
const associationPath = "/.well-known/apple-app-site-association";

function association(team) {
    assert.match(team, /^[A-Z0-9]{10}$/, "Expected the provisioned Apple team identifier");
    const app = team + "." + expo.ios.bundleIdentifier;
    return {
        applinks: { details: [{ appIDs: [app], components: paths.map(value => ({ "/": value })) }] },
        activitycontinuation: { apps: [app] },
    };
}

function withHandoff(config, team) {
    if (!team) return config;
    association(team);
    assert.equal(config.ios.bundleIdentifier, expo.ios.bundleIdentifier);
    assert.ok(!config.ios.appleTeamId || config.ios.appleTeamId === team, "Review the Apple team for Handoff");
    const domains = new Set(config.ios.associatedDomains);
    domains.add("applinks:" + host);
    domains.add("activitycontinuation:" + host);
    let configured = false;
    const plugins = config.plugins.map(plugin => {
        const [name, options] = Array.isArray(plugin) ? plugin : [plugin];
        if (name !== "expo-router") return plugin;
        assert.ok(!configured && (!options?.headOrigin || options.headOrigin === origin), "Review Router origins");
        configured = true;
        return [name, { ...options, headOrigin: origin }];
    });
    assert.ok(configured, "Expo Router is required for Handoff");
    return { ...config, plugins, ios: { ...config.ios, associatedDomains: [...domains] } };
}

// Assemble the association only in a full site candidate, after the web
// artifact has been unpacked. Uploading a dot directory through CI can omit it.
function packageHandoff(root, team) {
    if (!team) return;
    const body = JSON.stringify(association(team));
    const filename = path.join(root, "client", associationPath);
    const routes = path.join(root, "server", "_expo", "routes.json");
    const manifest = JSON.parse(fs.readFileSync(routes, "utf8"));
    const namedRegex = "^/\\.well-known/apple-app-site-association$";
    assert.ok(!manifest.pageHeaders.some(rule => rule.namedRegex === namedRegex), "Conflicting association headers");
    manifest.pageHeaders.push({ namedRegex, headers: { "Content-Type": "application/json" } });
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    fs.writeFileSync(filename, body, { flag: "wx" });
    fs.writeFileSync(routes, JSON.stringify(manifest, null, 2) + "\n");
}

async function verifyHandoff(url, team, request = fetch) {
    if (!team) return;
    const expected = association(team);
    const response = await request(new URL(associationPath, url), {
        credentials: "omit", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000),
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") || "", /^application\/json(?:;|$)/i);
    assert.deepEqual(await response.json(), expected, "Unexpected Apple association");
}

module.exports = { withHandoff, association, packageHandoff, verifyHandoff };
