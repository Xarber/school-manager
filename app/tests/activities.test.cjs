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

test("native month controls keep the localized date, voice actions, swipes and selection in sync", async t => {
    const React = require("react");
    const mount = require("./render.cjs");
    const calendar = load("data/monthGrid.ts", undefined, {
        "@/utils/schoolDates": dates, "@/data/agenda": load("data/agenda.ts", undefined, { "@/utils/schoolDates": dates }),
    });
    let theme = { type: "light", link: "#135bb6" };
    let locale = "en";
    let size = 1;
    let cursor = new Date(2030, 2, 31, 8, 30);
    let calendarId = 0;
    let drawn = 0;
    let swipe, adjust, layout;
    const offsets = [];
    const changes = [];
    const items = [{ date: new Date(2030, 3, 4), kind: "homework", title: "Not for the whole class" }];
    const modules = {
        react: React, "react/jsx-runtime": require("react/jsx-runtime"),
        "@/constants/i18n": { t: key => key.split(".").reduce((o, name) => o[name], require("../locales/" + locale + ".json")) },
        "@/constants/LanguageContext": { useLanguage: () => ({ locale }) },
        "@/constants/useThemes": { useTheme: () => theme },
        "@/utils/schoolDates": dates,
        "@/data/monthGrid": { ...calendar, calendarDays: (...args) => { drawn++; return calendar.calendarDays(...args); } },
        "@expo/vector-icons": { Ionicons: ({ name, color }) => React.createElement("span", { title: color }, name) },
        "react-native": {
            PanResponder: { create: actions => { swipe = actions; return { panHandlers: {} }; } },
            StyleSheet: { create: obj => obj }, useWindowDimensions: () => ({ fontScale: size }),
            ScrollView: ({ children, ref }) => {
                React.useImperativeHandle(ref, () => ({ scrollTo: options => offsets.push(options) }));
                return children;
            },
            Text: ({ onAccessibilityAction, children }) => {
                if (onAccessibilityAction) adjust = actionName => onAccessibilityAction({ nativeEvent: { actionName } });
                return children;
            },
            View: ({ children, onLayout }) => {
                if (onLayout) layout = width => onLayout({ nativeEvent: { layout: { width } } });
                return React.createElement("div", null, children);
            },
            Pressable: ({ children, onPress, accessibilityLabel, accessibilityState }) => React.createElement("button",
                { onClick: onPress, "aria-label": accessibilityLabel, "aria-pressed": accessibilityState?.selected }, children),
        },
    };
    const { default: MonthGrid } = load("components/MonthGrid.tsx", undefined, {
        ...modules, "./useMonthMarks": load("components/useMonthMarks.ts", undefined, modules),
    });
    const view = await mount(t, () => null, () => React.createElement(MonthGrid, {
        day: cursor, items, calendarId,
        select: day => { cursor = day; changes.push(dates.dayKey(day)); },
        changeMonth: month => changes.push(month),
    }));
    const button = name => document.querySelector('button[aria-label="' + name + '"]');
    const chosen = () => document.querySelector('[aria-pressed="true"]');
    for (const link of ["#135bb6", "#acc6e5"]) {
        theme = { ...theme, link };
        await view.render();
        const icons = Array.from(document.querySelectorAll("span"), element => [element.textContent, element.title]);
        assert.deepEqual(icons, [["chevron-back", link], ["chevron-forward", link]]);
    }
    assert.equal(drawn, 1);
    assert.equal(chosen().textContent, "31");
    await view.act(() => button("Next month").click());
    await view.act(() => button("Wednesday, April 3, 2030").click());
    await view.render();
    assert.deepEqual(changes, ["2030-04", "2030-04-03"]);
    assert.equal(dates.timeKey(cursor), "08:30");
    assert.equal(chosen().textContent, "3");
    assert.equal(drawn, 2);
    assert.equal(button("Thursday, April 4, 2030, Homework").textContent, "4");
    assert.doesNotMatch(document.body.innerHTML, /Not for the whole class|You have no entries/);

    await view.act(() => adjust("decrement"));
    assert.equal(changes.at(-1), "2030-03");
    const capture = (dx, dy, numberActiveTouches) => swipe.onMoveShouldSetPanResponderCapture(null, { dx, dy, numberActiveTouches });
    assert.equal(capture(23, 100, 1), false);
    assert.equal(capture(23, 0, 2), false);
    assert.equal(capture(23, 0, 1), true);
    await view.act(() => swipe.onPanResponderRelease(null, { dx: -37, dy: 2 }));
    assert.equal(changes.at(-1), "2030-03");
    await view.act(() => swipe.onPanResponderRelease(null, { dx: -90, dy: 2 }));
    assert.equal(changes.at(-1), "2030-04");
    await view.act(() => adjust("increment"));
    assert.equal(changes.at(-1), "2030-05");
    await view.act(() => button("Previous month").click());
    assert.equal(chosen().textContent, "3");

    calendarId++;
    locale = "it";
    cursor = new Date(2030, 2, 31, 8, 30);
    size = 2;
    await view.render();
    await view.act(() => layout(280));
    assert.ok(button("Mese precedente"));
    assert.ok(button("Mese successivo"));
    assert.match(document.body.textContent, /Scorri di lato/);
    assert.ok(offsets.at(-1).x > 0);
    assert.match(chosen().getAttribute("aria-label"), /^domenica 31 marzo 2030$/);
    await view.act(() => layout(700));
    assert.doesNotMatch(document.body.textContent, /Scorri di lato/);
});

