const assert = require("node:assert/strict");
const test = require("node:test");
const load = require("./load.cjs");

const guest = { active: false, token: "" };
const account = { active: true, xcenter: true, token: "test-session", origin: "https://school.example", userid: "one" };

function setup(storage = new Map()) {
    const queue = load("data/outbox.ts", storage);
    const data = load("data/personal.ts", storage, { "./outbox": queue, "./localClass": { localClassId: "oflclsid" } });
    const read = (user = account) => data.readEntries("app", user);
    const write = (value, user = account) => data.writeEntry("app", user, value);
    const merge = (entries, scope = "planner", user = account) => data.mergeEntries("app", user, scope, entries);
    const create = (kind = "homework", group = "class") => ({
        ...data.newEntry(kind, group, "math"), title: "Chapter one",
    });
    return { data, queue, storage, create, read, write, merge };
}

test("shortcuts surface a saved item from a later page without mutating storage order or exposing another list", () => {
    const { data, create } = setup();
    const entries = Array.from({ length: 60 }, () => create());
    const original = entries.slice();
    const last = entries.at(-1);
    assert.deepEqual(Array.from(data.savedFirst(entries, last.id)), [last, ...original.slice(0, -1)]);
    assert.deepEqual(entries, original);
    assert.equal(data.savedFirst(entries), entries);
    assert.equal(data.savedFirst(entries, entries[0].id), entries);
    assert.equal(data.savedFirst(entries, create("session").id), entries);
});

test("guest homework persists through restart without entering a signed-in class or its queue", async () => {
    const { create, write, read, storage, queue } = setup();
    const item = create("exam", "oflclsid");
    await write(item, guest);
    const [guestCopy] = await setup(storage).read(guest);
    assert.equal(guestCopy._revision, 1);
    assert.equal((await read()).length, 0);
    await write(item);
    assert.equal((await queue.pendingChanges(account)).length, 0);
    assert.equal((await read()).length, 1);
    await assert.rejects(write(item), /Stale/);
    await write({ ...guestCopy, removed: true }, guest);
    assert.equal((await read(guest)).length, 0);
    assert.equal((await read()).length, 1);
});

test("unsent drafts, acknowledged versions and removal markers survive delayed reads and account switches", async () => {
    const { create, storage, read, write, merge, queue } = setup();
    const original = { ...create(), _revision: 2 };
    await merge([original]);
    await write({ ...original, title: "Revised" });
    await merge([{ ...original, _revision: 4 }]);
    assert.equal((await setup(storage).read())[0].title, "Revised");
    assert.equal((await read({ ...account, userid: "two" })).length, 0);
    assert.equal((await read({ ...account, origin: "https://other.example" })).length, 0);
    assert.equal((await read(guest)).length, 0);
    const send = async change => ({ status: 200, revision: 3, data: change.body });
    await queue.flush(account, { current: async () => account, send });
    await merge([original]);
    const [confirmed] = await read();
    assert.equal(confirmed._revision, 3);
    assert.equal(confirmed.title, "Revised");
    await merge([{ ...original, _revision: 4, removed: true }]);
    await merge([original]);
    assert.equal((await read()).length, 0);
    assert.ok(!JSON.stringify([...storage]).includes(account.token));
});

test("planner and study can pause independently and offline edits stay available", async () => {
    const { create, write, read, queue } = setup();
    const sent = [];
    const send = async item => {
        sent.push(item.body.kind);
        return { status: 200, revision: 1, data: item.body };
    };
    const settings = { settings: true, planner: false, study: true };
    await write(create("session"));
    await write(create("exam"));
    await queue.flush(account, { current: async () => account, send, settings });
    assert.deepEqual(sent, ["session"]);
    assert.equal((await read()).find(entry => entry.pending).kind, "exam");
    settings.planner = true;
    await queue.flush(account, { current: async () => account, send, settings });
    assert.deepEqual(sent, ["session", "exam"]);
    assert.equal((await read()).some(entry => entry.pending), false);
});

