const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { noticeDate, repliesFor, searchNotices } = load("data/notices.ts", new Map(), {
    "@/utils/schoolDates": load("utils/schoolDates.ts"),
});

test("notices support UTC and legacy times, and sort without mutating the cache", () => {
    const invalid = { date: "bad", title: "Unknown" };
    const earlier = { date: "2026-01-21", time: "15:30", title: "Briefing", content: "Library" };
    const latest = { date: "2026-02-13", time: "12:04:59.482Z", title: "Library update" };
    const list = [invalid, earlier, latest];
    assert.equal(noticeDate(invalid), null);
    assert.equal(noticeDate(earlier).getHours(), 15);
    assert.equal(noticeDate(latest).toISOString(), "2026-02-13T12:04:59.482Z");
    assert.deepEqual(searchNotices(list, "  liBrary "), [latest, earlier]);
    assert.deepEqual(searchNotices(list, ""), [latest, earlier, invalid]);
    assert.equal(list[0], invalid);
});

test("even old responses with mixed user references stay scoped to the viewer", () => {
    const first = { user: { _id: "a" }, message: "OK" };
    const second = { user: "b", state: false };
    const post = { responses: [null, first, "old", second] };
    assert.deepEqual(repliesFor(post, "a", false), [first]);
    assert.deepEqual(repliesFor(post, "b", false), [second]);
    assert.deepEqual(repliesFor(post, "t", true), [first, second]);
    assert.deepEqual(repliesFor(post, "", false), []);
});
