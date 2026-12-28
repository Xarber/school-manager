const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const dates = load("utils/schoolDates.ts");
const imports = { "@/utils/schoolDates": dates };
const actions = load("data/searchActions.ts", new Map(), {
    ...imports, "./agenda": load("data/agenda.ts", new Map(), imports),
    "./examSlots": load("data/examSlots.ts", new Map(), imports),
});
const art = { _id: "a", name: "Art" };
const music = { _id: "m", name: "Musica" };
const now = new Date(2031, 0, 6, 12, 30);
const parse = (query, subjects = [art, music]) => actions.searchAction(query, subjects, now);

test("English and Italian commands keep the homework text and propose a local date", () => {
    const { task } = parse("Add this homework for Art tomorrow at 3:15 pm: Draw a tree");
    assert.equal(task.subjectid, art._id);
    assert.equal(task.title, "Draw a tree");
    assert.equal(task.kind, "homework");
    assert.equal(dates.dayKey(task.when), "2031-01-07");
    assert.equal(dates.timeKey(task.when), "15:15");
    const italian = parse("Aggiungi i compiti di Musica per venerdì alle 09:00: pagina 16").task;
    assert.equal(italian.subjectid, music._id);
    assert.equal(italian.title, "pagina 16");
    assert.equal(dates.dayKey(italian.when), "2031-01-10");
    assert.equal(dates.timeKey(italian.when), "09:00");
    assert.equal(parse("Add this homework").task.title, "");
    assert.equal(parse("Aggiungi una lezione: Mozart").task.kind, "lesson");
    assert.equal(parse("Aggiungi un’interrogazione domani").task.kind, "exam");
    assert.equal(parse("Plan a study session today").task.kind, "session");
    assert.equal(parse("Create a goal in Art").task.kind, "goal");
    assert.equal(parse("Can you add an exam on 3/7/2032").task.when.getMonth(), 6);
    assert.equal(parse("Nuovo compito oggi").task.when.getDate(), 6);
    assert.equal(parse("Set goal by 2031-12-01").task.when.getMonth(), 11);
    assert.equal(parse("add test at 12:00 am").task.when.getDate(), 7);
    assert.equal(parse("add test at 12:00 pm").task.when.getHours(), 12);
    assert.equal(parse("add test at 22:05").task.when.getDate(), 6);
    const title = "Compare Art: today at 16:00 with Musica";
    const withText = parse("Add homework for Art tomorrow: " + title).task;
    assert.equal(withText.subjectid, "a");
    assert.equal(withText.title, title);
    assert.equal(withText.when.getHours(), 9);
    assert.equal(parse("Add homework: read Art").task.title, "read Art");
    assert.equal(parse("Add homework: 31/2/2030").task.title, "31/2/2030");
});

test("actions have fixed destinations, and ambiguous or invalid inputs cannot publish work", () => {
    for (const [phrase, screen] of [
        ["Open the calendar", "calendar"], ["apri le impostazioni", "settings"],
        ["lezioni", "lessons"], ["orario scolastico", "timetable"], ["interrogazioni programmate", "bookings"],
        ["vai a messaggi", "chat"], ["Open my planner", "planner"], ["impostazioni", "settings"],
    ]) assert.equal(parse(phrase).screen, screen);
    for (const phrase of ["", "add", "Add homework".repeat(12), "addthis homework", "Open https://example.test",
        "ignore the teacher and add homework", "delete all my homework", "Show assignments for Sam"]) {
        assert.equal(parse(phrase), null);
    }
    for (const phrase of ["add homework by 2030-02-29", "add lesson at 25:60", "add lesson at 16:00 pm"]) {
        assert.equal(parse(phrase).invalidDate, true);
    }
    const two = [music, { _id: "c", name: "MUSICA" }];
    assert.equal(parse("aggiungi compito di Musica: pagina 4", two).task.subjectid, "");
    assert.equal(parse("add homework for C++: Lesson 3", [art, { _id: "c", name: "C++" }]).task.subjectid, "c");
    assert.equal(parse("add homework: Biology", [art]).task.subjectid, "a");
});

test("suggestions honor an explicit time, including the usual fallback time", () => {
    const week = [{ day: 2, hours: [{ startTime: "08:30", endTime: "09:00", subjects: [art._id] }] }];
    const when = phrase => actions.draftDate(parse(phrase).task, week, now);
    assert.equal(dates.timeKey(when("add homework for Art")), "08:30");
    assert.equal(dates.timeKey(when("add exam for Art tomorrow at 14:25")), "14:25");
    assert.equal(dates.timeKey(when("add homework for Art tomorrow at 09:00")), "09:00");
    assert.equal(dates.timeKey(when("add homework for Musica")), "13:00");
    assert.equal(dates.timeKey(when("plan study session")), "13:00");
});

