const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const model = load("data/ideas.ts", new Map(), {}, { TextEncoder });
const { revise, duplicate, emptyIdea, parseIdeas, exportIdeas, compareIdeas, mergeIdeas, visibleIdeas } = model;
const first = revise({ ...emptyIdea, title: "Small timers", priority: "low" });
const second = revise({ ...emptyIdea, title: "School calendar", category: "design", steps: "Rotate the tablet", priority: "high" });

test("recorded status history survives export, editing, verification and reopening", () => {
    const started = revise({ ...first, status: "progress" }, first);
    assert.throws(() => revise({ ...started, status: "implemented" }, started));
    const done = revise({ ...started, status: "implemented", reference: "feat(timer)", version: "2.0.0" }, started);
    const reopened = revise({ ...done, status: "pending" }, done, new Date(0));
    const [restored] = parseIdeas(exportIdeas([reopened]));
    assert.deepEqual(restored, reopened);
    assert.deepEqual(Array.from(restored.history, row => row.status), ["pending", "progress", "implemented", "pending"]);
    assert.ok(restored.updated > done.updated);
    assert.equal(restored.created, first.created);
    assert.equal(restored.id, first.id);
    assert.equal(restored.history[2].reference, "feat(timer)");
    assert.notEqual(duplicate(done).id, first.id);
    assert.equal(duplicate(done).status, "pending");
    assert.equal(duplicate(done).reference, "");
    assert.match(model.ideaMarkdown([restored]), /Small timers/);
});

test("incompatible imports, duplicate ids and inconsistent timeline records are rejected", () => {
    const batch = JSON.parse(exportIdeas([first]));
    assert.equal(parseIdeas(JSON.stringify(require("../../docs/IDEAS.json"))).length, 0);
    for (const patch of [
        { schemaVersion: 2 }, { project: "another" }, { application: "another" },
        { exportedAt: "yesterday" }, { ideas: [first, first] }, { ideas: [null] },
        { ideas: [{ ...first, status: "implemented" }] }, { ideas: [{ ...first, history: [null] }] },
        { ideas: [{ ...first, history: [] }] }, { ideas: [{ ...first, category: "bad" }] },
    ]) assert.throws(() => parseIdeas(JSON.stringify({ ...batch, ...patch })));
    assert.throws(() => parseIdeas("a".repeat(model.maxBytes + 1)));
    assert.throws(() => exportIdeas([{ ...first, description: "a".repeat(model.maxBytes) }]));
    const extra = parseIdeas(exportIdeas([{ ...first, privateData: "do not copy" }]));
    assert.equal(extra[0].privateData, undefined);
});

test("conflict preview preserves originals unless the author explicitly chooses otherwise", () => {
    const update = revise({ ...first, title: "Short timer" }, first);
    const incoming = [update, second];
    const review = compareIdeas([first], incoming);
    assert.equal(review.conflicts.length, 1);
    assert.equal(review.additions.length, 1);
    assert.equal(compareIdeas([first], [first]).identical, 1);
    const combined = mergeIdeas([first], incoming, {});
    assert.equal(combined[0], first);
    assert.equal(combined[1], second);
    assert.equal(mergeIdeas([first], incoming, { [first.id]: "replace" })[0], update);
    const both = mergeIdeas([first], incoming, { [first.id]: "both" });
    assert.equal(both.length, 3);
    assert.equal(both[0], first);
    assert.notEqual(both[2].id, first.id);
    assert.equal(both[2].title, update.title);
    assert.equal(model.validateIdeas(both).length, 3);
    const options = { ...model.initialFilter, sort: "priority" };
    assert.equal(visibleIdeas(combined, options)[0], second);
    assert.equal(visibleIdeas(combined, { ...options, text: "tablet", category: "design" }).length, 1);
    assert.equal(visibleIdeas(combined, { ...options, status: "approved" }).length, 0);
    assert.equal(visibleIdeas(combined, { ...options, sort: "title" })[0], second);
});

test("stale windows, restarts, invalid storage and other users do not replace offline work", async () => {
    const store = new Map();
    const outbox = load("data/outbox.ts", store);
    const open = () => load("data/ideaStorage.ts", store, {
        "./outbox": outbox, "./ideas": model, "react-native": { Platform: { OS: "web" } },
    }, { navigator: { locks: { request: (_, callback) => callback() } } });
    const data = open();
    const owner = { active: true, xcenter: true, origin: "https://school.test", token: "secret", userid: "one" };
    const key = data.ideasKey(owner);
    const initial = await data.readIdeas(key);
    const saved = await data.saveIdeas(initial, [first]);
    await assert.rejects(() => data.saveIdeas(initial, [second]), data.StaleCollection);
    assert.equal(JSON.stringify((await open().readIdeas(key)).ideas), JSON.stringify(saved.ideas));
    assert.equal((await data.readIdeas(data.ideasKey({ ...owner, userid: "two" }))).ideas.length, 0);
    assert.equal((await data.readIdeas(data.ideasKey({ ...owner, active: false }))).ideas.length, 0);
    assert.doesNotMatch(JSON.stringify([...store]), /secret/);
    await data.saveIdeas(saved, []);
    assert.equal((await open().readIdeas(key)).ideas.length, 0);
    store.set(key, "{");
    await assert.rejects(data.readIdeas(key));
    assert.equal(store.get(key), "{");
});
