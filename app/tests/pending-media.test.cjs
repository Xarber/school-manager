// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID, createHash } = require("node:crypto");
const { school, managed, origin, json } = require("./schoolFixture.cjs");
const mount = require("./render.cjs");
const load = require("./load.cjs");

const path = "/api/chat/publish";
const body = { kind: "classFeed", target: "class-a", text: "Two drawings", type: "message", replyTo: "a".repeat(64) };
const images = () => ["A", "B"].map((letter, index) => ({
    name: letter + ".jpg", alt: "Diagram " + letter, size: 1, mimetype: "image/jpeg",
    file: new Blob([letter], { type: "image/jpeg" }), uri: "blob:temporary-" + index, dispose: assert.fail,
}));

// Emulate request success followed by transaction completion (or quota
// failure). The browser suite separately exercises a real IndexedDB store.
function browser() {
    const disk = new Map();
    const flags = {};
    const store = {
        add(value, key) {
            if (disk.has(key)) throw new Error("Duplicate attachment");
            if (!flags.full) disk.set(key, value);
            return { result: key };
        },
        get: key => ({ result: disk.get(key) }),
        delete(key) {
            if (flags.locked) throw new Error("Store unavailable");
            disk.delete(key);
            return {};
        },
    };
    const db = {
        createObjectStore: name => assert.equal(name, "attachments"),
        close() {},
        transaction() {
            const transaction = { objectStore: () => store, error: new Error("Out of space") };
            queueMicrotask(() => flags.full ? transaction.onabort() : transaction.oncomplete?.());
            return transaction;
        },
    };
    const indexedDB = { open() {
        const request = { result: db, error: new Error("Storage blocked") };
        queueMicrotask(() => {
            if (flags.closed) return request.onerror();
            request.onupgradeneeded();
            request.onsuccess();
        });
        return request;
    } };
    const media = load("utils/pendingMedia.web.ts", new Map(), {}, { indexedDB, Blob });
    return { flags, disk, media, app: school(managed, "web", { "@/utils/pendingMedia": media }) };
}

test("a class album survives a lost receipt and a restart without saving temporary URLs or changing the reply", async () => {
    const { app, disk } = browser();
    await app.ready;
    const owner = app.outbox.queueKey(managed);
    const id = randomUUID();
    const files = images();
    await app.outbox.queueSubmission(managed, path, body, id, files);
    await app.outbox.queueSubmission(managed, path, body, id, files);
    await assert.rejects(app.outbox.queueSubmission(managed, path, body, id, files.reverse()));
    files.length = 0;
    assert.equal(disk.size, 1);
    assert.ok(!app.storage.get(owner).includes("blob:"));
    assert.ok(!app.storage.get(owner).includes(managed.token));

    const afterRestart = app.read("data/outbox.ts");
    assert.equal((await afterRestart.pendingChanges(managed)).length, 1);
    const receipts = new Set();
    app.respond = async request => {
        assert.equal(request.path, path);
        assert.equal(request.headers["Content-Type"], undefined);
        assert.equal(request.headers.Authorization, "Bearer " + managed.token);
        const post = JSON.parse(request.body.get("post"));
        assert.deepEqual(post, { ...body, id, descriptions: ["Diagram A", "Diagram B"] });
        const album = request.body.getAll("file");
        assert.deepEqual(album.map(file => file.name), ["A.jpg", "B.jpg"]);
        assert.deepEqual(await Promise.all(album.map(file => file.text())), ["A", "B"]);
        receipts.add(post.id);
        return app.requests.length === 1 ? json({}, 503) : json({ message: { id: "received" } });
    };
    await app.sync.syncNow(false);
    assert.equal(disk.size, 1);
    await afterRestart.flush(managed, { current: async () => managed, send: app.sync.sendChange });
    assert.equal(app.requests.length, 2);
    assert.equal(receipts.size, 1);
    assert.equal(disk.size, 0);
    assert.equal(app.storage.has(owner + ":files"), false);
    assert.equal((await afterRestart.pendingChanges(managed)).length, 0);
});

