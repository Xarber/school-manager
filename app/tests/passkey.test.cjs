// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash, randomBytes } = require("node:crypto");
const load = require("./load.cjs");

const server = "https://api.example.test";
const site = "https://school.test";
const key = { id: "local", name: "USB key" };
const login = { success: true, token: "synthetic", email: "student@example.test" };
const code = randomBytes(32).toString("base64url");
const handoff = { code, api: server };
const digest = value => createHash("sha256").update(value).digest("hex");

function client({ platform = "web", open, respond } = {}) {
    const calls = [];
    const redirects = [];
    const modules = {
        "expo-auth-session": { makeRedirectUri: ({ native }) => native },
        "expo-crypto": {
            getRandomBytesAsync: async size => randomBytes(size),
            CryptoDigestAlgorithm: { SHA256: "SHA256" },
            digestStringAsync: async (_, value) => digest(value),
        },
        "expo-web-browser": { openAuthSessionAsync: open },
        "react-native": { Platform: { OS: platform } },
        "@/utils/deviceInfo": { getSessionMetadataHeaders: () => ({}) },
        "@/utils/apiFetch": { apiFetch: async (target, init) => {
            assert.equal(new URL(target).origin, server);
            const request = { route: new URL(target).pathname, headers: init.headers, ...JSON.parse(init.body) };
            calls.push(request);
            const value = respond(request);
            return { ok: value?.success === true, json: async () => value };
        } },
        "@simplewebauthn/browser": {
            startRegistration: async ({ optionsJSON }) => ({ demo: "enrolled", optionsJSON }),
            startAuthentication: async ({ optionsJSON }) => ({ demo: "used", optionsJSON }),
        },
    };
    const storage = new Map();
    const native = load("utils/passkeyLogin.ts", storage, modules);
    const browser = load("utils/passkeyBrowser.ts", storage, { ...modules, "./passkeyLogin": native }, {
        window: { location: { replace: url => redirects.push(url) } },
    });
    return { ...native, ...browser, calls, redirects };
}

test("legacy keys on a phone use a one-use return, bound to the action and original verifier", async () => {
    for (const action of ["login", "add"]) {
        const callback = "schoolmanager://passkeys/" + action;
        const browserUrl = site + "/passkeys/" + action + "#exchangeCode=" + code;
        const app = client({
            platform: "ios",
            open: async (page, returnUrl) => {
                assert.equal(page, browserUrl);
                assert.equal(returnUrl, callback);
                return { type: "success", url: callback + "?exchangeCode=" + code };
            },
            respond: request => {
                assert.equal(request.action, action);
                assert.equal(request.headers.Authorization, action === "add" ? "Bearer synthetic" : undefined);
                if (request.route.endsWith("/start")) {
                    assert.equal(request.callbackUrl, callback);
                    return { success: true, browserUrl };
                }
                assert.equal(request.route, "/api/passkeys/exchange/complete");
                assert.equal(request.exchangeCode, code);
                assert.equal(request.codeVerifier.length, 64);
                assert.equal(digest(request.codeVerifier), app.calls[0].codeChallenge);
                return action === "login" ? login : { success: true, action, data: key };
            },
        });
        if (action === "login") assert.equal((await app.loginWithPasskey(server)).email, login.email);
        else assert.equal((await app.runPasskeyExchange(server, action, "synthetic")).data.name, key.name);
        assert.equal(app.calls.length, 2);
    }
});

test("cancelled or mismatched phone returns never reach exchange completion", async () => {
    const callback = "schoolmanager://passkeys/login";
    const reply = callback + "?exchangeCode=" + code;
    const valid = site + "/passkeys/login#exchangeCode=" + code;
    for (const url of [reply.replace("login", "add"), reply + "&other", reply + "#extra", callback, site]) {
        const app = client({ platform: "android", respond: () => ({ success: true, browserUrl: valid }),
            open: async () => ({ type: "success", url }) });
        await assert.rejects(app.loginWithPasskey(server), /Unexpected passkey return/);
        assert.equal(app.calls.length, 1);
    }
    const cancelled = client({ platform: "android", open: async () => ({ type: "cancel" }),
        respond: () => ({ success: true, browserUrl: valid }) });
    assert.equal(await cancelled.loginWithPasskey(server), null);
    await assert.rejects(cancelled.runPasskeyExchange(server, "add"), /Cannot start/);
    await assert.rejects(client().loginWithPasskey(server), /Cannot start/);
    for (const browserUrl of [valid.replace("https:", "http:"), valid.replace("login", "add")]) {
        const app = client({ platform: "ios", respond: () => ({ success: true, browserUrl }) });
        await assert.rejects(app.loginWithPasskey(server), /Unexpected passkey page/);
    }
});

test("a system browser never adds its own session to a phone enrollment or login", async () => {
    for (const action of ["add", "login"]) {
        const callbackUrl = "schoolmanager://passkeys/" + action;
        const app = client({ respond: request => {
            assert.equal(request.headers.Authorization, undefined);
            if (request.mode === "options") {
                assert.equal(request.exchangeCode, code);
                return { success: true, challengeId: "offer", data: { local: true } };
            }
            assert.equal(request.challengeId, "offer");
            assert.equal(request.credential.demo, action === "add" ? "enrolled" : "used");
            return { success: true, callbackUrl, exchangeCode: code };
        } });
        assert.equal(await app.browserPasskey(server, action, "different", handoff), null);
        assert.deepEqual(app.redirects, [callbackUrl + "?exchangeCode=" + code]);
    }
    const app = client({ respond: () => ({ success: true, callbackUrl: site, exchangeCode: code }) });
    for (const request of [{ api: site, code }, { api: server }, { api: server, code: "short" }]) {
        await assert.rejects(app.browserPasskey(server, "login", undefined, request), /Invalid app request/);
    }
    assert.equal(app.calls.length, 0);
    await assert.rejects(app.browserPasskey(server, "login", undefined, handoff), /Invalid app response/);
    assert.deepEqual(app.redirects, []);
});

test("web login, enrollment and rename preserve the session and reject incomplete replies", async () => {
    const app = client({ respond: request => {
        if (request.route.endsWith("/update")) return login;
        assert.equal(request.headers.Authorization, "Bearer synthetic");
        if (request.route.endsWith("/rename")) return { success: true, name: request.name.trim() };
        return { success: true, data: key };
    } });
    assert.equal((await app.browserPasskey(server, "login")).token, login.token);
    await assert.rejects(app.browserPasskey(server, "add"), /Missing legacy/);
    assert.equal((await app.browserPasskey(server, "add", login.token)).data.name, key.name);
    assert.equal(await app.renameKey(server, login.token, key.id, " Device "), "Device");
    for (const result of [{ ...login, action: "add" }, { ...login, token: "" }, { ...login, email: null }, null]) {
        assert.throws(() => app.passkeyResult("login", result), /Missing passkey result/);
    }
    assert.throws(() => app.passkeyResult("add", { success: true }), /Missing passkey result/);
    const offline = client({ platform: "ios", respond: () => ({ success: false }) });
    await assert.rejects(offline.renameKey(server, login.token, key.id, "Other"), /rename/);
    await assert.rejects(offline.browserPasskey(server, "login"), /request failed/);
    await assert.rejects(offline.loginWithPasskey(server), /Could not exchange/);
});
