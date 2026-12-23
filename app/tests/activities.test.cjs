const test = require("node:test");
const { Buffer } = require("node:buffer");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const load = require("./load.cjs");

const dates = load("utils/schoolDates.ts");
const agenda = load("data/agenda.ts", undefined, { "@/utils/schoolDates": dates });
const { dayEvents, calendarFile } = load("data/calendarExport.ts", undefined, {
    "./agenda": agenda, "@/utils/schoolDates": dates,
});

test("calendar prefers the confirmed seat and timetable duration, and skips other options", () => {
    const date = new Date(2030, 2, 31, 8, 30);
    const group = [{ day: date.getDay(), hours: [
        { startTime: "08:30", endTime: "09:15", subjects: [{ _id: "it" }] },
        { startTime: "09:15", endTime: "10:00", subjects: ["it"] },
        { startTime: "11:00", endTime: "10:00", subjects: ["it"] },
    ] }];
    const exam = { kind: "exam", id: "exam", subjectid: "it", title: "Test", scheduled: true, booked: true, date };
    const items = [exam, { ...exam, id: "waiting", booked: false }, { ...exam, date: dates.addDays(date, 1) },
        { kind: "session", title: "Revision", id: "session", personal: { minutes: 20 }, date },
        { kind: "homework", title: "Math", id: "task", date }];
    const events = dayEvents(date, items, group, [{ _id: "it", name: "Italiano" }]);
    assert.deepEqual(Array.from(events, item => item.title), ["Test", "Revision", "Math", "Italiano"]);
    assert.equal(dates.timeKey(events[0].end), "09:15");
    assert.equal(events[0].suggested, false);
    assert.equal(dates.timeKey(events[1].end), "08:50");
    assert.equal(events[2].suggested, true);
    assert.equal(items[0].date, date);
});

test("calendar files round-trip instants and fold UTF-8 titles without adding fields or notes", () => {
    const item = { title: "èà🧭".repeat(36) + "\r\nATTENDEE:ignored,semi;slash\\",
        description: "PRIVATE", start: new Date("2026-03-29T00:55:00Z"), end: new Date("2026-03-29T01:10:00Z") };
    const result = calendarFile(item, "a".repeat(64));
    assert.match(result, /DTSTART:20260329T005500Z\r\nDTEND:20260329T011000Z/);
    assert.doesNotMatch(result, /PRIVATE.*PRIVATE|\r\nATTENDEE|DESCRIPTION|�/);
    assert.equal(result.split("PRIVATE").length, 2);
    assert.ok(result.split("\r\n").every(line => Buffer.byteLength(line) <= 75));
    const flat = result.replace(/\r\n /g, "");
    assert.ok(flat.includes("èà🧭".repeat(36) + "\\nATTENDEE:ignored\\,semi\\;slash\\\\"));
    assert.throws(() => calendarFile(item, "untrusted\r\nBEGIN:VEVENT"));
    assert.throws(() => calendarFile({ ...item, end: item.start }, "a".repeat(64)));
});

test("native shortcuts match both manifests and reject arbitrary destinations", () => {
    const { shortcutIds, destination } = load("data/shortcuts.ts");
    for (const locale of ["en", "it"]) {
        const manifest = require("../public/manifest-" + locale + ".json");
        assert.deepEqual(manifest.shortcuts.map(item => item.url), Array.from(shortcutIds, destination));
    }
    assert.equal(destination("https://example.test"), null);
    assert.equal(destination("registry"), "/registry");
});

test("a push click is restricted to the register even with a supplied URL", async () => {
    const handlers = {};
    let display;
    let opened;
    const self = {
        addEventListener: (key, handler) => { handlers[key] = handler; },
        registration: { showNotification: async (title, options) => { display = { title, ...options }; } },
        clients: { matchAll: async () => [], openWindow: async path => { opened = path; } },
    };
    runInNewContext(readFileSync(require.resolve("../public/service-worker.js"), "utf8"), { self, URL });
    let job;
    const waitUntil = task => { job = task; };
    handlers.push({ data: { json: () => ({ data: { screen: "other" }, body: "Ignore" }) }, waitUntil });
    assert.equal(display, undefined);
    const message = { title: "Untrusted", data: { screen: "registry", url: "https://example.test" }, body: "New" };
    handlers.push({ data: { json: () => message }, waitUntil });
    await job;
    assert.equal(display.title, "School Manager");
    assert.equal(display.data.url, undefined);
    handlers.notificationclick({ notification: { data: message.data, close: () => {} }, waitUntil });
    await job;
    assert.equal(opened, "/registry");
});
