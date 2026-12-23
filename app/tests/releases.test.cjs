const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const policy = load("data/releasePolicy.ts");
const { announcement, mayAnnounce } = policy;
const draft = require("../data/releaseDraft.json");
const published = require("../data/publishedReleases.json");
const icons = require("../data/releaseIcons.json");
const first = load("data/firstVisit.ts");
const adapters = {
    "./buildInfo": { buildInfo: { ...draft, channel: "development" } },
    "./firstVisit": first,
    "./releasePolicy": policy,
    "./publishedReleases.json": published,
    "./releaseDraft.json": draft,
};
const release = identity => ({
    identity, version: identity, channel: "stable", highlights: ["a", "b", "c"], details: ["a", "b", "c", "d"],
});

test("fresh users see only onboarding and returning users acknowledge after dismissal", async () => {
    const store = new Map();
    const history = load("data/releaseHistory.ts", store, adapters);
    assert.equal(await history.pendingAnnouncement(false), null);
    assert.equal((await history.pendingAnnouncement(true)).release.identity, draft.identity);
    assert.equal(store.size, 0);
    store.set(first.introductionKey, "yes");
    assert.equal((await history.pendingAnnouncement(false)).release.highlights.length, 3);
    await history.acknowledgeRelease();
    assert.equal(await history.pendingAnnouncement(true), null);
    const rebuilt = load("data/releaseHistory.ts", store, {
        ...adapters, "./buildInfo": { buildInfo: { ...draft, number: 12, revision: "later", delivery: "b" } },
    });
    assert.equal(await rebuilt.pendingAnnouncement(true), null);
    assert.equal(rebuilt.releaseHistory.length, published.length + 1);
});

test("skipped releases use a bounded summary and exclude development changes from stable", () => {
    const current = release("2.0.0");
    const previous = release("1.0.0");
    const skipped = { ...release("1.5.0"), highlights: ["a", "e"], details: ["a", "e"] };
    const archive = [current, { ...release("1.8.0"), channel: "development", highlights: ["dev"] }, skipped, previous];
    const result = announcement(archive, current.identity, previous.identity, true);
    assert.equal(result.skipped, true);
    assert.deepEqual([...result.release.highlights], ["a", "b", "e"]);
    assert.equal(announcement(archive, previous.identity, current.identity, true), null);
    assert.equal(announcement(archive, "unknown", null, true), null);
    assert.equal(announcement([{ ...current, highlights: [] }], current.identity, null, true), null);
    assert.equal(announcement([{ ...current, details: [] }], current.identity, null, true), null);
    assert.equal(announcement(archive, current.identity, current.identity, true), null);
    assert.equal(announcement(archive, current.identity, null, false), null);
});

test("an explicit OTA note identity announces once independently of its runtime version", () => {
    const base = release("2.0.0");
    const ota = { ...base, identity: "2.0.0.calendar" };
    assert.equal(announcement([ota, base], ota.identity, base.identity, true).release.version, base.version);
    assert.equal(announcement([ota, base], ota.identity, ota.identity, true), null);
    assert.equal(mayAnnounce("/home", true, true, false), true);
    assert.equal(mayAnnounce("/modal/schedule/edit", true, true, false), false);
    assert.equal(mayAnnounce("/home", false, true, false), false);
    assert.equal(mayAnnounce("/home", true, false, false), false);
    assert.equal(mayAnnounce("/home", true, true, true), false);
});

test("storage failure never traps the visitor or repeats the announcement during the same session", async () => {
    const fail = async () => { throw new Error("quota"); };
    const history = load("data/releaseHistory.ts", new Map(), {
        ...adapters, "@react-native-async-storage/async-storage": { multiGet: fail, setItem: fail },
    });
    assert.equal(await history.pendingAnnouncement(true), null);
    await assert.rejects(history.acknowledgeRelease(), /quota/);
    assert.equal(await history.pendingAnnouncement(true), null);
});

test("public summaries have translated icons and full notes with a unique address", () => {
    const entries = [draft, ...published];
    assert.equal(new Set(entries.map(entry => entry.identity || entry.version)).size, entries.length);
    for (const entry of entries) {
        assert.ok(entry.highlights.length > 0 && entry.highlights.length <= 3);
        assert.equal(new Set(entry.highlights).size, entry.highlights.length);
        for (const key of [...entry.highlights, ...entry.details]) {
            assert.ok(icons[key], key);
            for (const locale of ["en", "it"]) {
                const row = require("../locales/" + locale + ".json").releaseNotes[key];
                assert.ok(row?.title && row?.description, key);
            }
        }
    }
});