async function calendar(t, OS, Version = 36) {
    const React = require("react");
    const mount = require("./render.cjs");
    const start = new Date(2030, 2, 31, 8, 30);
    const item = { key: "exam-123", title: "Geometry", start, end: new Date(2030, 2, 31, 9) };
    const screen = { items: [item], files: [], editors: [], requests: 0, action: "done" };
    const { default: CalendarExport } = load("components/CalendarExport.tsx", undefined, {
        react: React, "react/jsx-runtime": require("react/jsx-runtime"),
        "react-native": { Platform: { OS, Version } },
        "expo-crypto": { CryptoDigestAlgorithm: { SHA256: "SHA256" }, digestStringAsync: async () => "a".repeat(64) },
        "expo-calendar": { requestCalendarPermissions: async () => {
            screen.requests++;
            return { granted: false };
        } },
        "expo-calendar/legacy": { createEventInCalendarAsync: async event => {
            screen.editors.push(event);
            if (!screen.action) throw new Error("Missing editor");
            return { action: screen.action };
        } },
        "./SchoolControls": { Note: ({ children }) => React.createElement("p", null, children) },
        "./OptionList": {
            Disclosure: ({ children }) => children,
            OptionLine: ({ title, onPress, disabled }) => React.createElement("button", { onClick: onPress, disabled }, title),
        },
        "@/data/calendarExport": { calendarFile }, "@/utils/schoolDates": dates,
        "@/constants/i18n": { t: key => key },
        "@/utils/files": { exportFile: async (bytes, type, name) => {
            if (screen.fail) throw new Error("Unavailable");
            screen.files.push({ type, name, text: Buffer.from(bytes).toString() });
        } },
    }, { TextEncoder });
    const view = await mount(t, () => screen, () => React.createElement(CalendarExport, { items: screen.items }));
    return {
        ...view, screen, item, text: () => document.body.textContent,
        press: (index = 0) => view.act(() => document.querySelectorAll("button")[index].click()),
    };
}

test("an Android handoff offers the current event without reporting a save or exporting stale data", async t => {
    const { screen, item, press, text, render } = await calendar(t, "android");
    assert.doesNotMatch(text(), /share/);
    await press();
    assert.equal(screen.requests, 0);
    assert.equal(screen.editors.length, 1);
    assert.match(text(), /calendarExport.share/);
    assert.doesNotMatch(text(), /saved/);
    screen.items = [{ ...item, start: item.end }];
    await render();
    assert.doesNotMatch(text(), /share/);
    screen.items = [{ ...item, title: "Updated" }];
    await render();
    screen.fail = true;
    await press(1);
    assert.match(text(), /fileError.*share/);
    screen.fail = false;
    await press(1);
    assert.equal(screen.files.length, 1);
    assert.match(screen.files[0].text, /SUMMARY:Updated/);
    assert.doesNotMatch(screen.files[0].text, /Geometry|exam-123/);
    assert.equal(screen.files[0].type, "text/calendar");
    assert.equal(screen.files[0].name, "School-Manager-2030-03-31.ics");
    assert.doesNotMatch(text(), /fileError|share|saved/);
});

test("iOS distinguishes a cancelled calendar editor, a save and an unavailable editor", async t => {
    const { screen, press, text } = await calendar(t, "ios", "17.2");
    screen.action = "canceled";
    await press();
    assert.doesNotMatch(text(), /saved|share/);
    screen.action = "saved";
    await press();
    assert.match(text(), /calendarExport.saved/);
    assert.doesNotMatch(text(), /share/);
    screen.action = null;
    await press();
    assert.match(text(), /calendarExport.error.*share/);
    assert.equal(screen.requests, 0);
});

test("a denied calendar permission on older iOS leaves a file option", async t => {
    const { screen, press, text } = await calendar(t, "ios", "16.6");
    await press();
    assert.match(text(), /denied.*share/);
    await press(1);
    assert.equal(screen.requests, 1);
    assert.equal(screen.editors.length, 0);
    assert.equal(screen.files.length, 1);
});

