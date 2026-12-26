const assert = require("node:assert/strict");
const test = require("node:test");
const { createHash, randomBytes } = require("node:crypto");
const load = require("./load.cjs");

const server = "https://school.test";
const browserUrl = "https://id.xcenter.it/auth?" + new URLSearchParams({
    client_id: "xid-school-test", redirect_uri: server + "/api/account/callback",
    state: "state-".repeat(5), code_challenge_method: "S256",
});
const callback = server + "/welcome/account/login";
const digest = value => createHash("sha256").update(value).digest("hex");

function client(os, result, values = new Map(), initial = null) {
    const calls = [];
    const storage = {
        setItem: (key, value) => values.set(key, value),
        getItem: key => values.get(key) ?? null,
        removeItem: key => values.delete(key),
    };
    const redirects = [];
    const marker = "web." + "a".repeat(64);
    const apiFetch = async (url, init) => {
        if (result?.offline) throw new TypeError("fetch failed at private location");
        const body = init.body && JSON.parse(init.body);
        calls.push({ url, headers: init.headers, body });
        if (result?.reply && url.endsWith(result.path)) return result.reply();
        if (result?.blocked && url.endsWith(result.blocked)) {
            return Response.json({ code: result.code, error: "technical details" }, { status: 409 });
        }
        if (url.endsWith("/start")) return Response.json({ success: true, browserUrl: result?.browserUrl ?? browserUrl, id: "state-".repeat(5) });
        if (body?.checkOnly) return Response.json({ success: true, ready: result?.ready === true });
        if (url.endsWith("/profile")) return result?.probe || Response.json({ success: true });
        return Response.json({ success: true, token: os === "web" ? marker : "device", userid: "one", persistent: true });
    };
    const changes = load("utils/sessionChange.ts");
    const actions = load("utils/xcenterLogin.ts", new Map(), {
        "@/utils/sessionChange": changes,
        "@/utils/desktop": { isDesktop: os === "desktop", openDesktopLogin: async value => {
            redirects.push(value);
            result?.onOpen?.();
        } },
        "@/constants/i18n": { t: key => key },
        "@/data/db": { dbpaths: result?.dbpaths ?? { use: server, clientId: "xid-school-test" }, verifyDeployment: async () => true },
        "@/utils/apiFetch": { apiFetch },
        "@/utils/deviceInfo": { getSessionMetadataHeaders: () => ({}) },
        "react-native": { Platform: { OS: os === "desktop" ? "web" : os }, Linking: { getInitialURL: () => initial } },
        "expo-crypto": {
            getRandomBytesAsync: randomBytes, CryptoDigestAlgorithm: { SHA256: "SHA256" },
            digestStringAsync: (_, value) => digest(value),
        },
        "expo-web-browser": { openAuthSessionAsync: async (target, redirect) => {
            assert.equal(target, browserUrl);
            assert.equal(redirect, callback);
            return result;
        } },
        "expo-secure-store": { setItemAsync: storage.setItem, getItemAsync: storage.getItem, deleteItemAsync: async key => storage.removeItem(key) },
    }, { window: { sessionStorage: storage, location: { origin: "https://app.test", assign: value => redirects.push(value) } } });
    return { ...actions, ...changes, calls, redirects, marker };
}

test("Android handoff cancels without a session and redeems the original verifier only after return", async () => {
    const saved = [];
    for (const result of [{ type: "cancel" }, { type: "success", url: "untrusted:" }, { type: "success", url: callback }]) {
        const secure = new Map();
        const app = client("android", result, secure);
        await app.startXCenterLogin(server, (...args) => saved.push(args), { token: "proof", purpose: "migrate" });
        assert.equal(secure.size, 0);
        const [start, pickup] = app.calls;
        assert.equal(start.body.returnUrl, callback);
        assert.equal(start.headers.Authorization, "Bearer proof");
        assert.equal(start.body.migrate, true);
        if (pickup) assert.equal(digest(pickup.body.verifier), start.body.challenge);
    }
    assert.deepEqual(saved, [["device", "one", true, server]]);
});

test("an approved browser return without an App Link needs explicit confirmation", async () => {
    const saved = [];
    const storage = new Map();
    const app = client("android", { type: "dismiss", ready: true }, storage);
    const pending = await app.startXCenterLogin(server, (...args) => saved.push(args));
    assert.equal(storage.size, 0);
    assert.deepEqual(saved, []);
    assert.equal(app.calls[1].body.checkOnly, true);
    await pending.finish();
    assert.equal(app.calls[2].body.verifier, app.calls[1].body.verifier);
    assert.deepEqual(saved, [["device", "one", true, server]]);
});

