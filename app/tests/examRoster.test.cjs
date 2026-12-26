// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const { fillSeats, swapSeats, clearSeats, reschedule, newAssignments, bookingReport } =
    load("data/examRoster.ts", new Map(), { "./examSeats": load("data/examSeats.ts") });

const now = Date.parse("2030-01-02T00:00:00Z");
const day = n => new Date(now + n * 86400000).toISOString();
const slot = (n, students, availability = 1) => ({ day: day(n), students, availability });
const schedule = {
    _revision: 4, classRevision: 7, lessonRevision: 5, exclude: ["out"],
    dates: [slot(3, [], -1), slot(2, ["b"]), slot(-1, ["past"]), slot(1, ["a"], 2)],
    fillCandidates: ["a", "first", "second", "out", "departed", "past"],
};
const plain = value => JSON.parse(JSON.stringify(value));

test("the draw assigns only currently eligible unseated members and never mutates the roster", () => {
    const snapshot = plain(schedule);
    const active = ["a", "b", "first", "out", "first", "past", "second", "notYet"];
    const draft = fillSeats(schedule, active, now, () => 0.9);
    assert.deepEqual(plain(newAssignments(schedule, draft)), [
        { day: day(3), students: ["first"] }, { day: day(1), students: ["second"] },
    ]);
    assert.equal(draft.review, "fill");
    assert.equal(draft.classRevision, 7);
    assert.equal(draft.lessonRevision, 5);
    assert.deepEqual(schedule, snapshot);
    assert.equal(fillSeats(draft, active, now), null);
    assert.equal(fillSeats({ ...schedule, fillCandidates: [] }, active, now), null);
    assert.equal(fillSeats(schedule, active, Date.parse(day(3))), null);
});

test("swapping two full times preserves capacity and the order of other names", () => {
    const full = { ...schedule, dates: [slot(1, ["first", "a"], 2), slot(2, ["b"]), slot(-2, ["past"])] };
    const draft = swapSeats(full, "a", "b", now);
    assert.deepEqual(plain(draft.dates), [slot(1, ["first", "b"], 2), slot(2, ["a"]), slot(-2, ["past"])]);
    assert.deepEqual(full.dates[0].students, ["first", "a"]);
    for (const id of ["a", "first", "past", "missing"]) assert.equal(swapSeats(full, "a", id, now), null);
    assert.equal(swapSeats({ ...full, exclude: ["b"] }, "a", "b", now), null);
});

test("moving a group keeps names and capacities and cannot collide with another date or the opening", () => {
    const moved = reschedule(schedule, day(1), day(4), now);
    assert.deepEqual(plain(moved.dates), [slot(-1, ["past"]), slot(2, ["b"]), slot(3, [], -1), slot(4, ["a"], 2)]);
    for (const value of ["", day(-2), day(0), day(1), day(2)]) assert.equal(reschedule(schedule, day(1), value, now), null);
    assert.equal(reschedule(schedule, day(-1), day(5), now), null);
    assert.equal(reschedule({ ...schedule, campaign: { opensAt: day(4) } }, day(1), day(4), now), null);
});

test("clearing an upcoming date or the full upcoming list leaves historical seats and dates intact", () => {
    for (const id of ["", day(-1), day(3)]) assert.equal(clearSeats(schedule, id, now), null);
    assert.deepEqual(plain(clearSeats(schedule, day(2), now).dates), [
        slot(3, [], -1), slot(2, []), slot(-1, ["past"]), slot(1, ["a"], 2),
    ]);
    assert.deepEqual(plain(clearSeats(schedule, "all", now).dates), [
        slot(3, [], -1), slot(2, []), slot(-1, ["past"]), slot(1, [], 2),
    ]);
});

test("the shareable overview defaults to counts and never prints internal references", () => {
    const title = "Art\nhistory";
    const date = value => String((Date.parse(value) - now) / 86400000);
    const brief = bookingReport(title, schedule, date);
    assert.equal(brief, "Art history\n\n-1 · 1 / 1\n\n1 · 1 / 2\n\n2 · 1 / 1\n\n3 · 0 / ∞");
    const names = new Map([["a", "Name\nOne"], ["out", "Do not include"]]);
    const full = bookingReport(title, schedule, date, names, "Former");
    assert.match(full, /• Name One/);
    assert.match(full, /• Former/);
    assert.doesNotMatch(full, /past|Do not include|first|departed|priority|Revision/);
});
