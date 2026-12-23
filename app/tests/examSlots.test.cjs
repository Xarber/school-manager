const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const dates = load("utils/schoolDates.ts");
const { timetableSlots, addSlots, defaultCampaign, validCampaign } = load("data/examSlots.ts", new Map(), {
    "@/utils/schoolDates": dates,
});

const week = [{ day: 1, hours: [
    { subjects: ["other"], startTime: "07:00" },
    { subjects: [{ _id: "a" }], startTime: "10:00:00" },
    { subjects: ["a", "b"], startTime: "08:00" },
    { subjects: ["a"], startTime: "08:00" },
] }];

test("local timetable periods follow the selected subject across spring and autumn clock changes", () => {
    for (const month of [2, 9]) {
        const first = new Date(2027, month, month === 2 ? 1 : 4, 21, 14);
        const slots = timetableSlots(week, "a", first, dates.addDays(first, 42), [], 0);
        assert.equal(slots.length, 14);
        for (const [index, day] of slots.entries()) {
            const local = new Date(day);
            assert.equal(local.getDay(), 1);
            assert.equal(local.getHours(), index % 2 ? 10 : 8);
            assert.equal(local.getMinutes(), 0);
        }
    }
});

test("suggestions skip past and existing times without touching assigned seats", () => {
    const start = new Date(2027, 2, 1);
    const end = dates.addDays(start, 7);
    const existing = [{ day: new Date(2027, 2, 1, 10).toISOString(), availability: 4, students: ["p"] }];
    const fresh = timetableSlots(week, "a", start, end, existing, new Date(2027, 2, 1, 8).getTime());
    assert.equal(fresh.length, 2);
    const combined = addSlots(existing, fresh, 3);
    assert.equal(combined.length, 3);
    assert.equal(combined[0], existing[0]);
    assert.deepEqual(combined[0].students, ["p"]);
    assert.equal(existing.length, 1);
    assert.equal(timetableSlots(week, "missing", start, end, existing, 0).length, 0);
    assert.equal(timetableSlots(week, "a", end, start, [], 0).length, 0);
    assert.equal(timetableSlots(week, "a", start, dates.addDays(start, 91), [], 0).length, 0);
});

test("booking windows reject invalid dates, impossible openings and very short reminders", () => {
    const settings = defaultCampaign(new Date(10_000));
    const slots = [{ day: new Date(12_000).toISOString() }];
    assert.ok(validCampaign(settings, slots));
    assert.ok(validCampaign(null, []));
    assert.ok(!validCampaign({ ...settings, opensAt: slots[0].day }, slots));
    assert.ok(!validCampaign({ ...settings, opensAt: "invalid" }, slots));
    assert.ok(!validCampaign({ ...settings, priorityWindowMinutes: NaN }, slots));
    assert.ok(!validCampaign({ ...settings, regularReminderMinutes: 2 }, slots));
    assert.ok(validCampaign({ ...settings, priorityReminderMinutes: 0 }, slots));
});