test("reject malformed personal records before applying any item in the response", async () => {
    const { data, create, write, read, merge } = setup();
    const value = create("session");
    assert.equal(data.validEntry(null), false);
    for (const changes of [{ category: "planner" }, { id: "../x" }, { date: "bad" }, { kind: "grade" },
        { completed: "1" }, { _revision: -1 }, { title: " " }, { description: null }, { target: Infinity },
        { minutes: 1441 }, { minutes: 3.1 }, { progress: 101 }, { progress: "50" }, { classid: null }, { subjectid: 5 }]) {
        assert.equal(data.validEntry({ ...value, ...changes }), false);
    }
    await assert.rejects(write({ ...value, title: "" }));
    await assert.rejects(write(value, { active: true, xcenter: true, token: "" }));
    await assert.rejects(merge([create(), value]));
    await assert.rejects(merge([value, value], "study"));
    await assert.rejects(merge([create("goal", "oflclsid")]));
    await assert.rejects(merge([create()], "planner", guest));
    assert.equal((await read()).length, 0);
});

test("a lost response never replaces a private entry with a bare revision", async () => {
    const { data, storage, create, write, read, merge, queue } = setup();
    const entry = { ...create("session"), minutes: 45, progress: 10 };
    await write(entry);
    const current = async () => account;
    const [first] = await queue.pendingChanges(account);
    await assert.rejects(queue.flush(account, { current, send: async () => { throw new Error("Offline"); } }));
    const retry = async change => {
        assert.equal(change.id, first.id);
        return { status: 200, revision: 1 };
    };
    await queue.flush(account, { current, send: retry });
    const [confirmed] = await setup(storage).read();
    assert.equal(confirmed.title, entry.title);
    assert.equal(confirmed._revision, 1);
    assert.equal(confirmed.pending, undefined);

    // Repair an older, interrupted client using the matching private snapshot.
    const key = data.personalKey("app", account, entry);
    storage.set(key, JSON.stringify({ _revision: 1 }));
    await merge([confirmed], "study");
    assert.equal((await read())[0].id, entry.id);

    await write({ ...confirmed, minutes: undefined, progress: undefined });
    await queue.flush(account, { current, send: async change => ({ status: 200, revision: 2, data: change.body }) });
    const [cleared] = await read();
    assert.equal(cleared.minutes, undefined);
    assert.equal(cleared.progress, undefined);
    assert.equal(cleared._revision, 2);
});

test("a refreshed planner editor only adopts receipts for the identical pending entry", () => {
    const { data, create } = setup();
    const entry = { ...create("session"), pending: true, minutes: 30, progress: 40 };
    const saved = { ...entry, _revision: 1, pending: false };
    assert.equal(data.canContinueEdit(entry, saved), true);
    assert.equal(data.canContinueEdit(entry, undefined), false);
    assert.equal(data.canContinueEdit(saved, { ...saved, _revision: 2 }), false);
    for (const patch of [{ id: "other" }, { minutes: 15 }, { progress: 50 }, { classid: "other" },
        { subjectid: "other" }, { completed: true }, { description: "New" }, { removed: true }, { title: "Two" }]) {
        assert.equal(data.canContinueEdit(entry, { ...entry, ...patch }), false);
        assert.equal(data.canContinueEdit(entry, { ...saved, ...patch }), false);
    }
    const goal = { ...create("goal"), target: 7, pending: true };
    assert.equal(data.canContinueEdit(goal, { ...goal, _revision: 1, target: 8 }), false);
});

test("a planner conflict is distinct from an edit still waiting to upload", async () => {
    const { create, write, read, queue } = setup();
    await write(create("exam"));
    assert.equal((await read())[0].pending, true);
    await queue.flush(account, { current: async () => account, send: async () => ({ status: 409 }) });
    const [review] = await read();
    assert.equal(review.pending, "review");
    await write({ ...review, title: "Revised" });
    const [draft] = await queue.pendingChanges(account);
    assert.ok(!("pending" in draft.body));
    assert.equal(draft.issue, "conflict");
    assert.equal((await read())[0].pending, "review");
});
