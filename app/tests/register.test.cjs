const assert = require("node:assert/strict");
const test = require("node:test");
const load = require("./load.cjs");
const { gradeGoal, gradeStats, parseScore, memberLabel } = load("data/register.ts");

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