test("incomplete or missing copies never turn a media post into a text-only post", async () => {
    const { app, disk, flags } = browser();
    await app.ready;
    const id = randomUUID();
    const save = files => app.outbox.queueSubmission(managed, path, body, id, files);
    const invalid = [null, { size: 0 }, { name: "../file.csv" }, { mimetype: "image/jpeg\ninvalid" },
        { size: 26 * 1024 * 1024 }, { name: "no-extension" }, { alt: "a".repeat(401) }];
    for (const change of invalid) {
        const [file] = images();
        await assert.rejects(save([change ? { ...file, ...change } : { ...file, file: null }]));
    }
    await assert.rejects(save(Array(9).fill(images()[0])));
    flags.closed = true;
    await assert.rejects(save(images()), /blocked/);
    flags.closed = false;
    await app.sync.syncNow(false);
    flags.full = true;
    await assert.rejects(save(images()), /space/);
    flags.full = false;
    await app.sync.syncNow(false);
    assert.equal((await app.outbox.pendingChanges(managed)).length, 0);

    await save(images());
    const key = [...disk.keys()][0];
    const copies = disk.get(key);
    await assert.rejects(app.adapters["@/utils/pendingMedia"].loadFiles(key, []));
    copies[0] = new Blob(["wrong length"]);
    await app.sync.syncNow(false);
    assert.equal(app.requests.length, 0);
    assert.equal((await app.outbox.pendingChanges(managed))[0].issue, "invalid");
    flags.locked = true;
    await app.outbox.cancelSubmission(managed, id);
    assert.equal(disk.size, 1);
    flags.locked = false;
    await app.sync.syncNow(false);
    assert.equal(disk.size, 0);
});

test("the same retry ID on a different account cannot read or discard another person's album", async () => {
    const { app, disk } = browser();
    await app.ready;
    const id = randomUUID();
    const other = { ...managed, userid: "second", token: "other" };
    await app.outbox.queueSubmission(managed, path, body, id, images());
    await app.outbox.queueSubmission(other, path, body, id, images().reverse());
    assert.equal(disk.size, 2);
    await app.outbox.cancelSubmission(other, id);
    assert.equal(disk.size, 1);
    const album = disk.get(app.outbox.queueKey(managed) + ":" + id);
    assert.equal(await album[0].text(), "A");
    await app.changeAccount(other);
    await app.sync.syncNow(false);
    assert.equal(app.requests.length, 0);
    assert.equal(disk.size, 1);
});

test("native replay resolves a moved documents directory and never removes picker originals", async () => {
    const disk = new Map([["cache/A", 1], ["cache/B", 1]]);
    const Paths = { document: "Documents" };
    class File {
        constructor(...path) { this.uri = path.join("/"); }
        get size() { return disk.get(this.uri.replace("NewContainer/", "")); }
        get exists() { return !!this.size; }
        async copy(target) { disk.set(target.uri, this.size); }
        delete() { disk.delete(this.uri.replace("NewContainer/", "")); }
    }
    const api = load("utils/pendingMedia.ts", new Map(), {
        "expo-file-system": { File, Paths },
        "expo-crypto": { CryptoDigestAlgorithm: { SHA256: "sha256" },
            digestStringAsync: async (method, key) => createHash(method).update(key).digest("hex") },
    });
    const files = images().map(({ file, ...item }, i) => ({ ...item, uri: "cache/" + (i ? "B" : "A") }));
    await api.saveFiles("../owner/album", files);
    Paths.document = "NewContainer/Documents";
    const copies = await api.loadFiles("../owner/album", files);
    assert.ok(copies.every(item => /^NewContainer\/Documents\/sm-outbox-[a-f0-9]{64}-[01]$/.test(item.uri)));
    await api.removeFiles("../owner/album", 2);
    await assert.rejects(api.loadFiles("../owner/album", files));
    assert.deepEqual([...disk.keys()], ["cache/A", "cache/B"]);
    await assert.rejects(api.saveFiles("incomplete", [{ ...files[0], size: 4 }]));
});

test("only temporary failures can queue an event, and only for the account which pressed send", async t => {
    const { app, flags } = browser();
    await app.ready;
    const delivery = await mount(t, app.schoolApi.useOfflineDelivery);
    const apiError = code => new app.schoolApi.ApiError("Request failed", code);
    const event = { kind: "school", target: "school", type: "event", text: "",
        event: { title: "Concert", location: "Hall", date: new Date().toISOString() } };
    const submit = (cause, files) => delivery.current(cause, "chat/publish", event, randomUUID(), files);
    for (const code of [400, 401, 403, 404, 409, 413]) await assert.rejects(submit(apiError(code)));
    flags.full = true;
    await assert.rejects(submit(apiError(0), images()), /accountSync.saveFailed/);
    flags.full = false;
    await submit(new TypeError("Connection lost"));
    await submit(apiError(503));
    await app.changeAccount({ ...managed, origin, userid: "other", token: "next" });
    await assert.rejects(submit(apiError(0)));
    const items = await app.outbox.pendingChanges(managed);
    assert.equal(items.length, 2);
    assert.deepEqual(JSON.parse(JSON.stringify(items[0].body)), event);
});
