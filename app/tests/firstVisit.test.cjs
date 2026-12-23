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

test("the public root has one entry and every editor has a localized title", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const app = path.resolve(__dirname, "../app");
    const pages = fs.readdirSync(app, { recursive: true }).map(name => name.split(path.sep).join("/"));
    const roots = pages.filter(file => file.split("/").filter(part => !part.startsWith("(")).join("/") === "index.tsx");
    assert.deepEqual(roots, ["index.tsx"]);
    assert.ok(pages.includes("+not-found.tsx"));

    const editors = pages.filter(file => file.startsWith("modal/") && file.endsWith("/[action].tsx"));
    assert.ok(editors.length);
    for (const language of ["en", "it"]) {
        const labels = require("../locales/" + language + ".json");
        for (const file of editors) {
            const name = file.split("/")[1];
            assert.ok(labels.modal[name]?.stack?.title, language + " " + name);
        }
    }
});
