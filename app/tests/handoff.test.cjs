// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const React = require("react");
const load = require("./load.cjs");
const mount = require("./render.cjs");
const { expo } = require("../app.json");
const school = require("../constants/xcenter.json");
const settings = require("../constants/handoff.json");
const { association, withHandoff, packageHandoff, verifyHandoff } = require("../scripts/ci/handoff");
const { writeAccountReturn, packageWebsite } = require("../scripts/ci/account-return");

const team = "ABCD123456";

test("Handoff requires an explicit team and preserves the existing signing identity and plugins", () => {
    assert.equal(withHandoff(expo), expo);
    assert.throws(() => withHandoff(expo, "test"));
    const conflict = { ...expo, ios: { ...expo.ios, appleTeamId: "DIFFERENT1" } };
    assert.throws(() => withHandoff(conflict, team));
    const config = withHandoff(expo, team);
    assert.deepEqual(withHandoff(config, team), config);
    assert.equal(config.ios.appleTeamId, undefined);
    assert.deepEqual(config.ios.associatedDomains, [
        "applinks:schoolmanager.expo.app", "activitycontinuation:schoolmanager.expo.app",
    ]);
    assert.ok(config.plugins.some(entry => entry[0] === "expo-router" && entry[1].headOrigin === settings.origin));
    assert.deepEqual(association(team).activitycontinuation.apps, [team + "." + expo.ios.bundleIdentifier]);
    assert.deepEqual(association(team).applinks.details[0].components.map(item => item["/"]), [
        "/home", "/calendar", "/registry", "/registry/schedule", "/registry/homework",
        "/registry/lessons/all", "/registry/planner", "/ai",
    ]);
});

test("only full site packaging can publish the association and rejects an HTML fallback", async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "school-handoff-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const root = path.join(dir, "web");
    fs.mkdirSync(path.join(root, "_expo"), { recursive: true });
    fs.writeFileSync(path.join(root, "index.html"), "index");
    writeAccountReturn(root);
    const output = path.join(dir, "package");
    packageWebsite(root, output);
    const file = path.join(output, "client/.well-known/apple-app-site-association");
    packageHandoff(output, "");
    assert.equal(fs.existsSync(file), false);
    await verifyHandoff(settings.origin, "", () => assert.fail());
    packageHandoff(output, team);
    const routes = JSON.parse(fs.readFileSync(path.join(output, "server/_expo/routes.json")));
    const endpoint = "/.well-known/apple-app-site-association";
    const [rule] = routes.pageHeaders.filter(item => new RegExp(item.namedRegex).test(endpoint));
    assert.equal(rule.headers["Content-Type"], "application/json");
    assert.equal(new RegExp(rule.namedRegex).test("/xwell-known/apple-app-site-association"), false);
    const candidate = (url, init) => {
        assert.equal(url.pathname, endpoint);
        assert.equal(init.redirect, "error");
        return new Response(fs.readFileSync(file), { headers: rule.headers });
    };
    await verifyHandoff(settings.origin, team, candidate);
    await assert.rejects(verifyHandoff(settings.origin, team, () => new Response("<html/>")));
    await assert.rejects(verifyHandoff(settings.origin, "0123456789", candidate));
    assert.throws(() => packageHandoff(output, team), /Conflicting/);
});

async function render(t, provisioned = true) {
    const storage = new Map();
    const dbpaths = { override: false, use: school.api };
    const screen = { path: "/home", params: {}, isAuthenticated: true, ready: true, dbpaths, storage };
    const config = withHandoff(expo, provisioned ? team : "");
    const { HandoffProvider, HandoffOption } = load("components/AppleHandoff.ios.tsx", storage, {
        react: React, "react/jsx-runtime": require("react/jsx-runtime"),
        "expo-constants": { __esModule: true, ExecutionEnvironment: { Standalone: "standalone" },
            default: { executionEnvironment: "standalone", expoConfig: {
                ios: config.ios, extra: { router: { headOrigin: settings.origin } },
            } } },
        "expo-router": { useGlobalSearchParams: () => screen.params, usePathname: () => screen.path },
        "expo-router/head": ({ children }) => React.createElement("section", { id: "activity" },
            React.Children.map(children, child => JSON.stringify(child.props))),
        "@/constants/handoff.json": settings,
        "@/constants/AuthContext": { useAppLockContext: () => screen },
        "@/constants/NetworkContext": { useNetworkContext: () => screen },
        "@/data/db": { dbpaths }, "@/constants/i18n": { t: key => key },
        "./SchoolControls": { Note: "span" },
        "./OptionList": { OptionLine: props => { screen.toggle = props.onPress; return null; } },
    });
    const view = await mount(t, () => screen, () => React.createElement(HandoffOption),
        child => React.createElement(HandoffProvider, {}, child));
    return { ...view, screen, activity: () => document.querySelector("#activity")?.textContent };
}

test("unconfigured iOS devices have no Handoff option", async t => {
    const { screen, activity } = await render(t, false);
    assert.equal(screen.toggle, undefined);
    assert.equal(activity(), undefined);
});

test("only unlocked, opted-in first-party sections can request an Apple activity", async t => {
    const { screen, act, render: rerender, activity } = await render(t);
    assert.equal(activity(), undefined);
    await act(screen.toggle);
    assert.match(activity(), /School Manager/);
    assert.match(activity(), /expo:spotlight.*false/);
    for (const [path, params] of [
        ["/profile/chat", {}], ["/modal/review", {}], ["/ai", { q: "private" }],
        ["/registry/homework", { id: "item" }], ["/registry/lessons/all", { id: "all", view: "scheduled" }],
        ["/xcenter-id/callback", {}], ["/home", { "#": "code" }], ["/registry/lessons/someone", {}],
    ]) {
        Object.assign(screen, { path, params });
        await rerender();
        assert.equal(activity(), undefined);
    }
    Object.assign(screen, { path: "/registry/lessons/all", params: { id: "all" } });
    await rerender();
    assert.ok(activity());
    for (const [value, key, blocked] of [[screen, "isAuthenticated", false], [screen, "ready", false],
        [screen.dbpaths, "override", true], [screen.dbpaths, "use", "https://independent.example"]]) {
        const original = value[key];
        value[key] = blocked;
        await rerender();
        assert.equal(activity(), undefined);
        value[key] = original;
    }
    await act(screen.toggle);
    assert.equal(activity(), undefined);
    assert.deepEqual([...screen.storage.values()], ["0"]);
});
