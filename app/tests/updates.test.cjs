const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const policy = load("data/updatePolicy.ts");
const storageKey = "schoolmanager.updates.v1";
const { releaseSummary } = require("../scripts/ci/web-shell");
const distribution = load("data/distribution.ts", new Map(), {
    zod: require("zod"), "./publishedReleases.json": require("../data/publishedReleases.json"),
});

function example(changes = {}) {
    return { kind: "android", notes: releaseSummary(), id: "sample-1", version: "1.1.0", size: 4000,
        apply: async () => "pending", ...changes };
}

function coordinator(discover, settings = {}, network = "wifi") {
    const disk = new Map([[storageKey, JSON.stringify(settings)]]);
    let notify;
    const client = load("data/updates.ts", disk, {
        "./updatePolicy": policy,
        "./updateClient": {
            discover, supportsAutomaticDownload: true, listenForUpdates: fn => { notify = fn; return () => { notify = null; }; },
        },
        "@react-native-community/netinfo": {
            fetch: async () => ({ type: network, isConnected: true, details: { isConnectionExpensive: network === "cellular" } }),
        },
    }, { AbortController });
    return { client, disk, change: id => notify?.(id) };
}

test("automatic checks honor opt-out, foreground throttle, manual refresh and clock rollback", async () => {
    const { automatic, wifi, download } = policy.preferences("bad data");
    assert.deepEqual({ automatic, wifi, download }, { automatic: true, wifi: true, download: false });
    assert.equal(policy.autoCheckAllowed(policy.defaults, 200, 190), true);
    assert.equal(policy.autoCheckAllowed(policy.defaults, 200, 220), false);
    assert.equal(policy.autoCheckAllowed(policy.defaults, 200, 3_600_200), true);
    let count = 0;
    const { client } = coordinator(async () => { count++; return { checked: Date.now() }; },
        { options: { automatic: false } });
    await client.check();
    assert.equal(count, 0);
    await client.check(true);
    assert.equal(count, 1);
    client.configure({ automatic: true });
    await new Promise(resolve => setImmediate(resolve));
    await client.check();
    assert.equal(count, 2);
    assert.ok(client.snapshot().checked);
});

test("one simultaneous check and no silent download on metered networks", async () => {
    let calls = 0;
    let downloads = 0;
    const target = example({ download: async () => { downloads++; } });
    const check = async () => { calls++; return { delivery: target, checked: 1 }; };
    for (const [network, expected] of [["cellular", 0], ["wifi", 1]]) {
        const { client, disk } = coordinator(check, { options: { download: true } }, network);
        await Promise.all([client.check(), client.check(true), client.check()]);
        assert.equal(downloads, expected);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(JSON.parse(disk.get(storageKey)).checked, 1);
        assert.equal(disk.get(storageKey).includes("sample"), false);
        assert.equal(client.snapshot().pending.ready === true, !!expected);
        assert.equal(client.snapshot().installation, undefined);
        client.later();
        assert.equal(client.snapshot().later, "sample-1");
    }
    assert.equal(calls, 2);
    assert.equal(policy.autoDownloadAllowed({ ...policy.defaults, download: true }, target, "wifi", true), false);
    assert.equal(policy.autoDownloadAllowed({ ...policy.defaults, download: true, wifi: false }, target, "cellular", true), true);
    assert.equal(policy.autoDownloadAllowed({ ...policy.defaults, download: true }, target, "unknown"), false);
});

test("stale metadata blocks new transfers and installation until discovery succeeds again", async () => {
    let online = true;
    let installs = 0;
    const target = example({ apply: async () => { installs++; return "requested"; } });
    const { client } = coordinator(async () => online ? { delivery: target, checked: 2 } : { stale: true, checked: 2 });
    await client.check();
    online = false;
    await client.check(true);
    await client.apply();
    assert.equal(client.snapshot().stale, true);
    assert.equal(installs, 0);
    assert.equal(client.snapshot().pending.id, target.id);
    online = true;
    await client.check(true);
    await client.apply();
    assert.equal(installs, 1);
    assert.equal(client.snapshot().installation, "requested");
});

