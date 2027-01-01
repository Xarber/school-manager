const assert = require("node:assert/strict");
const test = require("node:test");
const load = require("./load.cjs");
const { gradeGoal, gradeStats, parseScore, memberLabel, rosterMembers } = load("data/register.ts");

test("pending register writes contain one result or selected marks without class lists", () => {
    const { validGrade, validAttendance } = load("data/register.ts");
    const classid = "a".repeat(24);
    const subjectid = "b".repeat(24);
    const userid = "c".repeat(24);
    const gradeid = "d".repeat(24);
    const result = { classid, userid, subjectid, grade: 0, expectedMaximum: 10, type: "oral", title: "Light", description: "" };
    const named = { roster: [{ name: "Example" }] };
    assert.ok(validGrade(result));
    assert.ok(validGrade({ ...result, examid: gradeid }));
    assert.ok(validGrade({ ...result, homeworkid: gradeid }));
    assert.ok(validGrade({ ...result, gradeid, _revision: 2 }));
    for (const patch of [named, { grade: 11 }, { expectedMaximum: NaN }, { gradeid }, { type: "exam" }, { grade: -1 },
        { title: " " }, { description: "x".repeat(301) }, { userid: null }, { gradeid, _revision: 0 },
        { examid: "a" }, { examid: gradeid, homeworkid: gradeid }, { _revision: 1 }]) {
        assert.equal(validGrade({ ...result, ...patch }), false);
    }

    const record = { classid, date: "2027-01-19", marks: { [userid]: "present" } };
    assert.ok(validAttendance({ ...record, emptyOnly: true }));
    assert.ok(validAttendance({ ...record, _revision: 0 }));
    assert.equal(validAttendance(record), false);
    for (const patch of [named, { date: "2027-02-29" }, { marks: {} }, { marks: null }, { marks: [] }, { emptyOnly: true },
        { marks: { [userid]: "unknown" } }, { marks: { other: "late" } }, { _revision: -1 }, { classid: "" }]) {
        assert.equal(validAttendance({ ...record, _revision: 1, ...patch }), false);
    }
});

test("normalize known scales, keep zero grades and exclude missing or nonsensical marks", () => {
    const stats = gradeStats([{ grade: 9, maximum: 10 }, { grade: 60, maximum: 100 }, { grade: 0, maximum: 5 },
        { grade: null, maximum: 10 }, { grade: 7 }, { grade: 10, maximum: 0 }, { grade: 11, maximum: 10 }]);
    assert.equal(stats.average, 0.5);
    assert.equal(stats.count, 3);
    assert.equal(gradeStats([]).average, null);
    assert.equal(memberLabel({ name: "Test", surname: "Student", username: "test" }), "Test Student @test");
});

test("project one grade, two equal marks or a second score after a planned first mark", () => {
    const marks = [{ grade: 4, maximum: 10 }, { grade: 60, maximum: 100 }];
    const score = gradeGoal(marks, 7, 10, 8);
    assert.equal(score.single, null);
    assert.equal(score.pair, 9);
    assert.equal(score.second, 10);
    assert.equal(gradeGoal(marks, 7, 10, 7.99).second, null);
    assert.equal(gradeGoal(marks, 9, 10).pair, null);
    assert.equal(gradeGoal(marks, 3, 10).single, 0);
    assert.equal(gradeGoal(marks, 6.505, 10).single, 9.52);
    assert.equal(gradeGoal([], 7.1, 10).single, 7.1);
    assert.equal(gradeGoal(marks, 10, 10).second, undefined);
});

test("local grade input accepts decimal commas but never treats an empty field as zero", () => {
    assert.equal(parseScore("0"), 0);
    assert.equal(parseScore("8,5"), 8.5);
    for (const value of ["", " ", "e", "-1", "1.2.3", "Infinity", "0x12"]) assert.equal(parseScore(value), null);
    for (const [goal, maximum, first] of [[11,10], [-1,10], [NaN,10], [0,0], [8,10,11], [8,10,-1]]) {
        assert.equal(gradeGoal([], goal, maximum, first), null);
    }
});

test("slot moves keep the original immutable and never exceed capacity or bypass exclusions", () => {
    const { capacity, remainingSeats, assignSeat, slotTime } = load("data/examSeats.ts");
    assert.equal(capacity(""), -1);
    assert.equal(capacity(" 30 "), 30);
    assert.equal(capacity("300"), 300);
    for (const invalid of ["0", "301", "1.5", "-1", "3e2", "7x"]) assert.equal(capacity(invalid), null);
    const schedule = { exclude: ["c"], dates: [
        { day: "a", students: ["one"], availability: 1 }, { day: "b", students: ["two"], availability: -1 },
    ] };
    assert.equal(remainingSeats(schedule.dates[1]), Infinity);
    assert.equal(assignSeat(schedule, "two", "a"), null);
    assert.equal(assignSeat(schedule, "c", "b"), null);
    assert.equal(assignSeat(schedule, "one", "missing"), null);
    const moved = assignSeat(schedule, "one", "b");
    assert.equal(moved.dates[0].students.length, 0);
    assert.deepEqual([...moved.dates[1].students], ["two", "one"]);
    assert.equal(schedule.dates[0].students.length, 1);
    assert.equal(assignSeat(moved, "one", null).dates[1].students.length, 1);
    assert.match(slotTime("2030-01-02T10:00:00Z", "it"), /2030/);
});

test("class profiles expose only the current roster display fields and omit unresolved IDs", () => {
    const name = { _id: "a", name: "Alex", surname: "Example", username: "test" };
    const people = rosterMembers([
        { ...name, parentemail: ["family@example.test"], email: "private@example.test", role: "admin", priority: true },
        name, { _id: "legacy", name: "Teacher" }, "unknown", null, {},
    ]);
    assert.deepEqual(JSON.parse(JSON.stringify(people)), [name, { _id: "legacy", name: "Teacher", surname: "", username: "" }]);
    assert.equal(memberLabel(people[1]), "Teacher");
});
