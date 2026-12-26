const assert = require("node:assert/strict");
const test = require("node:test");
const { firstScreen } = require("./load.cjs")("data/firstVisit.ts");
const fresh = { entered: false, introduced: false };

test("only first-time web users see the landing page, then the welcome tour", () => {
    assert.equal(firstScreen(fresh, true, false), "landing");
    assert.equal(firstScreen({ ...fresh, entered: true }, true, false), "tour");
    assert.equal(firstScreen(fresh, false, false), "tour");
    assert.equal(firstScreen(fresh, false, false, "landing"), "tour");
});

test("returning visitors, migrated preferences and replays preserve completion", () => {
    const done = Object.freeze({ ...fresh, introduced: true });
    for (const web of [false, true]) {
        assert.equal(firstScreen(done, web, false), "home");
        assert.equal(firstScreen(fresh, web, true), "home");
        assert.equal(firstScreen(done, web, true, "tour"), "tour");
        assert.equal(firstScreen(done, web, true, "landing"), web ? "landing" : "home");
        assert.equal(firstScreen(done, web, true), "home");
    }
});

test("the public root has one entry and every editor has a localized title", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const app = path.resolve(__dirname, "../app");
    const pages = fs.readdirSync(app, { recursive: true }).map(name => name.split(path.sep).join("/"));
    const roots = pages.filter(file => file.split("/").filter(part => !part.startsWith("(")).join("/") === "index.tsx");
    assert.deepEqual(roots, ["index.tsx"]);
    assert.ok(pages.includes("+not-found.tsx"));

    const editors = pages.filter(file => file.startsWith("modal/") && file.endsWith("/[action].tsx"));
    assert.ok(editors.length);
    for (const language of ["en", "it"]) {
        const labels = require("../locales/" + language + ".json");
        for (const file of editors) {
            const name = file.split("/")[1];
            assert.ok(labels.modal[name]?.stack?.title, language + " " + name);
        }
    }
});

const load = require("./load.cjs");
const keys = load("data/firstVisit.ts");
const acknowledgmentKey = "schoolmanager.release.acknowledged";
function visit(storage, indexedDB, extra) {
    return load("data/visitStorage.ts", storage, {
        "./firstVisit": keys, "./releaseHistory": { acknowledgmentKey }, ...extra,
    }, { indexedDB });
}

// Fire completion separately from open. Final storage writes can be lost
// when an Android browser is stopped immediately after the tour.
function database() {
    const values = new Map();
    const db = {
        createObjectStore: name => assert.equal(name, "steps"),
        transaction(name, mode, options) {
            assert.equal(name, "steps");
            if (mode === "readwrite") assert.equal(options.durability, "strict");
            const tx = {
                objectStore: () => ({
                    put: (entry, key) => values.set(key, entry),
                    get: key => ({ result: values.get(key) }),
                }),
            };
            queueMicrotask(() => tx.oncomplete());
            return tx;
        },
        close() {},
    };
    return {
        values,
        open() {
            const request = { result: db };
            queueMicrotask(() => {
                if (!values.size) request.onupgradeneeded();
                request.onsuccess();
            });
            return request;
        },
    };
}

test("a stopped browser recovers progress without undoing a later visit or a release acknowledgment", async () => {
    const db = database();
    const storage = new Map();
    const app = visit(storage, db);
    const screen = async () => firstScreen(await app.readVisit(), true, false);
    assert.equal(await screen(), "landing");
    await app.recordVisit("opened");
    storage.clear();
    assert.equal(await screen(), "tour");
    await app.recordVisit("finished", "1.1.0");
    await app.recordVisit("opened");
    storage.clear();
    assert.equal(await screen(), "home");
    assert.equal(storage.get(acknowledgmentKey), "1.1.0");
    assert.deepEqual([...db.values], [["opened", ""], ["finished", "1.1.0"]]);
    storage.set(acknowledgmentKey, "1.2.0");
    assert.equal(await screen(), "home");
    assert.equal(storage.get(acknowledgmentKey), "1.2.0");
});

test("older installs and blocked stores retain normal entry and never require a database", async () => {
    const blocked = () => { throw new Error("blocked"); };
    for (const db of [undefined, { open: blocked }, { open() {
        const request = {};
        queueMicrotask(() => request.onerror());
        return request;
    } }]) {
        const storage = new Map();
        const app = visit(storage, db);
        await app.recordVisit("opened");
        assert.equal((await app.readVisit()).entered, true);
        await app.recordVisit("finished");
        assert.equal((await app.readVisit()).introduced, true);
        storage.set(acknowledgmentKey, "prior");
        assert.equal((await app.readVisit()).introduced, true);
    }
    const fail = async () => { throw new Error("quota"); };
    const app = visit(new Map(), database(), {
        "@react-native-async-storage/async-storage": { multiGet: fail, setItem: fail },
    });
    await app.recordVisit("finished", "1.1.0");
    assert.equal((await app.readVisit()).introduced, true);
});