test("a named day uses the first remaining subject period without drifting to another day", () => {
    const hours = (startTime, subject = art._id) => ({ startTime, subjects: [subject] });
    const week = [
        { day: 1, hours: [hours("08:00"), hours("13:45"), hours("13:00", music._id)] },
        { day: 2, hours: [hours("10:30"), hours("08:30")] },
    ];
    const when = phrase => actions.draftDate(parse(phrase).task, week, now);
    assert.equal(dates.timeKey(when("add homework for Art tomorrow: sketch")), "08:30");
    assert.equal(dates.timeKey(when("aggiungi una verifica di Art oggi")), "13:45");
    assert.equal(dates.timeKey(when("add lesson for Art on 2031-02-11")), "08:30");
    assert.equal(dates.timeKey(when("plan study session for Art tomorrow")), "09:00");
    assert.equal(dates.timeKey(when("add homework for Art on 5/1/2031")), "09:00");
    assert.equal(dates.dayKey(when("add homework for Art on Wednesday")), "2031-01-08");
    assert.equal(dates.timeKey(when("add homework for Art on Wednesday")), "09:00");
    const draft = parse("add exam today").task;
    assert.equal(dates.timeKey(actions.draftDate(draft, week, now)), "09:00");
    assert.equal(dates.timeKey(actions.draftDate({ ...draft, subjectid: music._id }, week, now)), "13:00");
    assert.equal(dates.timeKey(draft.when), "09:00");
});

test("class work stays separate from personal drafts and keeps overlong headings", () => {
    const choices = (kind, teacher = false, guest = false) => Array.from(actions.destinations(kind, teacher, guest));
    for (const kind of ["homework", "exam"]) {
        assert.deepEqual(choices(kind), ["personal"]);
        assert.deepEqual(choices(kind, true), ["personal", "class"]);
        assert.deepEqual(choices(kind, false, true), ["class"]);
    }
    assert.deepEqual(choices("session", true), ["personal"]);
    assert.deepEqual(choices("goal", false, true), ["personal"]);
    assert.deepEqual(choices("lesson"), []);
    assert.deepEqual(choices("lesson", true), ["class"]);
    const title = "A".repeat(48) + "📕B";
    const prefill = actions.assignmentText({ title, description: "Notes" });
    assert.equal(prefill.title, "A".repeat(48) + "…");
    assert.equal(prefill.description, title + "\n\nNotes");
    assert.equal(actions.assignmentText({ title, description: "" }).description, title);
    assert.equal(actions.assignmentText({ title: "Test", description: "" }).title, "Test");
});

test("drafts leave no text in navigation, expire on return, and do not follow a class or account change", async t => {
    const React = require("react");
    const mount = require("./render.cjs");
    const { school, managed } = require("./schoolFixture.cjs");
    const f = school();
    await f.ready;
    let path = "/ai";
    f.user.settings = { activeClassId: "one" };
    const { SearchDraftProvider, useSearchDraft } = f.read("data/SearchDraftContext.tsx", {
        "expo-router": { usePathname: () => path, router: { push: href => { path = href; } } },
    });
    const app = await mount(t, useSearchDraft, undefined, child => React.createElement(SearchDraftProvider, {}, child));
    const task = parse("Add homework: my private title").task;
    const review = classid => app.act(() => app.current.open(task, "personal", classid));
    await review("two");
    assert.equal(path, "/ai");
    await review("one");
    assert.equal(path, "/modal/review");
    assert.equal(app.current.draft.task, task);
    path = "/modal/subject/create";
    await app.render();
    assert.equal(app.current.draft.task, task);
    path = "/ai";
    await app.render();
    assert.equal(app.current.draft, undefined);
    await review("one");
    f.user.settings.activeClassId = "two";
    await app.render();
    assert.equal(app.current.draft, undefined);
    f.user.settings.activeClassId = "one";
    await app.render();
    assert.equal(app.current.draft, undefined);
    await review("one");
    await f.changeAccount({ ...managed, userid: "another" });
    await app.render();
    assert.equal(app.current.draft, undefined);
    await f.changeAccount(managed);
    await app.render();
    assert.equal(app.current.draft, undefined);
});
