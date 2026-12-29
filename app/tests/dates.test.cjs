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

test("standard periods copy times, not subjects, and allow distinct hours on different days", () => {
    const periods = load("utils/periods.ts");
    const plan = load("data/weekPlan.ts", new Map(), { "@/utils/periods": periods });
    const first = plan.newPeriod([]);
    assert.equal(first.startTime, "08:00");
    assert.equal(plan.newPeriod([first]).startTime, "09:00");
    const monday = { ...first, startTime: "08:00:00", endTime: "09:00:00", subjects: ["art"] };
    const week = [{ day: 1, hours: [monday] }, { day: 4, hours: [{ ...first, subjects: ["design"] }] }];
    const copied = plan.readPeriods(week);
    assert.deepEqual(JSON.parse(JSON.stringify(copied)), [{ startTime: "08:00", endTime: "09:00", days: [1, 4] }]);
    assert.equal(plan.templateProblem(copied), null);
    const later = { startTime: "08:30", endTime: "09:30", days: [0] };
    assert.equal(plan.templateProblem([...copied, later]), null);
    assert.equal(plan.templateProblem([first, { ...later, days: [1] }]), "overlap");
    assert.equal(plan.templateProblem([first, first]), "duplicate");
    assert.equal(plan.templateProblem([{ ...first, days: [] }]), "chooseDays");
    assert.equal(plan.templateProblem([{ ...first, days: [7] }]), "chooseDays");
    assert.equal(plan.templateProblem([{ ...first, startTime: "24:00" }]), "invalidTime");
    assert.equal(plan.templateProblem([{ ...first, startTime: "07:61" }]), "invalidTime");
    assert.equal(plan.templateProblem(Array.from({ length: 41 }, (_, i) => ({
        days: [2], startTime: "10:" + String(i).padStart(2, "0"), endTime: "10:" + String(i + 1).padStart(2, "0"),
    }))), "tooMany");
    assert.equal(plan.occupied(week, 1, later), monday);
    assert.equal(plan.occupied(week, 0, later), undefined);
    assert.equal(periods.familiarTimes([], 1, copied)[0].startTime, "08:00");
    assert.equal(periods.familiarTimes([], 2, copied).length, 0);
    assert.equal(periods.familiarTimes(week, 1, copied).length, 0);
});

test("publish selected subjects together, keep existing lessons and reject stale edits", () => {
    const plan = load("data/weekPlan.ts", new Map(), { "@/utils/periods": load("utils/periods.ts") });
    const row = plan.newPeriod([]);
    const monday = plan.slotKey(1, row);
    const tuesday = plan.slotKey(2, row);
    const original = [{ day: 2, hours: [{ startTime: "09:00", endTime: "10:00", subjects: ["maths"] }] }];
    const subjects = ["art", "maths"];
    const first = plan.assign({}, monday, "art");
    const other = plan.assign(first, monday, "maths");
    assert.equal(first[monday], "art");
    assert.equal(other[monday], "maths");
    assert.deepEqual(Object.keys(plan.assign(other, monday, "maths")), []);
    const chosen = plan.assign(first, tuesday, "art");
    const saved = plan.planWeek(original, [row], chosen, subjects);
    assert.deepEqual(Array.from(saved.schedule[0].hours, period => period.subjects[0]), ["art", "maths"]);
    assert.equal(saved.schedule[1].day, 1);
    assert.equal(original.length, 1);
    assert.equal(original[0].hours.length, 1);
    assert.equal(plan.planWeek(saved.schedule, [row], first, subjects).error, "changed");
    assert.equal(plan.planWeek([], [row], chosen, ["maths"]).error, "changed");
    assert.equal(plan.planWeek([], [], chosen, subjects).error, "changed");
    assert.equal(plan.planWeek([], [row, row], chosen, subjects).error, "duplicate");
    assert.equal(plan.planWeek(saved.schedule, [], {}, subjects).schedule, saved.schedule);
});