test("web calendar download retries in place without asking for calendar access", async t => {
    const { screen, press, text } = await calendar(t, "web");
    screen.fail = true;
    await press();
    assert.match(text(), /fileError/);
    assert.doesNotMatch(text(), /share/);
    screen.fail = false;
    await press();
    assert.equal(screen.files[0].type, "text/calendar;charset=utf-8");
    assert.equal(screen.editors.length, 0);
    assert.equal(screen.requests, 0);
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

test("a teacher sees every exam time, a student sees the next choice and exports only a reservation", () => {
    const morning = new Date(2030, 3, 10, 9);
    const late = new Date(2030, 3, 10, 11);
    const afternoon = new Date(2030, 3, 10, 13);
    const slots = [afternoon, morning, late].map(day => ({
        day: day.toISOString(), availability: 1, students: day === late ? [1] : [],
    }));
    const group = {
        classid: "all", member: "learner", teacher: false,
        subjects: [{ _id: "art", name: "Art", lessons: ["test"], homework: [] }],
        lessons: [{ _id: "test", title: "Baroque", isExam: true, scheduled: true, date: "2030-04-04", time: "09:00" }],
        homework: [], completed: [], personal: [],
        schedules: { test: { allowed: true, lock: false, dates: slots } },
    };
    const now = new Date(2030, 3, 10, 10).getTime();
    const [option] = agenda.assembleAgenda(group, now);
    assert.equal(option.date.getTime(), afternoon.getTime());
    assert.equal(option.openSeat, true);
    assert.equal(dayEvents(morning, [option], [], group.subjects).length, 0);
    group.schedules.test.allowed = false;
    assert.equal(agenda.assembleAgenda(group, now)[0].openSeat, false);
    slots[2].students = ["learner"];
    const [booked] = agenda.assembleAgenda(group, now);
    assert.equal(booked.booked, true);
    assert.equal(booked.date.getTime(), late.getTime());
    assert.equal(dayEvents(morning, [booked], [], group.subjects).length, 1);
    const teaching = agenda.assembleAgenda({ ...group, teacher: true, member: "teacher" }, now);
    assert.equal(teaching.length, 1);
    assert.equal(teaching[0].date.getTime(), late.getTime());
    const all = agenda.calendarActivities(teaching);
    assert.deepEqual(Array.from(all, item => item.date.getHours()), [9, 11, 13]);
    const exported = dayEvents(morning, all, [], group.subjects);
    assert.equal(new Set(exported.map(item => item.key)).size, 3);
    assert.equal(slots[0].day, afternoon.toISOString());
});

test("school actions require a matching source, supported manifest and enabled owner", () => {
    const { schoolActions, actionRegistry, canOpenShortcut } = load("data/shortcuts.ts");
    for (const path of ["/", "/welcome", "/welcome/account/login", "/passkeys/add", "/passkeys/login", "/modal/edit"]) {
        assert.equal(canOpenShortcut(path), false);
    }
    assert.equal(canOpenShortcut("/registry"), true);
    assert.equal(schoolActions.resolve("launcher", "registry"), null);
    assert.equal(schoolActions.resolve("notification", "homework"), null);
    assert.equal(schoolActions.resolve("notification", "registry"), "/registry");
    for (const name of ["constructor", "__proto__", "https://school.test", "/registry?user=demo"]) {
        assert.equal(schoolActions.resolve("launcher", name), null);
    }
    const removed = actionRegistry(undefined, new Set(["agenda", "registry"]));
    assert.deepEqual(Array.from(removed.shortcuts, item => item.id), ["study", "search"]);
    assert.equal(removed.resolve("launcher", "calendar"), null);
    assert.equal(removed.resolve("notification", "registry"), null);
    for (const locale of ["en", "it"]) {
        const labels = require("../locales/" + locale + ".json");
        for (const { key } of schoolActions.shortcuts) {
            assert.equal(typeof key.split(".").reduce((o, name) => o?.[name], labels), "string");
        }
    }
    const sample = { apiVersion: 1, id: "test", permissions: ["launcher"], actions: [{ source: "launcher", id: "search" }] };
    for (const change of [{ apiVersion: 2 }, { permissions: [] }, { id: "" },
        { actions: [{ source: "launcher", id: "constructor" }] },
        { actions: [{ source: "notification", id: "search" }], permissions: ["notification"] }]) {
        assert.throws(() => actionRegistry([{ ...sample, ...change }]));
    }
    assert.throws(() => actionRegistry([sample, sample]));
    assert.throws(() => actionRegistry([sample, { ...sample, id: "another" }]));
    const separate = actionRegistry([sample]);
    sample.actions[0].id = "homework";
    assert.equal(separate.resolve("launcher", "search"), "/ai");
});
