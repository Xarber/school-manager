// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const { guest, managed, origin, school, json } = require("./schoolFixture.cjs");
const mount = require("./render.cjs");
const load = require("./load.cjs");

const { readLibrary, withLibrary } = load("data/librarySearch.ts");
const group = { kind: "class", id: "art", classid: "art", title: "Group A" };
const course = { kind: "subject", id: "paint", classid: "art", title: "Painting" };
const previous = { kind: "resource", classid: "art", id: "old", title: "Old copy" };
const rows = [group, course, previous];
const link = { id: "ink", title: "Ink drawing", description: "Dry brush", subjectid: course.id,
    url: "https://example.test/lesson", addedAt: "2026-10-12T08:30:00Z" };

test("resource pages include only descriptive fields, with active subjects and one row per item", async () => {
    const calls = [];
    const items = await readLibrary(async cursor => {
        calls.push(cursor);
        return cursor ? { resources: [link, { id: "pdf", title: "Landscape" }] }
            : { resources: [{ ...link, title: "Old title" }, null, { id: "../bad", title: "Bad" },
                { id: "missing" }, { id: "empty", title: " " }], nextCursor: "two" };
    }, new AbortController().signal);
    assert.deepEqual(calls, [undefined, "two"]);
    const unrelated = { ...previous, classid: "other" };
    const merged = withLibrary([...rows, unrelated], group, items);
    assert.equal(merged.length, 5);
    assert.equal(merged.includes(previous), false);
    assert.equal(merged.includes(unrelated), true);
    assert.equal(JSON.stringify(items).includes("example.test"), false);
    assert.deepEqual({ ...merged.at(-2) }, {
        key: "resource-ink", kind: "resource", id: "ink", title: "Ink drawing", notes: "Dry brush",
        subjectid: "paint", subject: "Painting", classid: "art", group: "Group A", date: "2026-10-12",
    });
    assert.equal(merged.at(-1).notes, "");
    assert.equal(merged.at(-1).subject, undefined);
});

test("direct links accept only the selected record, discard interrupted pages and reject invalid pagination", async () => {
    const controller = new AbortController();
    const { signal } = controller;
    const result = await readLibrary(async () => ({ resources: [link, { id: "other", title: "Example" }], nextCursor: "x" }), signal, link.id);
    assert.equal(result.length, 1);
    assert.equal(result[0].id, link.id);
    for (const id of ["", "../", "a".repeat(121)]) assert.equal((await readLibrary(assert.fail, signal, id)).length, 0);
    for (const page of [{}, { resources: [], nextCursor: "loop" }, { resources: [], nextCursor: 13 }]) {
        await assert.rejects(readLibrary(async () => page, signal), /Invalid resource/);
    }
    const many = Array.from({ length: 5001 }, (_, index) => ({ id: String(index), title: "Title" }));
    await assert.rejects(readLibrary(async () => ({ resources: many }), signal), /limit/);
    assert.equal((await readLibrary(async () => {
        controller.abort();
        return { resources: [link] };
    }, signal)).length, 0);
    assert.equal((await readLibrary(assert.fail, signal)).length, 0);
});

async function fixture(t) {
    const f = school();
    await f.ready;
    f.user.settings = { activeClassId: group.id };
    f.include("data/librarySearch.ts", "./librarySearch");
    const { useLibraryResults } = f.read("data/useLibraryResults.ts");
    f.rows = rows;
    f.view = await mount(t, () => useLibraryResults(f.rows, f.enabled, f.id));
    return f;
}

test("typing reads the library once, without sending the query or sharing results with another account", async t => {
    const f = await fixture(t);
    const { view } = f;
    assert.equal(f.requests.length, 0);
    f.enabled = true;
    f.respond = () => json({ resources: [link] });
    await view.render();
    assert.equal(view.current.rows.at(-1).title, link.title);
    await view.render();
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].path, "/api/resources/list");
    assert.deepEqual(f.requests[0].body, { classid: "art", summary: true });
    f.id = "ink";
    f.respond = () => json({ error: "Private details" }, 404);
    await view.render();
    assert.deepEqual(f.requests[1].body, { classid: "art", summary: true, resourceId: "ink" });
    assert.equal(view.current.rows.length, 2);
    assert.equal(view.current.failed, false);
    f.respond = () => json({}, 503);
    await view.act(view.current.reload);
    assert.equal(view.current.failed, true);
    assert.equal(view.current.rows.includes(previous), false);
    await f.changeAccount(guest);
    f.rows = [];
    await view.render();
    assert.equal(view.current.rows.length, 0);
    assert.equal(view.current.failed, false);
    assert.equal(f.requests.length, 3);
});

test("skip offline or unjoined groups and cancel a response when the active class changes", async t => {
    const f = await fixture(t);
    const { view } = f;
    f.enabled = true;
    f.network.serverPath = null;
    await view.render();
    assert.equal(view.current.rows.includes(previous), true);
    f.network.serverPath = origin;
    for (const id of [f.local.localClassId, "not-joined"]) {
        f.user.settings.activeClassId = id;
        await view.render();
    }
    assert.equal(f.requests.length, 0);
    const inFlight = Promise.withResolvers();
    f.respond = () => inFlight.promise;
    f.user.settings.activeClassId = "art";
    await view.render();
    assert.equal(view.current.loading, true);
    assert.equal(view.current.rows.includes(previous), false);
    f.rows = [{ ...group, id: "science", classid: "science" }];
    f.user.settings.activeClassId = "science";
    f.respond = () => json({ resources: [] });
    await view.render();
    assert.equal(f.requests[0].signal.aborted, true);
    await view.act(() => inFlight.resolve(json({ resources: [link] })));
    assert.equal(view.current.rows.length, 1);
    assert.equal(view.current.rows[0].id, "science");
    await f.changeAccount({ ...managed, origin: "https://unrelated.test" });
    await view.render();
    assert.equal(f.requests.length, 2);
});

test("refresh hides a stale resource snapshot until the replacement request finishes", async t => {
    const f = await fixture(t);
    const { view } = f;
    f.enabled = true;
    f.respond = () => json({ resources: [link] });
    await view.render();
    assert.equal(view.current.rows.at(-1).title, link.title);
    const next = Promise.withResolvers();
    f.respond = () => next.promise;
    await view.act(view.current.reload);
    assert.ok(view.current.loading);
    assert.ok(!view.current.rows.some(row => row.title === link.title));
    await view.act(() => next.resolve(json({ resources: [] })));
    assert.equal(view.current.loading, false);
    assert.equal(view.current.failed, false);
});