test("the roster visits each slot once and the collapsed calendar reads only visible seats", () => {
    const seats = load("data/examSeats.ts");
    const { seatCount, seatCards, bookingDays } = load("data/seatCalendar.ts", new Map(), {
        "./examSeats": seats, "@/utils/schoolDates": load("utils/schoolDates.ts"),
    });
    const start = Date.UTC(2031, 0, 1, 8);
    let reads = 0;
    const dates = Array.from({ length: 150 }, (_, index) => ({
        day: new Date(start + ((index * 71) % 150) * 86400000).toISOString(),
        get students() { reads++; return ["a" + index, "b" + index]; },
        availability: 300,
    }));
    const assignments = seats.assignedSlots(dates);
    assert.equal(assignments.size, 300);
    assert.equal(assignments.get("a149"), dates[149]);
    assert.equal(reads, 150);
    assert.equal(seats.assignedSlots([{ students: [1, 1, "self"] }]).size, 1);
    assert.equal(seats.assignedSlots([dates[0], { students: ["b0"] }]).get("b0"), dates[0]);

    const full = { ...dates[0], students: Array(300).fill(1) };
    Object.defineProperty(full.students, 8, { get() { throw new Error("Read a hidden seat"); } });
    assert.equal(seatCount(full), 300);
    assert.deepEqual([...seatCards(full, "self", 8)], Array(8).fill("taken"));
    assert.equal(seatCount({ ...dates[0], availability: -1 }), 3);
    assert.equal(seatCards(dates[0], "b0", 8).length, 8);

    const broken = { ...dates[0], day: "bad" };
    const agenda = bookingDays([dates[1], broken, dates[0]], start - 1);
    assert.equal(agenda.first.slots[0], dates[0]);
    const choices = seats.slotOptions(dates.map(slot => slot.day), "it");
    assert.equal(choices.length, 150);
    assert.equal(choices[99].value, dates[99].day);
    assert.equal(choices[99].title, seats.slotTime(dates[99].day, "it"));
    assert.equal(seats.slotOptions([], "en").length, 0);
});

test("booking days use local dates, keep multiple times, and distinguish full, open and reserved days", () => {
    const slots = load("data/examSeats.ts");
    const { bookingDays, seatCards } = load("data/seatCalendar.ts", new Map(), {
        "./examSeats": slots, "@/utils/schoolDates": load("utils/schoolDates.ts"),
    });
    const original = process.env.TZ;
    try {
        process.env.TZ = "Europe/Rome";
        const now = Date.parse("2030-10-12T12:00Z");
        const earlier = { day: "2030-10-12T07:00Z", availability: 5, students: [] };
        const full = { day: "2030-10-12T22:30Z", availability: 2, students: ["pupil", 1] };
        const open = { day: "2030-10-13T10:00Z", availability: 1, students: [] };
        const mine = { day: "2030-10-15T10:00Z", availability: -1, students: ["mine", "other"] };
        const order = [mine, open, full, earlier, { ...earlier, day: "bad" }];
        const student = bookingDays(order, now, "mine");
        assert.deepEqual(Array.from(student.days, day => day.key), ["2030-10-13", "2030-10-15"]);
        assert.deepEqual(Array.from(student.days[0].slots), [full, open]);
        assert.equal(student.days[0].status, "open");
        assert.equal(student.first.status, "mine");
        assert.equal(bookingDays([mine, full], now, "another").first.status, "open");
        assert.equal(bookingDays([full], now, "another").first.status, "full");
        assert.equal(bookingDays([earlier], now, "another").first, undefined);
        assert.equal(bookingDays([mine], now + 7 * 86400000, "mine").first.status, "mine");
        const teacher = bookingDays(order, now);
        assert.equal(teacher.days.length, 3);
        assert.equal(teacher.first.key, "2030-10-13");
        assert.equal(bookingDays([earlier], now).first.key, "2030-10-12");
        assert.deepEqual(Array.from(seatCards(mine, "mine")), ["mine", "taken", "free"]);
        assert.deepEqual(Array.from(seatCards(full, "other")), ["taken", "taken"]);
        assert.deepEqual(Array.from(seatCards(open, "other")), ["free"]);
        assert.equal(seatCards(full)[0].member, "pupil");
        assert.equal(seatCards({ ...open, availability: 900 }).length, 300);
        assert.equal(order[0], mine);
    } finally {
        if (original === undefined) delete process.env.TZ;
        else process.env.TZ = original;
    }
});
