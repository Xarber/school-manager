const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const { dayKey, timeKey, onDay, atTime, schoolDate, addDays } = load("utils/schoolDates.ts");
const { amendWeek } = load("utils/periods.ts");

test("month ends, cleared inputs, midnight, leap years and daylight saving use the local school day", () => {
    const original = process.env.TZ;
    try {
        process.env.TZ = "Europe/Rome";
        const fallback = new Date(2026, 2, 31, 0, 20);
        assert.equal(dayKey(fallback), "2026-03-31");
        assert.equal(dayKey(onDay(fallback, "2024-02-29")), "2024-02-29");
        assert.equal(dayKey(onDay(fallback, "2026-02-28")), "2026-02-28");
        assert.equal(onDay(fallback, "2026-02-29"), null);
        assert.equal(onDay(fallback, ""), null);
        assert.equal(atTime(fallback, ""), null);
        assert.equal(atTime(fallback, "24:00"), null);
        assert.equal(timeKey(atTime(fallback, "09:15")), "09:15");
        assert.equal(atTime(new Date(2026, 2, 29), "02:30"), null);
        assert.equal(dayKey(addDays(new Date(2026, 2, 28, 23, 45), 1)), "2026-03-29");
        assert.equal(dayKey(schoolDate("2026-03-30 22:20:00.000Z")), "2026-03-31");
        assert.equal(dayKey(schoolDate(fallback.toISOString())), dayKey(fallback));
        assert.equal(timeKey(fallback), "00:20");
    } finally {
        if (original) process.env.TZ = original;
        else delete process.env.TZ;
    }
});

test("rescheduling replaces only the original hour without mutating its parent", () => {
    const original = { startTime: "08:00", endTime: "09:00", subjects: ["math"] };
    const adjacent = { startTime: "09:00", endTime: "10:00", subjects: ["art"] };
    const week = [{ day: 1, hours: [original, adjacent] }];
    const next = { ...original, startTime: "10:00", endTime: "11:00" };
    const edited = amendWeek(week, 1, next, original).schedule;
    assert.equal(edited[0].hours.length, 2);
    assert.equal(edited[0].hours[0], adjacent);
    assert.equal(edited[0].hours[1], next);
    assert.equal(week[0].hours[0], original);
    assert.equal(amendWeek(week, 1, original).error, "periodOverlap");
    assert.equal(amendWeek(week, 1, { ...next, endTime: "09:00" }).error, "invalidDate");
    assert.equal(amendWeek(edited, 1, null, original).error, "periodChanged");
    assert.equal(amendWeek(edited, 1, null, next).schedule[0].hours.length, 1);
    assert.equal(amendWeek(edited, 0, original).schedule.length, 2);
});

test("Android picker handles rapid taps, late callbacks, cancellation and unavailable activities", () => {
    const dialogs = [];
    const dismissed = [];
    const listeners = new Set();
    const AppState = {
        currentState: "active",
        addEventListener: (_, listener) => {
            listeners.add(listener);
            return { remove: () => listeners.delete(listener) };
        },
    };
    const DateTimePickerAndroid = {
        open: props => dialogs.push(props), dismiss: async mode => dismissed.push(mode),
    };
    const { openAndroidDatePicker } = load("utils/androidDatePicker.ts", new Map(), {
        "@react-native-community/datetimepicker": { DateTimePickerAndroid },
        "react-native": { Platform: { OS: "android" }, AppState },
    });
    let failures = 0;
    const picked = [];
    const open = (value = new Date(), mode = "date") => openAndroidDatePicker(
        value, mode, result => picked.push(result), () => failures++,
    );
    open(new Date(NaN));
    AppState.currentState = "background";
    open();
    AppState.currentState = "active";
    const cancel = open();
    open();
    assert.equal(dialogs.length, 1);
    cancel();
    assert.deepEqual(dismissed, ["date"]);
    open(new Date(), "time");
    dialogs[0].onValueChange({}, new Date());
    open();
    assert.equal(dialogs.length, 2);
    assert.ok(dialogs[1].is24Hour);
    dialogs[1].onDismiss();
    open();
    dialogs[2].onError(new Error());
    open();
    dialogs[3].onValueChange({}, undefined);
    open();
    dialogs[4].onValueChange({}, new Date());
    open();
    assert.equal(listeners.size, 1);
    AppState.currentState = "background";
    for (const listener of listeners) listener(AppState.currentState);
    assert.deepEqual(dismissed, ["date", "date"]);
    AppState.currentState = "active";
    open();
    dialogs[5].onValueChange({}, new Date());
    dialogs[5].onDismiss();
    assert.equal(listeners.size, 1);
    dialogs[6].onDismiss();
    assert.equal(listeners.size, 0);
    DateTimePickerAndroid.open = () => { throw new Error("No activity"); };
    open();
    assert.equal(picked.length, 1);
    assert.equal(failures, 5);
});

test("weekly edits accept adjacent older hours, protect ambiguous records and suggest a free hour", () => {
    const { nextPeriod } = load("utils/periods.ts");
    const morning = { startTime: "08:00:00", endTime: "09:00:00", subjects: ["art"] };
    const late = { ...morning, startTime: "10:00", endTime: "11:00" };
    const periods = [late, morning];
    const suggested = nextPeriod(periods);
    assert.deepEqual({ ...suggested }, { startTime: "09:00", endTime: "10:00" });
    assert.equal(amendWeek([{ day: 2, hours: periods }], 2, { ...suggested, subjects: ["science"] }).schedule[0].hours.length, 3);
    assert.equal(amendWeek([{ day: 2, hours: [late, late] }], 2, null, late).error, "periodChanged");
    assert.equal(amendWeek([], 2, { ...late, startTime: "08:61" }).error, "invalidDate");
    assert.equal(amendWeek([], 2, { ...late, subjects: [] }).error, "invalidDate");
    assert.deepEqual(nextPeriod([]), suggested);
    assert.equal(nextPeriod([{ startTime: "21:45", endTime: "23:55" }]).startTime, "00:00");
});

test("repeat a timetable period on selected days only, rejecting the entire change on a single overlap", () => {
    const { addPeriods, familiarTimes } = load("utils/periods.ts");
    const hour = { startTime: "08:00", endTime: "09:00", subjects: ["art"] };
    const week = [
        { day: 1, hours: [{ ...hour, startTime: "08:00:00", endTime: "09:00:00" }] },
        { day: 3, hours: [hour, { ...hour, startTime: "09:00", endTime: "10:00" }] },
    ];
    assert.deepEqual(Array.from(familiarTimes(week, 1), item => item.startTime), ["09:00"]);
    assert.deepEqual(Array.from(familiarTimes(week, 4), item => item.startTime), ["08:00", "09:00"]);
    assert.equal(addPeriods(week, [], hour).error, "invalidDate");
    assert.equal(addPeriods(week, [2, 0, 3], hour).conflict, 3);
    assert.equal(addPeriods(week, [2, 1], hour).schedule, undefined);
    const result = addPeriods(week, [2, 4, 2, 0], hour);
    assert.deepEqual(Array.from(result.schedule, entry => entry.day), [1, 3, 2, 4, 0]);
    assert.equal(week.length, 2);
    assert.equal(result.schedule[1], week[1]);
});
