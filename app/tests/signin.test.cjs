const assert = require("node:assert/strict");
const test = require("node:test");
const { createHash, randomBytes } = require("node:crypto");
const load = require("./load.cjs");

const server = "https://school.test";
const browserUrl = "https://id.xcenter.it/authorize";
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
        const body = init.body && JSON.parse(init.body);
        calls.push({ url, headers: init.headers, body });
        if (url.endsWith("/start")) return Response.json({ success: true, browserUrl, id: "state-".repeat(5) });
        if (body?.checkOnly) return Response.json({ success: true, ready: result?.ready === true });
        if (url.endsWith("/profile")) return result?.probe || Response.json({ success: true });
        return Response.json({ success: true, token: os === "web" ? marker : "device", userid: "one", persistent: true });
    };
    const actions = load("utils/xcenterLogin.ts", new Map(), {
        "@/constants/i18n": { t: key => key },
        "@/data/db": { dbpaths: { use: server } },
        "@/utils/apiFetch": { apiFetch },
        "@/utils/deviceInfo": { getSessionMetadataHeaders: () => ({}) },
        "react-native": { Platform: { OS: os }, Linking: { getInitialURL: () => initial } },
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
    return { ...actions, calls, redirects, marker };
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
    assert.deepEqual(saved, [["device", "one", true]]);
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
    assert.deepEqual(saved, [["device", "one", true]]);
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
    assert.deepEqual(saved, [[app.marker, "one", true]]);
    const blocked = client("web", { probe: new Response(null, { status: 401 }) }, store);
    await blocked.startXCenterLogin(server, save);
    await assert.rejects(blocked.resumeLogin(save), /sessionFailed/);
    await app.startXCenterLogin(server, save);
    const [key, value] = [...store][0];
    store.set(key, value.replace(server, "https://unrelated.test"));
    await assert.rejects(app.resumeLogin(save), /finishLogin/);
    assert.equal(saved.length, 1);
});

test("browser requests bind the HttpOnly cookie to the tab, reject redirects and expire only the correct session", async () => {
    const requests = [];
    const api = load("utils/apiFetch.ts", new Map(), {
        "react-native": { Platform: { OS: "web" } },
        "@/data/db": { dbpaths: { use: server } },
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