test("pause ignores late events, resume requires a verified file and cancellation can discard it", async () => {
    let resume;
    let discarded = false;
    const target = example({
        download: async (progress, signal) => {
            progress(policy.progressSample(100, 4000, 0, 500));
            if (!resume) {
                await new Promise(resolve => { resume = resolve; signal.addEventListener("abort", resolve); });
                progress({ saved: 2000, total: 4000, speed: 0 });
            }
        },
        discard: async () => { discarded = true; },
    });
    const { client } = coordinator(async () => ({ delivery: target }));
    await client.check();
    assert.equal(policy.progressSample(1200, 1000, 0, 10), undefined);
    await client.apply();
    assert.equal(client.snapshot().installation, undefined);
    const running = client.download();
    client.pause();
    await running;
    assert.equal(client.snapshot().progress.saved, 100);
    assert.equal(client.snapshot().progress.speed, 200);
    assert.equal(client.snapshot().paused, true);
    await client.download();
    assert.equal(client.snapshot().pending.ready, true);
    await client.apply();
    assert.equal(client.snapshot().installation, "pending");
    await client.discard();
    assert.ok(discarded);
    assert.equal(client.snapshot().pending.ready, false);
});

test("download failures never imply an installed update or expose native error strings", async () => {
    for (const [code, issue] of [["E_SIGNATURE", "signature"], ["E_INTEGRITY", "signature"],
        ["E_STORAGE", "space"], ["E_OFFLINE", "download"], ["E_CHANGED", "changed"]]) {
        const delivery = example({ download: async () => { throw { code, message: "__sensitive_native_error_17__" }; } });
        const { client } = coordinator(async () => ({ delivery }));
        await client.check();
        await client.download();
        assert.equal(client.snapshot().issue, issue);
        assert.equal(client.snapshot().installation, undefined);
        assert.ok(!JSON.stringify(client.snapshot()).includes("__sensitive_native_error_17__"));
    }
});

test("a waiting web update exposes bilingual notes and reloads the approving tab only on controllerchange", async () => {
    const id = "b".repeat(24);
    let reloads = 0;
    let activate;
    const notes = releaseSummary();
    const waiting = {
        postMessage(message, ports) {
            if (message.type === "GET_RELEASE") ports[0].postMessage({ id, notes });
            else if (message.type === "ACTIVATE_UPDATE") activate = message.id;
        },
    };
    const registration = { waiting, addEventListener() {} };
    const serviceWorker = Object.assign(new EventTarget(), { controller: {}, register: async () => registration });
    const browser = load("data/updateClient.ts", new Map(), { "./distribution": distribution }, {
        __DEV__: false, navigator: { serviceWorker }, MessageChannel, window: { location: { reload() { reloads++; } } },
    });
    const { delivery } = await browser.discover(false);
    assert.equal(delivery.kind, "web");
    assert.equal(delivery.notes.it.details.length, notes.it.details.length);
    const attempt = delivery.apply();
    assert.equal(activate, id);
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    assert.equal(reloads, 0);
    serviceWorker.controller = waiting;
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    await attempt;
    assert.equal(reloads, 1);
    registration.waiting = {};
    await assert.rejects(delivery.apply(), /changed/);
});

test("an upgrade in a second tab clears the matching offer without checking the network", async () => {
    const delivery = example({ kind: "web", id: "c".repeat(24) });
    let requests = 0;
    const { client, change } = coordinator(async () => {
        requests++;
        return { delivery, checked: Date.now() };
    });
    const stop = client.watch();
    change(delivery.id);
    assert.equal(requests, 0);
    await client.check(true);
    client.configure({ automatic: false });
    change("b".repeat(24));
    assert.equal(client.snapshot().pending.id, delivery.id);
    change(delivery.id);
    assert.equal(client.snapshot().pending, undefined);
    assert.equal(client.snapshot().later, undefined);
    assert.equal(requests, 1);
    stop();
});