test("cold Android start checks the exact return link and consumes the locally stored proof once", async () => {
    const pending = { id: "x".repeat(32), verifier: "a".repeat(64), server, expiresAt: Date.now() + 300_000 };
    const store = new Map([["schoolmanager.xcenter.pending", JSON.stringify(pending)]]);
    assert.equal(await client("android", {}, store, null).resumeLogin(assert.fail), false);
    const app = client("android", {}, store, callback);
    assert.equal(await app.resumeLogin(() => {}), true);
    assert.equal(await app.resumeLogin(assert.fail), false);
    assert.equal(app.calls.length, 1);
});

test("web sign-in checks the cookie before saving, consumes state once and refuses foreign deployments", async () => {
    const saved = [];
    const save = (...args) => saved.push(args);
    const store = new Map();
    const app = client("web", {}, store);
    await app.startXCenterLogin(server, save);
    assert.deepEqual(app.redirects, [browserUrl]);
    assert.equal(await app.resumeLogin(save), true);
    assert.equal(await app.resumeLogin(save), false);
    assert.deepEqual(saved, [[app.marker, "one", true, server]]);
    const blocked = client("web", { probe: new Response(null, { status: 401 }) }, store);
    await blocked.startXCenterLogin(server, save);
    await assert.rejects(blocked.resumeLogin(save), /sessionFailed/);
    await app.startXCenterLogin(server, save);
    const [key, value] = [...store][0];
    store.set(key, value.replace(server, "https://unrelated.test"));
    await assert.rejects(app.resumeLogin(save), /finishLogin/);
    assert.equal(saved.length, 1);
});

test("returning from migration signals progress once and never persists the legacy bearer", async () => {
    const storage = new Map();
    const release = Promise.withResolvers();
    const app = client("web", { path: "/pickup", reply: () => release.promise }, storage);
    await app.startXCenterLogin(server, assert.fail, { purpose: "migrate", token: "old-private-marker" });
    assert.ok(![...storage.values()].join("").includes("old-private-marker"));
    const updates = [];
    const result = app.resumeLogin(() => updates.push("saved"), linking => updates.push(linking));
    assert.deepEqual(updates, [true]);
    assert.equal(await app.resumeLogin(assert.fail, assert.fail), false);
    release.resolve(Response.json({ success: true, token: app.marker, userid: "one", persistent: true }));
    assert.equal(await result, true);
    assert.deepEqual(updates, [true, "saved"]);
    assert.equal(app.calls.filter(call => call.url.endsWith("/pickup")).length, 1);
});

test("abandoned, throttled and interrupted browser returns stop without replaying the verifier", async () => {
    for (const [status, code] of [[202, "interrupted"], [429, "rateLimit"], [503, "signInUnavailable"],
        [400, "interrupted"], [0, "interrupted"]]) {
        const app = client("web", { path: "/pickup", reply: () => {
            if (!status) throw new TypeError("private transport details");
            return new Response("html response with private details", { status });
        } });
        await app.startXCenterLogin(server, assert.fail);
        const updates = [];
        await assert.rejects(app.resumeLogin(assert.fail, value => updates.push(value)), { message: "accountSync." + code });
        assert.deepEqual(updates, [false]);
        assert.equal(await app.resumeLogin(assert.fail), false);
        assert.equal(app.calls.length, 2);
    }

    const limited = client("web", { path: "/start", reply: () => new Response("", { status: 429 }) });
    await assert.rejects(limited.startXCenterLogin(server, assert.fail), /rateLimit/);
    assert.equal(limited.redirects.length, 0);
});

test("browser storage errors and invalid proofs stay local and contain no parser details", async () => {
    const storage = new Map();
    const app = client("web", {}, storage);
    await app.startXCenterLogin(server, assert.fail);
    const [key, proof] = [...storage][0];
    for (const [raw, code] of [["invalid private state", "interrupted"], ["null", "finishLogin"],
        [JSON.stringify({ ...JSON.parse(proof), expiresAt: 1 }), "interrupted"]]) {
        storage.set(key, raw);
        await assert.rejects(app.resumeLogin(assert.fail), { message: "accountSync." + code });
        assert.equal(storage.size, 0);
    }
    assert.equal(app.calls.length, 1);
    const denied = () => { throw new Error("storage details"); };
    const blocked = client("web", {}, { get: denied, set: denied });
    await assert.rejects(blocked.startXCenterLogin(server, assert.fail), /sessionFailed/);
    await assert.rejects(blocked.resumeLogin(assert.fail), /sessionFailed/);
    assert.deepEqual(blocked.redirects, []);
});

