const assert = require("node:assert/strict");
const test = require("node:test");
const { firstScreen } = require("./load.cjs")("data/firstVisit.ts");
const fresh = { entered: false, introduced: false };

test("only first-time web users see the landing page, then the welcome tour", () => {
    assert.equal(firstScreen(fresh, true, false), "landing");
    assert.equal(firstScreen({ ...fresh, entered: true }, true, false), "tour");
    assert.equal(firstScreen(fresh, false, false), "tour");
    assert.equal(firstScreen(fresh, false, false, "landing"), "tour");
});

test("returning visitors, migrated preferences and replays preserve completion", () => {
    const done = Object.freeze({ ...fresh, introduced: true });
    for (const web of [false, true]) {
        assert.equal(firstScreen(done, web, false), "home");
        assert.equal(firstScreen(fresh, web, true), "home");
        assert.equal(firstScreen(done, web, true, "tour"), "tour");
        assert.equal(firstScreen(done, web, true, "landing"), web ? "landing" : "home");
        assert.equal(firstScreen(done, web, true), "home");
    }
});