test("a worker activated during release discovery cannot leave a stale update behind", async () => {
    const id = "d".repeat(24);
    const notes = releaseSummary();
    const seen = [];
    let started;
    const activated = new Promise(resolve => { started = resolve; });
    const waiting = {
        postMessage(message, ports) {
            assert.equal(message.type, "GET_RELEASE");
            registration.waiting = null;
            serviceWorker.controller = waiting;
            ports[0].postMessage({ id, notes });
        },
    };
    const registration = { waiting, addEventListener() {} };
    const serviceWorker = Object.assign(new EventTarget(), { controller: {}, register: async () => registration });
    const browser = load("data/updateClient.ts", new Map(), { "./distribution": distribution }, {
        __DEV__: false, navigator: { serviceWorker }, MessageChannel, window: {},
    });
    const stop = browser.listenForUpdates(value => { seen.push(value); started(); });
    assert.equal((await browser.discover(false)).delivery, undefined);
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    await activated;
    stop();
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(seen, [id]);
});

test("the installed web app checks only its own active worker, even across a tab update", async () => {
    const serviceWorker = Object.assign(new EventTarget(), { controller: null });
    const window = new EventTarget();
    const browser = load("data/updateClient.ts", new Map(), { "./distribution": distribution }, {
        __DEV__: false, navigator: { serviceWorker }, MessageChannel, window,
    });
    const states = [];
    let complete;
    const next = () => new Promise(resolve => { complete = resolve; });
    const stop = browser.watchOfflineAccess(state => {
        states.push(state);
        complete?.(state);
    });
    assert.deepEqual(states, ["preparing"]);

    let old;
    serviceWorker.controller = {
        postMessage(message, ports) {
            assert.equal(message.type, "CHECK_OFFLINE");
            old = ports[0];
        },
    };
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    let present = true;
    serviceWorker.controller = { postMessage: (_, ports) => ports[0].postMessage(present) };
    const installed = next();
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    old.postMessage(false);
    assert.equal(await installed, "ready");

    present = false;
    const evicted = next();
    window.dispatchEvent(new Event("pageshow"));
    assert.equal(await evicted, "unavailable");
    assert.deepEqual(states, ["preparing", "ready", "unavailable"]);
    stop();
    serviceWorker.controller = null;
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    window.dispatchEvent(new Event("pageshow"));
    assert.equal(states.length, 3);
});

test("incomplete or blocked offline setup cannot claim readiness or prevent a later check", async () => {
    const window = new EventTarget();
    const serviceWorker = Object.assign(new EventTarget(), { controller: null });
    const timers = new Map();
    const create = navigator => load("data/updateClient.ts", new Map(), { "./distribution": distribution }, {
        window, navigator, __DEV__: false, MessageChannel,
        setTimeout: (callback, delay) => { timers.set(delay, callback); return delay; },
        clearTimeout: id => timers.delete(id),
    });
    const seen = [];
    create({}).watchOfflineAccess(state => seen.push(state));
    const stop = create({ serviceWorker }).watchOfflineAccess(state => seen.push(state));
    timers.get(60_000)();
    assert.deepEqual(seen, ["unavailable", "preparing", "unavailable"]);
    serviceWorker.controller = { postMessage() { throw new Error("Old worker closed"); } };
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(seen.at(-1), "unavailable");
    assert.equal(timers.size, 0);
    serviceWorker.controller = { postMessage() {} };
    serviceWorker.dispatchEvent(new Event("controllerchange"));
    timers.get(5000)();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(seen.at(-1), "unavailable");
    assert.equal(seen.length, 5);
    stop();
    assert.equal(timers.size, 0);
});
