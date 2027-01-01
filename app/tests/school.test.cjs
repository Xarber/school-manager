const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

test("Return submits the complete native address before the last keystroke has rendered", () => {
    const { SchoolEntry } = load("components/SchoolDirectory.tsx", new Map(), {
        react: { useState: initial => [initial, () => {}] },
        "react/jsx-runtime": require("react/jsx-runtime"),
        "react-native": { StyleSheet: { create: styles => styles } },
        "react-native-reanimated": {}, "@expo/vector-icons": {}, "@/components/Typography": {},
        "@/constants/useThemes": { useTheme: () => ({}) }, "@/constants/i18n": { t: key => key },
        "@/data/school": load("data/school.ts"), "./SchoolControls": { Field: "input", Section: "section" },
        "./Reveal": {},
    });
    const submissions = [];
    const form = SchoolEntry({ email: "alex@campus.exampl", send: value => submissions.push(value) });
    const [field] = form.type(form.props).props.children;
    assert.equal(field.props.value, undefined);
    assert.equal(field.props.defaultValue, "alex@campus.exampl");
    field.props.onSubmitEditing({ nativeEvent: { text: "invalid" } });
    field.props.onSubmitEditing({ nativeEvent: { text: "alex@campus.example" } });
    assert.deepEqual(submissions, ["alex@campus.example"]);
});

test("finding a school accepts a complete email without a preselected institution", () => {
    const { schoolAddress } = load("data/school.ts");
    assert.ok(schoolAddress(" Student+lab@Campus.School.Example "));
    for (const bad of ["student@localhost", "a@@school.example", "a@a..example", "a@-school.example",
        "student@school.example/route", "a@school.example:888", "student @example.org", "x".repeat(250) + "@school.example"]) {
        assert.equal(schoolAddress(bad), false, bad);
    }
});

test("school addresses match a single institutional domain and the QR never opens a URL", () => {
    const { schoolAddress, validSchoolCode } = load("data/school.ts");
    assert.ok(schoolAddress(" FIRST@School.Example  ", "school.example"));
    for (const address of ["@school.example", "first@school.example.attacker", "a@b@school.example", "a b@school.example"]) {
        assert.equal(schoolAddress(address, "school.example"), false);
    }
    assert.equal(validSchoolCode("A-b_1Z".repeat(4)), true);
    for (const code of ["", "a".repeat(23), "a".repeat(25), "https://school.example/join"]) {
        assert.equal(validSchoolCode(code), false);
    }
});

test("only typed school badge codes accept spaces without changing case or punctuation", () => {
    const { validSchoolCode, badgeInput, badgeGroups } = load("data/school.ts");
    const code = "A-b_1Z".repeat(4);
    const display = badgeGroups(code);
    assert.equal(display, "A-b_ 1ZA- b_1Z A-b_ 1ZA- b_1Z");
    assert.equal(validSchoolCode(display), false);
    assert.equal(validSchoolCode([code]), false);
    assert.equal(badgeGroups("not a badge"), "");
    assert.equal(badgeInput(display), code);
    assert.equal(badgeInput(" \t" + display.replaceAll(" ", "\r\n")), code);
    for (const other of [code + "x", code.slice(1), code.replace("-", "−"), code + "\u200f", "https://" + code]) {
        assert.equal(validSchoolCode(badgeInput(other)), false);
    }
});

