// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const dates = load("utils/schoolDates.ts");
const { calendarWeeks, calendarMove, shiftMonth, calendarDays } = load("data/monthGrid.ts", new Map(), {
    "@/utils/schoolDates": dates,
    "@/data/agenda": load("data/agenda.ts", undefined, { "@/utils/schoolDates": dates }),
});
const { dayKey } = dates;

test("the month starts on Monday and has complete weeks through the last Sunday", () => {
    const march = calendarWeeks(new Date(2026, 2, 31, 23));
    assert.equal(march.length, 6);
    assert.equal(dayKey(march[0][0]), "2026-02-23");
    assert.equal(dayKey(march.at(-1).at(-1)), "2026-04-05");
    assert.ok(march.every(week => week.length === 7 && week[0].getDay() === 1));
    assert.equal(new Set(march.flat().map(dayKey)).size, 42);
    assert.ok(march.flat().every(date => date.getHours() === 12));

    const short = calendarWeeks(new Date(2027, 1, 21));
    assert.equal(short.length, 4);
    assert.equal(dayKey(short.at(-1).at(-1)), "2027-02-28");
});

test("keyboard and month controls clamp short months, roll over years and never change their input", () => {
    const day = new Date(2028, 1, 29, 12);
    for (const [key, expected] of Object.entries({
        ArrowUp: "2028-02-22", ArrowDown: "2028-03-07", ArrowLeft: "2028-02-28", ArrowRight: "2028-03-01",
        Home: "2028-02-28", End: "2028-03-05", PageUp: "2028-01-29", PageDown: "2028-03-29",
    })) assert.equal(dayKey(calendarMove(day, key, false)), expected);
    assert.equal(dayKey(calendarMove(day, "PageUp", true)), "2027-02-28");
    assert.equal(dayKey(calendarMove(day, "PageDown", true)), "2029-02-28");
    assert.equal(calendarMove(day, "Enter", false), undefined);
    assert.equal(dayKey(shiftMonth(new Date(2028, 0, 31), 1)), "2028-02-29");
    assert.equal(dayKey(shiftMonth(new Date(2028, 0, 31), -1)), "2027-12-31");
    assert.equal(dayKey(day), "2028-02-29");
});

test("one dot per category, private work and accessible booking status", () => {
    const date = new Date(2026, 2, 30, 8);
    const tomorrow = dates.addDays(date, 1);
    const items = ["lesson", "lesson", "exam", "homework", "goal", "session"].map(kind => ({ date, kind }));
    const label = (day, kinds) => [dayKey(day), ...kinds].join(", ");
    const marks = calendarDays(date, { items }, "light", label).flat();
    const march = marks.find(day => day.key === "2026-03-30");
    assert.equal(march.label, "2026-03-30, lesson, exam, homework, personal");
    assert.equal(march.dots.length, 4);
    assert.equal(marks.find(day => day.key === "2026-03-31").dots.length, 0);

    const markers = [{ key: dayKey(tomorrow), label: "open", color: "#abcdff" }];
    const dark = calendarDays(date, { markers, items: [{ date, kind: "exam", personal: {} }] }, "dark", label).flat();
    const current = dark.find(day => day.key === dayKey(date));
    assert.equal(current.label, "2026-03-30, personal");
    assert.notEqual(current.dots[0].color, march.dots[3].color);
    const open = dark.find(day => day.key === dayKey(tomorrow));
    assert.equal(open.label, "2026-03-31, open");
    assert.equal(open.dots[0].color, markers[0].color);
});

test("a booking calendar can show only seats without a linked class agenda", () => {
    const markers = [
        { key: "2027-01-31", label: "Closed", color: "#b22939" },
        { key: "2027-02-01", label: "Your seat", color: "#145aa4" },
    ];
    const weeks = calendarDays(new Date(2027, 1, 21), { markers }, "light", dayKey);
    assert.equal(weeks.length, 4);
    assert.equal(weeks[0][0].label, "2027-02-01, Your seat");
    assert.equal(weeks[0][0].dots[0].color, markers[1].color);
    assert.equal(weeks.flat().filter(cell => cell.dots.length).length, 1);
    assert.equal(weeks[0][1].label, "2027-02-02");
});

test("a large agenda reads only the displayed weeks, including both ends across the clock change", () => {
    let reads = 0;
    function lesson(date) {
        return { kind: "lesson", get date() { reads++; return date; } };
    }
    const items = [
        ...Array.from({ length: 7200 }, () => lesson(new Date(2026, 1, 22, 23, 59, 59, 999))),
        lesson(new Date(2026, 1, 23)), lesson(new Date(2026, 2, 29, 23)),
        lesson(new Date(2026, 3, 5, 23, 59, 59, 999)),
        ...Array.from({ length: 7200 }, () => lesson(new Date(2026, 3, 6))),
    ];
    let formatted = 0;
    const days = calendarDays(new Date(2026, 2, 30), { items }, "light", date => {
        formatted++;
        return dayKey(date);
    }).flat();
    assert.equal(formatted, 42);
    assert.ok(reads < 40, "only the two binary searches and visible rows should access a date");
    assert.deepEqual(Array.from(days.filter(day => day.dots.length), day => day.key),
        ["2026-02-23", "2026-03-29", "2026-04-05"]);
});
