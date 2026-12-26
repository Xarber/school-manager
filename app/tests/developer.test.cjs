const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

test("three quick taps reveal tools only in Profile, including technical routes", () => {
    let now = 15_000;
    const session = load("data/developerMode.ts").makeDeveloperSession(() => now);
    const events = [];
    const stop = session.subscribe(() => events.push(session.current()));
    session.tap();
    session.tap();
    now += 2_000;
    session.tap();
    assert.equal(session.current(), false);
    session.tap();
    session.tap();
    session.navigate("/profile/settings/technical");
    assert.equal(session.current(), true);
    session.navigate("/home");
    assert.equal(session.current(), false);
    session.tap();
    session.tap();
    session.navigate("/calendar");
    session.tap();
    assert.equal(session.current(), false);
    stop();
    assert.deepEqual(events, [true, false]);
});

test("inactivity cannot be extended by a second background event or a suspended timer", () => {
    let now = 0;
    const session = load("data/developerMode.ts").makeDeveloperSession(() => now);
    session.tap();
    session.tap();
    session.tap();
    session.foreground(false);
    now = 29999;
    session.foreground(true);
    assert.ok(session.current());
    session.foreground(false);
    now += 20_000;
    session.foreground(false);
    now += 10_000;
    session.foreground(true);
    assert.equal(session.current(), false);
});

test("the diagnostic buffer is anonymous, bounded, and cleared on exit", () => {
    const developer = load("data/developerMode.ts").makeDeveloperSession();
    const diagnostics = load("data/diagnostics.ts", new Map(), { "./developerMode": { developer } });
    const target = new URL("https://secret.test/api/classes/synthetic-person?secret=private");
    assert.equal(diagnostics.trackRequest(target), undefined);
    developer.tap();
    developer.tap();
    developer.tap();
    for (let i = 0; i < 55; i++) diagnostics.trackRequest(target, "GET")(200);
    const late = diagnostics.trackRequest(target, "POST");
    assert.equal(diagnostics.recentRequests().length, 50);
    assert.doesNotMatch(JSON.stringify(diagnostics.recentRequests()), /secret|person|private/);
    developer.close();
    developer.tap();
    developer.tap();
    developer.tap();
    late(403);
    assert.equal(diagnostics.recentRequests().length, 0);
});

test("development and stable notes use separate published ancestors, excluding unrelated tags", () => {
    const { baseline, safe } = require("../scripts/ci/release-history");
    const fixtures = [
        { commit: "parallel", channel: "stable" },
        { commit: "beta", channel: "beta" },
        { tagCommit: "other", commit: "binary", channel: "stable" },
    ];
    const related = from => from !== "parallel";
    assert.equal(baseline("current", "stable", fixtures, related), "binary");
    assert.equal(baseline("current", "beta", fixtures, related), "beta");
    assert.equal(baseline("current", "development", fixtures, related), null);
    assert.equal(safe("secret=sample"), "");
    assert.equal(safe("student@example.test"), "");
    assert.equal(safe("fix: restore the calendar"), "fix: restore the calendar");
});

test("expiry removes the whole developer stack without skipping public settings", () => {
    const { developerBackDepth } = load("data/developerMode.ts");
    const page = page => ({ name: "settings/[page]", params: { page } });
    const profile = { name: "index" };
    const settings = [profile, page("all"), page("developer")];
    assert.equal(developerBackDepth(settings, 2), 1);
    for (const screen of ["technical", "technical-1.1.0", "ideas", "servers", "screenshots"]) {
        assert.equal(developerBackDepth([...settings, page(screen)], 3), 2);
    }
    assert.equal(developerBackDepth([page("technical")], 0), 0);
    assert.equal(developerBackDepth([profile, page("ideas")], 1), 0);
    assert.equal(developerBackDepth([page("all"), page("changelog"), page("technical")], 2), 1);
    assert.equal(developerBackDepth([profile, page("all"), { name: "other" }, page("servers")], 3), 0);
});