test("the badge editor uses the submitted text and clears a used code before showing the result", async t => {
    const React = require("react");
    const mount = require("./render.cjs");
    const submissions = [];
    let field;
    let busy = false;
    const { default: BadgeCodeField } = load("components/BadgeCodeField.tsx", undefined, {
        react: React, "react/jsx-runtime": require("react/jsx-runtime"),
        "@/constants/i18n": { t: key => key },
        "@/data/school": load("data/school.ts"),
        "./Reveal": ({ children }) => children,
        "./SchoolControls": {
            Field: props => { field = props; return React.createElement("input"); },
            Action: ({ disabled, onPress }) => React.createElement("button", { disabled, onClick: onPress }),
            Note: ({ children }) => React.createElement("span", null, children),
        },
    });
    const view = await mount(t, () => null, () => React.createElement(BadgeCodeField,
        { busy, clear() {}, submit: value => submissions.push(value) }));
    const send = text => view.act(() => field.onSubmitEditing({ nativeEvent: { text } }));
    const code = "A-b_1Z".repeat(4);
    const original = document.querySelector("input");
    assert.equal(field.value, undefined);
    assert.equal(field.autoComplete, "off");
    await send("short");
    assert.ok(document.body.textContent.includes("school.invalidQR"));
    await view.act(() => field.onChangeText(code.slice(0, -1)));
    assert.ok(document.querySelector("button").disabled);
    await send(code);
    assert.deepEqual(submissions, [code]);
    assert.notEqual(document.querySelector("input"), original);
    assert.ok(document.querySelector("button").disabled);
    await view.act(() => field.onChangeText(code));
    await view.act(() => document.querySelector("button").click());
    assert.deepEqual(submissions, [code, code]);
    busy = true;
    await view.render();
    await send(code);
    assert.equal(submissions.length, 2);
});

test("school checks name only the verified member and use the same label for transfer review", () => {
    const { schoolPerson } = load("data/school.ts");
    const person = { name: "Alex", surname: "Chen", username: "alex", email: "private@school.example" };
    assert.equal(schoolPerson(person), "Alex Chen @alex");
    assert.equal(schoolPerson({ ...person, username: undefined }), "Alex Chen");
});

test("the visible message and school post prompts remain usable voice labels while typing", () => {
    for (const OS of ["web", "ios", "android"]) {
        const { draftLabel } = load("components/ChatIdentity.tsx", new Map(), {
            "react/jsx-runtime": require("react/jsx-runtime"),
            "react-native": { Platform: { OS }, StyleSheet: { create: styles => styles } },
            "@expo/vector-icons": {}, "react-native-reanimated": {},
            "@/components/Typography": {}, "@/constants/i18n": {}, "@/constants/useThemes": {}, "@/data/chat": {}, "./Loading": {},
        });
        for (const language of [require("../locales/en.json"), require("../locales/it.json")]) {
            for (const prompt of [language.chat.message, language.schoolPost.placeholder, language.schoolPost.classPlaceholder]) {
                const empty = draftLabel(prompt, "");
                assert.equal(empty.placeholder, prompt);
                assert.equal(empty.accessibilityLabel, OS === "ios" ? undefined : prompt);
                assert.equal(draftLabel(prompt, "@music.club ").accessibilityLabel, prompt);
            }
        }
    }
});

test("chat merges pages, local receipts and newer removals without reviving text", () => {
    const { mergeMessages } = load("data/chat.ts");
    const first = { id: "a", createdAt: 1, revision: 1, text: "First" };
    const second = { id: "b", createdAt: 2, revision: 1, text: "Second" };
    const receipt = mergeMessages([second], [second, first]);
    assert.deepEqual([...receipt], [second, first]);
    const removed = { id: "a", revision: 2, removed: true, createdAt: 1 };
    const moderated = mergeMessages(receipt, [removed]);
    assert.deepEqual([...mergeMessages(moderated, [first])], [second, removed]);
    assert.deepEqual([...receipt], [second, first]);
});