test("browser requests bind the HttpOnly cookie to the tab, reject redirects and expire only the correct session", async () => {
    const requests = [];
    const api = load("utils/apiFetch.ts", new Map(), {
        "react-native": { Platform: { OS: "web" } },
        "@/data/db": { dbpaths: { use: server, clientId: "xid-school-test" }, verifyDeployment: async () => true },
    }, { AbortController, fetch: async (url, init) => {
        requests.push(init);
        return Response.json({ code: "SESSION_EXPIRED" }, { status: 401 });
    } });
    const expired = [];
    const stop = api.onSessionExpired(token => expired.push(token));
    const marker = "web." + "b".repeat(64);
    const options = { headers: { Authorization: "Bearer " + marker } };
    for (const target of [server + "/profile", "https://other.test/api/account", "https://x@school.test/api/a"]) {
        await assert.rejects(api.apiFetch(target, options));
    }
    await api.apiFetch(server + "/api/account/get", options);
    stop();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].headers.has("Authorization"), false);
    assert.equal(requests[0].headers.get("X-School-Session"), marker.slice(4));
    assert.equal(requests[0].credentials, "include");
    assert.equal(requests[0].redirect, "error");
    assert.deepEqual(expired, [marker]);
});

test("do not open the browser for a different client, return destination or sign-in transaction", async () => {
    for (const url of [browserUrl.replace("xid-school-test", "xid-other-test"),
        browserUrl.replace("school.test", "untrusted.test"), browserUrl.replace("state-", "other-"),
        browserUrl + "&client_id=other", browserUrl.replace("/auth?", "/settings?")]) {
        const app = client("web", { browserUrl: url });
        await assert.rejects(app.startXCenterLogin(server, assert.fail), /finishLogin/);
        assert.equal(app.redirects.length, 0);
    }
});

test("desktop hands off to the system browser and keeps its verifier out of browser storage", async () => {
    const store = new Map();
    const saved = [];
    const app = client("desktop", {}, store);
    await app.startXCenterLogin(server, (...args) => saved.push(args));
    assert.deepEqual(app.redirects, [browserUrl]);
    assert.equal(app.calls[0].body.returnUrl, undefined);
    assert.deepEqual(saved, [["device", "one", true, server]]);
    assert.equal(store.size, 0);
    const controller = new AbortController();
    const cancelled = client("desktop", { onOpen: () => controller.abort() }, store);
    await cancelled.startXCenterLogin(server, assert.fail, undefined, controller.signal);
    assert.equal(cancelled.calls.length, 1);
    assert.equal(await cancelled.resumeLogin(assert.fail), false);
});

test("a stale expiry or renewal waits until pickup has saved the replacement session", async () => {
    for (const fail of [false, true]) {
        const app = client("web", {});
        await app.startXCenterLogin(server, assert.fail, { purpose: "migrate", token: "old" });
        let active = "old";
        const saving = Promise.withResolvers();
        const release = Promise.withResolvers();
        const login = app.resumeLogin(async marker => {
            saving.resolve();
            await release.promise;
            if (fail) throw new Error("storage denied");
            active = marker;
        });
        await saving.promise;
        const observed = [];
        const expired = app.serializeSessionChange(async () => {
            observed.push(active);
            if (active === "old") active = "";
        });
        const renewal = app.serializeSessionChange(async () => observed.push(active));
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(observed, []);
        release.resolve();
        if (fail) await assert.rejects(login, /storage denied/);
        else assert.equal(await login, true);
        await Promise.all([expired, renewal]);
        assert.deepEqual(observed, fail ? ["old", ""] : [app.marker, app.marker]);
    }
});

test("School Manager only accepts its registered Expo callback on the production API", async () => {
    const { api, clientId, callback } = require("../constants/xcenter.json");
    const dbpaths = { use: api, clientId };
    const exact = new URL(browserUrl);
    exact.searchParams.set("client_id", clientId);
    exact.searchParams.set("redirect_uri", callback);
    const app = client("web", { dbpaths, browserUrl: exact.href });
    await app.startXCenterLogin(api, assert.fail);
    assert.deepEqual(app.redirects, [exact.href]);

    for (const bad of [api + "/api/account/callback", callback + "/", callback + "?continue=/",
        callback.replace(".expo.app", ".expo.app.example.org")]) {
        exact.searchParams.set("redirect_uri", bad);
        const rejected = client("web", { dbpaths, browserUrl: exact.href });
        await assert.rejects(rejected.startXCenterLogin(api, assert.fail), /finishLogin/);
        assert.equal(rejected.redirects.length, 0);
    }
});

