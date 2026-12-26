// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const dates = load("utils/schoolDates.ts");
const { calendarWeeks, calendarMove, shiftMonth, monthMarks } = load("data/monthGrid.ts", new Map(), {
    "@/utils/schoolDates": dates,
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

test("one dot per category, accessible booking status and a selected date without work", () => {
    const date = new Date(2026, 2, 30, 8);
    const tomorrow = dates.addDays(date, 1);
    const theme = { type: "light", primary: "#135bb6" };
    const items = ["lesson", "lesson", "exam", "homework", "goal", "session"].map(kind => ({ date, kind }));
    const label = (day, kinds) => dayKey(day) + " " + kinds.join(", ");
    const marks = monthMarks({ day: date, items }, theme, label);
    assert.equal(marks["2026-03-30"].accessibilityLabel, "2026-03-30 lesson, exam, homework, personal");
    assert.equal(marks["2026-03-30"].dots.length, 4);
    assert.ok(marks["2026-03-30"].dots.every(dot => dot.selectedDotColor === "#fff"));
    assert.equal(marks["2026-03-30"].selectedColor, theme.primary);

    const markers = [{ key: dayKey(tomorrow), label: "31 March, open", color: "#abcdff" }];
    const dark = monthMarks({ day: tomorrow, markers, items: [{ date, kind: "exam", personal: {} }] },
        { ...theme, type: "dark" }, label);
    assert.equal(dark[dayKey(date)].accessibilityLabel, "2026-03-30 personal");
    assert.equal(dark[dayKey(tomorrow)].accessibilityLabel, markers[0].label);
    assert.equal(dark[dayKey(tomorrow)].dots[0].color, markers[0].color);
    assert.ok(dark[dayKey(tomorrow)].selected);
    assert.equal(monthMarks({ day: date }, theme, label)[dayKey(date)].dots, undefined);
});
