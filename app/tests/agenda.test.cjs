const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const dates = load("utils/schoolDates.ts");
const { assembleAgenda, periodsOn, filterActivities, normalizeText } = load("data/agenda.ts", new Map(), {
    "@/utils/schoolDates": dates,
});

const subjects = [{ _id: "math", name: "Matematica", lessons: ["exam"], homework: [{ _id: "hw" }] }];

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
