const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const dates = load("utils/schoolDates.ts");
const { assembleAgenda, periodsOn, filterActivities, normalizeText, activitiesOn, registerWindow, examStartAt,
    calendarActivities, homeHighlights } = load("data/agenda.ts", new Map(), {
    "@/utils/schoolDates": dates,
});

const subjects = [{ _id: "math", name: "Matematica", lessons: ["exam"], homework: [{ _id: "hw" }] }];

test("the exam clock follows exact, repeated and out-of-order start times in both directions", () => {
    const early = { day: "2030-10-27T02:30:00+02:00", students: [], availability: 1 };
    const late = { ...early, day: "2030-10-27T02:30:00+01:00" };
    const a = Date.parse(early.day);
    const b = Date.parse(late.day);
    const schedules = {
        exam: { dates: [late, early], allowed: true },
        other: { dates: [late, { day: "unknown" }] },
    };
    const at = examStartAt(schedules);
    assert.equal(examStartAt({})(a), -Infinity);
    assert.equal(at(a - 1), -Infinity);
    assert.equal(at(a), a);
    assert.equal(at(b - 1), a);
    assert.equal(at(b), b);
    assert.equal(at(b + 1), b);
    assert.equal(at(a + 1), a);
    assert.equal(examStartAt({ exam: { dates: [late] } })(a), -Infinity);

    const source = {
        member: "me", subjects, schedules, completed: [], homework: [], personal: [],
        lessons: [{ _id: "exam", scheduled: true, isExam: true }],
    };
    for (const now of [a - 1, a, b - 1, b, b + 1]) {
        assert.deepEqual(assembleAgenda(source, at(now)), assembleAgenda(source, now));
    }
    assert.equal(assembleAgenda(source, at(a))[0].date.getTime(), b);
    assert.equal(assembleAgenda(source, at(b))[0].openSeat, false);
    assert.deepEqual(schedules.exam.dates, [late, early]);
});

test("a booked exam, homework and a personal reminder use the right day and subject without changing source records", () => {
    const now = new Date(2030, 0, 1, 8).getTime();
    const available = new Date(2030, 0, 15, 10, 30);
    const appointment = new Date(2030, 0, 15, 11);
    const homework = [{ _id: "hw", title: "Angles", dueDate: "2030-01-15 09:00" }, { _id: "broken", dueDate: "bad" }];
    const lesson = { _id: "exam", title: "Test", scheduled: true, isExam: true, date: "2030-01-01", time: "09:00" };
    const schedules = { exam: { allowed: true, dates: [
        { day: available.toISOString(), availability: 2, students: ["other"] },
        { day: appointment.toISOString(), availability: 1, students: ["me"] },
    ] } };
    const entry = { id: "p", classid: "one", subjectid: "math", title: "Review", date: new Date(2030, 0, 15, 10).toISOString(),
        category: "planner", kind: "homework", completed: false };
    const source = { member: "me", classid: "one", subjects, homework, completed: ["hw"], lessons: [lesson], schedules,
        personal: [entry, { ...entry, classid: "two" }, { ...entry, removed: true }, { ...entry, kind: "exercise" }] };
    const agenda = assembleAgenda(source, now);
    assert.deepEqual(Array.from(agenda, row => row.id), ["hw", "p", "exam"]);
    assert.ok(agenda.every(item => item.subject === "Matematica"));
    assert.equal(agenda[0].completed, true);
    assert.equal(agenda[2].booked, true);
    assert.equal(agenda[2].date.getTime(), appointment.getTime());
    // With no reservation, use the next available period. The original
    // lesson date is only a fallback for lessons without a timetable.
    const empty = { ...source, member: "new" };
    const choice = assembleAgenda(empty, now).find(row => row.id === "exam");
    assert.equal(choice.date.getTime(), available.getTime());
    assert.equal(choice.booked, false);
    assert.equal(choice.openSeat, true);
    assert.equal(assembleAgenda({ ...empty, schedules: {} }, now)[0].date.getDate(), 1);
    assert.equal(lesson.date, "2030-01-01");
    assert.equal(assembleAgenda({ ...source, homework: [{ ...homework[0], completed: false }] })[0].completed, false);
});

test("timetable entries stay on their local weekday, skip missing subjects and use clock order", () => {
    const hours = [
        { subjects: ["math", "other"], startTime: "10:00:00", endTime: "11:00" },
        { subjects, startTime: "09:00", endTime: "10:00" },
    ];
    const week = [{ day: 1, hours }];
    const periods = periodsOn("2026-12-21", week, subjects);
    assert.deepEqual(Array.from(periods, row => row.start), ["09:00", "10:00"]);
    assert.deepEqual([...periods[1].names], ["Matematica"]);
    assert.equal(periodsOn("2026-12-22", week, subjects).length, 0);
    assert.equal(periodsOn("invalid", week, subjects).length, 0);
});