test("download utilities reject credentialed links and verify the bytes before export", async () => {
    const { webcrypto } = require("node:crypto");
    const actions = [];
    const { linkAddress, digestBytes, exportFile } = load("utils/files.ts", new Map(), {
        "react-native": { Platform: { OS: "android" } },
        "expo-crypto": { CryptoDigestAlgorithm: { SHA256: "SHA-256" },
            digest: (algorithm, bytes) => webcrypto.subtle.digest(algorithm, bytes), randomUUID: () => "uuid" },
        "expo-sharing": { isAvailableAsync: async () => true, shareAsync: async uri => {
            actions.push(uri);
            throw new Error("cancelled");
        } },
        "expo-file-system": { Paths: { cache: "cache" }, File: class {
            constructor(directory, name) { this.uri = directory + "/" + name; this.exists = true; }
            async write(data) { actions.push(data.length); }
            async delete() { actions.push("deleted"); }
        } },
        "@/constants/i18n": {}, "./useSchoolApi": {},
    });
    for (const link of ["javascript:alert(1)", "file:///secret", "unknown", "https://name:secret@school.test/"]) {
        assert.equal(linkAddress(link), null);
    }
    assert.equal(linkAddress("https://school.test/document/").hostname, "school.test");
    const data = new TextEncoder().encode("abc").buffer;
    assert.equal(await digestBytes(data), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    await assert.rejects(exportFile(data, "application/pdf", "../demo.pdf"), /cancelled/);
    assert.deepEqual(actions, [3, "cache/uuid-_demo.pdf", "deleted"]);
});

test("school panels follow the current membership and never grant membership through the office", () => {
    const { schoolPanel } = load("data/school.ts");
    const staff = { joined: true, staff: true };
    assert.equal(schoolPanel(staff), "events");
    assert.equal(schoolPanel(staff, "office"), "office");
    assert.equal(schoolPanel(staff, "badge"), "badge");
    assert.equal(schoolPanel({ joined: true, staff: false }, "badge"), "badge");
    assert.equal(schoolPanel(staff, "documents"), "documents");
    assert.equal(schoolPanel({ joined: true, staff: false }, "office"), "events");
    const office = { joined: false, staff: true };
    assert.equal(schoolPanel(office, "documents"), "office");
    assert.equal(schoolPanel(office, "join"), "join");
    assert.equal(schoolPanel(office, "badge"), "office");
    assert.equal(schoolPanel({ joined: false, staff: false }, "events"), "join");
    const suspended = { joined: false, suspended: true, staff: false };
    for (const screen of ["join", "events", "documents", "office", "badge"]) assert.equal(schoolPanel(suspended, screen), undefined);
});

test("a conversation groups only adjacent messages from the same person on one day", () => {
    const { grouped, sameDay } = load("data/chat.ts");
    const start = new Date(2026, 9, 12, 23, 58).getTime();
    const item = { createdAt: start, username: "aria", mine: false };
    const close = { ...item, createdAt: start + 45_000 };
    assert.ok(grouped(item, close));
    assert.ok(grouped({ ...item, mine: true }, { ...close, mine: true, username: "renamed" }));
    assert.ok(!sameDay(start, start + 120_000));
    for (const other of [undefined, { ...close, removed: true }, { ...close, mine: true },
        { ...close, username: "kai" }, { ...close, createdAt: start + 120_000 },
        { ...close, createdAt: start - 300_000 }]) assert.ok(!grouped(item, other));
    assert.ok(!grouped({ ...item, removed: true }, close));
    assert.ok(!grouped({ ...item, username: undefined }, close));
});

test("inbox search uses only current names and recency stays within a room kind", () => {
    const { inboxRows, initials, threadKey } = load("data/chat.ts");
    const rows = [
        { kind: "class", target: "a", title: "4B" },
        { kind: "school", target: "b", title: "Liceo" },
        { kind: "direct", target: "a", title: "@giulia.luna" },
    ];
    const activity = new Map([[threadKey(rows[2]), { lastMessage: 50, draft: "personal" }],
        ["class:gone", { lastMessage: 99, draft: "private" }]]);
    assert.deepEqual(Array.from(inboxRows(rows, activity, ""), row => row.kind), ["direct", "class", "school"]);
    assert.deepEqual([...inboxRows(rows, activity, " @GIULIA ")], [rows[2]]);
    assert.deepEqual([...inboxRows(rows, activity, "personal")], []);
    assert.equal(initials(rows[2].title), "GL");
    assert.equal(initials("Éva"), "É");
    assert.equal(initials(" @ "), "");
    assert.equal(initials("🌖 science lab"), "🌖L");
    assert.equal(rows[0].kind, "class");
});

test("chat refresh finds replies after page one without unbounded polling or reviving removed text", async () => {
    const { readMessages } = load("data/chat.ts");
    const first = { id: "1", createdAt: 12, revision: 1, text: "hello" };
    const removed = { id: "1", createdAt: 12, revision: 2, removed: true };
    const reply = { ...first, id: "2", createdAt: 24 };
    const pages = [
        { messages: [first], nextCursor: "1" },
        { messages: [reply], nextCursor: "2", slowPolling: true },
        { messages: [removed], nextCursor: "3" },
        { messages: [first], nextCursor: null },
    ];
    const requested = [];
    const read = async cursor => { requested.push(cursor); return pages[Number(cursor || 0)]; };
    const recent = await readMessages(read);
    assert.deepEqual(requested, [undefined, "1", "2"]);
    assert.deepEqual([...recent.messages], [reply, removed]);
    assert.equal(recent.slowPolling, true);
    const poll = await readMessages(read, recent.cursor, 1);
    assert.equal(poll.slowPolling, false);
    assert.equal(requested[3], "3");
    assert.equal(poll.cursor, undefined);
    assert.equal((await readMessages(read, undefined, 1)).cursor, "1");
    await assert.rejects(readMessages(() => Promise.resolve(pages[0])), /Repeated/);
    await assert.rejects(readMessages(async cursor => {
        if (cursor) throw new Error("Denied");
        return pages[0];
    }), /Denied/);
});

test("a late receipt cannot erase a new draft and revoked rooms lose their local activity", () => {
    const { updateThread, threadKey } = load("data/chat.ts");
    const room = { kind: "direct", target: "id" };
    const key = threadKey(room);
    assert.notEqual(key, threadKey({ ...room, unavailable: true }));
    const current = new Map([[key, { draft: "first", draftId: "a", lastMessage: 50 }]]);
    const changed = updateThread(current, key, { draft: "second", draftId: undefined });
    assert.equal(updateThread(changed, key, { draft: "" }, "a"), changed);
    assert.equal(updateThread(changed, key, { lastMessage: 40 }), changed);
    assert.equal(updateThread(current, key, { draft: "", lastMessage: 60 }, "a").get(key).draft, "");
    const revoked = updateThread(changed, key, null);
    assert.equal(revoked.has(key), false);
    assert.equal(updateThread(revoked, key, { draft: "" }, "a"), revoked);
    assert.equal(current.get(key).draft, "first");
});

test("inbox excerpts are bounded, cleared on blur and cannot revive moderated content", () => {
    const { activityFor, updateThread, clearPreviews } = load("data/chat.ts");
    const item = { id: "a", mine: false, revision: 1, username: "writer", text: "One\n two " + "📖".repeat(115), createdAt: 12 };
    const seen = activityFor(item);
    assert.ok(seen.preview.text.startsWith("One two "));
    assert.equal(Array.from(seen.preview.text).length, 100);
    const current = new Map([["class:1", { draft: "later", draftId: "send", ...seen }]]);
    const hidden = clearPreviews(current);
    assert.deepEqual({ ...hidden.get("class:1") }, { draft: "later", draftId: "send", lastMessage: 12, preview: undefined });
    assert.equal(current.get("class:1").preview.username, "writer");
    const removed = activityFor({ ...item, revision: 2, removed: true });
    const updated = updateThread(current, "class:1", removed);
    assert.equal(updated.get("class:1").preview.text, undefined);
    assert.equal(updated.get("class:1").preview.username, undefined);
    assert.equal(updateThread(updated, "class:1", seen), updated);
    const reply = activityFor({ ...item, id: "b", createdAt: 42 });
    const sent = updateThread(updated, "class:1", reply);
    const receipt = updateThread(sent, "class:1", { draft: "", draftId: undefined, ...seen }, "send");
    assert.equal(receipt.get("class:1").draft, "");
    assert.equal(receipt.get("class:1").preview.id, "b");
    assert.equal(activityFor({ ...item, text: undefined }).preview.text, "");
});

test("a school mention preserves the draft and never silently truncates it", () => {
    const { addressedDraft, postLimit } = load("data/schoolPost.ts");
    assert.equal(addressedDraft("", "first"), "@first ");
    assert.equal(addressedDraft("Thanks!", "@teacher"), "@teacher Thanks!");
    assert.equal(addressedDraft("@first Hello", "first"), "@first Hello");
    assert.equal(addressedDraft("@first", "first"), "@first");
    assert.equal(addressedDraft("@firstly Hello", "first"), "@first @firstly Hello");
    for (const name of ["", "@", "two people"]) assert.equal(addressedDraft("draft", name), undefined);
    assert.equal(addressedDraft("a".repeat(postLimit - 3), "x").length, postLimit);
    assert.equal(addressedDraft("a".repeat(postLimit - 2), "x"), undefined);
});

test("folded school posts preserve short text and do not cut through emoji", () => {
    const { postExcerpt } = load("data/schoolPost.ts");
    assert.equal(postExcerpt("Study hall\nRoom 2"), "Study hall\nRoom 2");
    assert.equal(postExcerpt("a\nb\nc\nd\ne\nf\ng"), "a\nb\nc\nd\ne\nf…");
    assert.equal(postExcerpt("🎒".repeat(421)), "🎒".repeat(420) + "…");
    assert.equal(postExcerpt("🎒".repeat(420)), "🎒".repeat(420));
});

test("school posts show elapsed time or a dated post without inventing a recent time", () => {
    const { postTime } = load("data/schoolPost.ts");
    const now = new Date(2026, 10, 22, 12).getTime();
    const ago = minutes => postTime(now - minutes * 60_000, now, "en-GB", "Now");
    assert.equal(ago(.9), "Now");
    assert.equal(ago(1), "1m");
    assert.equal(ago(59), "59m");
    assert.equal(ago(60), "1h");
    assert.equal(ago(1439), "23h");
    assert.match(ago(1440), /21 Nov/);
    assert.match(ago(-1), /22 Nov/);
    assert.match(ago(525600), /2025/);
});

test("school events start with today and future dates, then the most recent past event", () => {
    const { schoolTimeline } = load("data/schoolPost.ts");
    const today = Date.parse("2030-07-12T00:00:00+02:00");
    const event = (id, iso) => ({ id, event: { date: iso } });
    const rows = Object.freeze([
        event("old", "2030-04-04T10:00:00Z"),
        { id: "notice", announcement: true },
        event("next", "2030-07-13T04:30:00Z"),
        event("yesterday", "2030-07-11T21:59:59Z"),
        event("today", "2030-07-11T22:00:00Z"),
        { id: "withdrawn", announcement: true, removed: true },
    ]);
    const result = schoolTimeline(rows, "events", today);
    assert.deepEqual([...result.filters], ["all", "notices", "events"]);
    assert.deepEqual(Array.from(result.shown, row => row.id), ["today", "next", "yesterday", "old"]);
    assert.equal(result.pastStart, 2);
    assert.equal(schoolTimeline(rows, "events", 0).pastStart, -1);
    assert.equal(schoolTimeline(rows, "events", today + 86400000 * 2).pastStart, 0);
    assert.deepEqual([...schoolTimeline(rows, "notices", today).shown], [rows[1]]);
    assert.equal(schoolTimeline(rows, "all", today).shown, rows);
    assert.equal(schoolTimeline(rows.slice(-1), "notices", today).selected, "all");
    assert.equal(schoolTimeline([], "events", today).selected, "all");
});
