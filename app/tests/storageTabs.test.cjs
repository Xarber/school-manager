// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const account = { origin: "https://school.test", userid: "student", active: true, xcenter: true, token: "test" };
const stores = {
    classData: { app: "class", default: { subjects: [] } },
    subjectData: { app: "subject", default: { lessons: [], homework: [] } },
    lessonData: { app: "lesson", default: {} },
};

// Each tab gets an independent module instance and queue. Only the storage
// area and lock manager are shared, as in two windows on the same origin.
function windows() {
    const disk = new Map();
    const locks = new Map();
    const navigator = { locks: {
        request(name, callback) {
            assert.match(name, /^schoolmanager-(class|drafts|replay)$/);
            const run = (locks.get(name) || Promise.resolve()).then(callback);
            locks.set(name, run.catch(() => {}));
            return run;
        },
    } };
    const open = () => {
        const window = Object.assign(new EventTarget(), { localStorage: disk });
        const globals = { document: {}, window, navigator };
        const transactions = load("data/storageTransactions.ts", disk, {}, globals);
        const modules = { "./storageTransactions": transactions };
        const local = load("data/localClass.ts", disk, modules);
        const queue = load("data/outbox.ts", disk, modules);
        const personal = load("data/personal.ts", disk, { "./outbox": queue, "./localClass": local });
        const notify = (key, storageArea = disk) => window.dispatchEvent(Object.assign(new Event("storage"), { key, storageArea }));
        return { local, queue, notify, personal };
    };
    return { disk, first: open(), second: open() };
}

test("simultaneous offline subject and lesson additions preserve both parent links", async () => {
    const { disk, first, second } = windows();
    const tabs = [first, second];
    const ids = await Promise.all(tabs.map(({ local }, i) => local.createLocalClassItem("subject", { name: "Subject " + i }, stores)));
    assert.deepEqual(JSON.parse(disk.get("class:oflclsid")).subjects, ids);
    const lessons = await Promise.all(tabs.map(({ local }, i) =>
        local.createLocalClassItem("lesson", { subjectid: ids[0], title: "Lesson " + i }, stores)));
    assert.deepEqual(JSON.parse(disk.get("subject:" + ids[0])).lessons, lessons);
    let attempts = 0;
    await assert.rejects(first.local.changeLocalClass(async () => { attempts++; throw new Error("Quota"); }), /Quota/);
    await first.local.changeLocalClass(async () => { attempts++; });
    assert.equal(attempts, 2);
});

test("concurrent drafts survive and overlapping flushes do not send a mutation twice", async () => {
    const { first, second } = windows();
    const keys = [0, 1, 2].map(n => first.queue.cacheKeyFor("class:" + n, account));
    const edit = (tab, n) => tab.queue.enqueue(account, keys[n], "/api/classes", { name: "Class " + n }, 2);
    await Promise.all([edit(first, 0), edit(second, 1)]);
    assert.equal((await first.queue.pendingChanges(account)).length, 2);
    const sent = [];
    const options = {
        current: async () => account,
        async send(change) {
            sent.push(change.key);
            // Uploading must not hold the write lock.
            if (sent.length === 1) await edit(second, 2);
            return { status: 200, revision: 3, data: change.body };
        },
    };
    await Promise.all([first.queue.flush(account, options), second.queue.flush(account, options)]);
    assert.deepEqual(sent, keys);
    assert.equal((await second.queue.pendingChanges(account)).length, 0);
});

test("an older unsent planner version cannot overwrite or remove another tab's work", async () => {
    const { first, second } = windows();
    const read = () => first.personal.readEntries("app", account);
    const write = (tab, entry) => tab.personal.writeEntry("app", account, entry);
    const entry = { ...first.personal.newEntry("homework", "science"), title: "First" };
    await write(first, entry);
    await assert.rejects(write(second, entry), /Stale/);
    const [opened] = await read();
    await write(first, { ...opened, title: "Revised" });
    await assert.rejects(write(second, { ...opened, removed: true }), /Stale/);
    const [draft] = await read();
    assert.equal(draft.title, "Revised");
    assert.notEqual(draft._pendingId, opened._pendingId);
    await second.queue.flush(account, {
        current: async () => account,
        send: async change => {
            assert.equal(change.body._pendingId, undefined);
            return { status: 200, revision: 1, data: change.body };
        },
    });
    await assert.rejects(write(first, draft), /Stale/);
    await assert.rejects(write(second, entry), /Stale/);
    const [saved] = await read();
    assert.equal(saved._revision, 1);
    assert.equal(saved._pendingId, undefined);
});

test("only changes from the shared area reach active local and queue readers", () => {
    const { first } = windows();
    const observed = [];
    const stop = first.local.watchLocalClass(key => observed.push(key));
    const finish = first.queue.onQueueChange(() => observed.push("drafts"));
    first.notify(null);
    first.notify("class:oflclsid", new Map());
    first.notify("class:shared");
    first.notify("class:oflclsid");
    first.notify(first.queue.queueKey(account));
    stop();
    finish();
    first.notify("class:oflclsid");
    first.notify(first.queue.queueKey(account));
    assert.deepEqual(observed, ["class:oflclsid", "drafts"]);
});