test("agenda filtering respects the local day across New Year and accented search terms", () => {
    const now = new Date(2026, 11, 31, 23, 50);
    const entries = [-1, 0, 1, 6, 7].map(offset => ({
        title: "Séance de révision", description: "Geometry", date: dates.addDays(now, offset), subjectid: "a",
    }));
    const filter = { period: "all", query: "", subjectid: "", day: "2027-01-01" };
    const match = changes => filterActivities(entries, { ...filter, ...changes }, now);
    assert.equal(match({}).length, 5);
    assert.equal(match({ period: "today" }).length, 1);
    assert.equal(match({ period: "week" }).length, 3);
    assert.equal(match({ period: "date" })[0], entries[2]);
    assert.equal(match({ subjectid: "b" }).length, 0);
    assert.equal(match({ query: "revision GEOM" }).length, 5);
    assert.equal(match({ query: "23:50 nothing" }).length, 0);
    assert.equal(normalizeText("  CITTÀ "), "citta");
});

test("guest completion stays in the offline task, updates observers and refuses a shared ID", async () => {
    const storage = new Map();
    const local = load("data/localClass.ts", storage);
    const id = "oflclsid-assignment";
    const stores = { classData: { app: "class" }, homeworkData: { app: "homework" } };
    storage.set("class:" + local.localClassId, JSON.stringify({ _id: local.localClassId, homework: [id] }));
    const key = "homework:" + id;
    storage.set(key, JSON.stringify({ _id: id, title: "Test" }));
    const seen = [];
    const stop = local.watchLocalClass(changed => seen.push(changed));
    await local.setLocalHomeworkDone(stores, id, "", true);
    assert.equal(JSON.parse(storage.get(key)).completed, true);
    stop();
    await local.setLocalHomeworkDone(stores, id, "", false);
    await assert.rejects(local.setLocalHomeworkDone(stores, "shared", "", true));
    await assert.rejects(local.setLocalHomeworkDone(stores, "oflclsid-missing", "", true));
    assert.deepEqual(seen, [key]);
    assert.equal(storage.size, 2);
});

test("daily slices span the local calendar day even across clock changes", () => {
    for (const day of [new Date(2026, 2, 29, 13), new Date(2026, 9, 25, 13), new Date(2026, 11, 31)]) {
        const first = new Date(day).setHours(0, 0, 0, 0);
        const end = dates.addDays(new Date(first), 1).getTime();
        const stamps = [first - 1, first, first, first + 600000, end - 1, end, end + 1];
        const rows = Object.freeze(stamps.map((time, id) => ({ id, date: new Date(time) })));
        assert.equal(calendarActivities(rows), rows);
        assert.deepEqual(Array.from(activitiesOn(rows, day), item => item.id), [1, 2, 3, 4]);
        assert.equal(activitiesOn(rows, dates.addDays(day, 2)).length, 0);
        assert.equal(activitiesOn(rows, dates.addDays(day, -2)).length, 0);
        assert.deepEqual(Array.from(registerWindow(rows, day, 2), item => item.id), [1, 2]);
        assert.deepEqual(Array.from(registerWindow(rows, day, 10), item => item.id), [1, 2, 3, 4, 5, 6, 0]);
        assert.deepEqual(Array.from(registerWindow(rows, dates.addDays(day, 2), 3), item => item.id), [6, 5, 4]);
        const swapped = calendarActivities([...rows].reverse());
        assert.deepEqual(Array.from(swapped, item => item.date.getTime()), stamps);
    }
    assert.equal(registerWindow([], new Date(), 40).length, 0);
});

test("Home keeps counts but only highlights the nearest invitations, exams and overdue assignments", () => {
    const now = new Date(2030, 0, 4, 9);
    const task = (kind, id, offset, extra) => ({ id, kind, date: dates.addDays(now, offset), ...extra });
    const rows = [
        ...[6, 5, 4, 3, 2, 1, 0].map(n => task("homework", "task" + n, -n)),
        task("homework", "reviewed", -1, { completed: true }),
        task("exam", "earlier", -1, { openSeat: true }),
        ...[0, 1, 2, 3, 4, 5].map(n => task("exam", "exam" + n, n)),
        ...[1, 2, 3, 4].map(n => task("exam", "seat" + n, n, { openSeat: true })),
        task("lesson", "lesson", 5),
    ];
    const summary = homeHighlights(calendarActivities(rows), now.getTime());
    const ids = list => Array.from(list, item => item.id);
    assert.deepEqual(ids(summary.invitations), ["seat1", "seat2", "seat3"]);
    assert.equal(summary.inviteCount, 4);
    assert.deepEqual(ids(summary.exams), ["exam2", "exam3", "exam4"]);
    assert.deepEqual(ids(summary.overdue), ["task1", "task2", "task3"]);
    assert.equal(summary.lateCount, 6);
    assert.equal(summary.overdue[0], rows[5]);
    assert.equal(homeHighlights([], now.getTime()).inviteCount, 0);
});