test("migration and cancellation explain the next action without displaying server details", async () => {
    for (const [blocked, code, label] of [
        ["/start", "LEGACY_SHARED", "moveTogether"], ["/pickup", "LEGACY_SHARED", "moveTogether"],
        ["/start", "LEGACY_REVIEW", "checkRoster"], ["/pickup", "LEGACY_REVIEW", "checkRoster"],
        ["/pickup", "LEGACY_BUSY", "finishSaving"], ["/pickup", "LEGACY_REQUIRED", "chooseMigration"],
        ["/pickup", "MIGRATION_PENDING", "resumeMigration"], ["/pickup", "STORAGE_BUSY", "storageBusy"],
        ["/pickup", "CANCELLED", "cancelled"], ["/pickup", "UNEXPECTED", "finishLogin"],
        ["/pickup", "SIGNIN_UNAVAILABLE", "signInUnavailable"], ["/pickup", "SIGNIN_FAILED", "signInFailed"],
        ["/pickup", "PROFILE_REQUIRED", "profileRequired"],
    ]) {
        const app = client("desktop", { blocked, code });
        await assert.rejects(app.startXCenterLogin(server, assert.fail), { message: "accountSync." + label });
        assert.equal(app.redirects.length, blocked === "/start" ? 0 : 1);
    }
});

test("an Android browser dismissal still reports a rejected sign-in without saving a grant", async () => {
    const store = new Map();
    const app = client("android", { type: "dismiss", blocked: "/pickup", code: "SIGNIN_UNAVAILABLE" }, store);
    await assert.rejects(app.startXCenterLogin(server, assert.fail), { message: "accountSync.signInUnavailable" });
    assert.equal(store.size, 0);
});

test("only the exact paired preview asks for a temporary proof and only School Manager receives it", async () => {
    const { api } = require("../constants/xcenter.json");
    const location = { origin: "http://127.0.0.1:4173" };
    const sent = [];
    const proof = "a".repeat(64);
    const loadPreview = () => load("utils/previewAccess.ts", new Map(), {}, {
        window: { location }, fetch: async (target, options) => {
            sent.push([target, options]);
            return new Response(proof);
        },
    });
    const module = loadPreview();
    assert.deepEqual(Object.keys(await module.previewHeaders("https://school.test")), []);
    assert.equal(sent.length, 0);
    assert.equal((await module.previewHeaders(api))["X-School-Preview"], proof);
    const [[path, init]] = sent;
    assert.equal(path, "/.well-known/school-preview");
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    assert.equal(init.mode, "same-origin");
    for (const other of ["http://localhost:4173", "http://127.0.0.1:4174", "https://schoolmanager.expo.app"]) {
        location.origin = other;
        assert.deepEqual(Object.keys(await module.previewHeaders(api)), []);
    }
    assert.equal(sent.length, 1);
});

test("a failed connection stays retryable without showing request details or sending proof to a different server", async () => {
    const app = client("web", { offline: true });
    const failure = { message: "accountSync.startFailed" };
    const proof = { token: "proof", purpose: "migrate" };
    await assert.rejects(app.startXCenterLogin("https://elsewhere.test", assert.fail, proof), failure);
    await assert.rejects(app.startXCenterLogin(server, assert.fail), failure);
    assert.deepEqual(app.redirects, []);
    assert.deepEqual(app.calls, []);
});

test("cold sign-in and migration get one longer request, without extending unrelated requests", async () => {
    const attempts = [];
    const timers = [];
    const { apiFetch } = load("utils/apiFetch.ts", new Map(), {
        "react-native": { Platform: { OS: "web" } },
        "@/data/db": { dbpaths: { use: server }, verifyDeployment: async () => true },
    }, {
        AbortController,
        setTimeout: (_, ms) => { timers.push(ms); return ms; },
        clearTimeout: () => {},
        fetch: async (target, options) => {
            attempts.push(target);
            assert.ok(options.signal);
            throw new Error("offline");
        },
    });
    const paths = ["auth/send", "auth/verify", "passkeys/get", "passkeys/exchange/start",
        "account/xcenter/start", "account/xcenter/pickup", "account/get", "account/xcenter/pickup-other"];
    const urls = paths.map(path => server + "/api/" + path);
    for (const url of urls) await assert.rejects(apiFetch(url, { method: "POST" }), /offline/);
    assert.deepEqual(attempts, urls);
    assert.deepEqual(timers, [120000, 120000, 120000, 120000, 120000, 120000, 25000, 25000]);
});
