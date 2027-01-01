// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const storage = new Map([["activeClass", "my-class"], ["homework", "my-draft"]]);
const dates = { "@/utils/schoolDates": load("utils/schoolDates.ts") };
const agenda = load("data/agenda.ts", storage, dates);
const examples = load("data/samples.ts", storage, {
    ...dates, "./examSlots": load("data/examSlots.ts", storage, dates),
});
const { sampleClass, changeSample, sampleStudent } = load("data/sampleClass.ts", storage, {
    "./samples": examples,
    "./agenda": agenda,
    "./examSeats": load("data/examSeats.ts", storage),
    "./schoolPost": load("data/schoolPost.ts", storage),
});
const fresh = () => sampleClass(key => require("../locales/en.json").samples[key]);

test("4B quotes stay in the class, even when removing a parent or starting over", () => {
    const state = fresh();
    const post = (text, replyTo) => ({ type: "publish", channel: "posts", text, replyTo });
    const first = state.posts[0];
    assert.ok(first.replyTo && state.posts.some(item => item.id === first.replyTo));
    const discussion = changeSample(state, post("  I can bring a ruler.  ", first.id));
    const mine = discussion.posts[0];
    assert.equal(mine.text, "I can bring a ruler.");
    assert.equal(mine.replyTo, first.id);
    assert.ok(mine.mine && mine.canRemove && mine.createdAt > first.createdAt);
    assert.equal(discussion.chat, state.chat);
    assert.equal(discussion.feed, state.feed);
    assert.equal(changeSample(discussion, post("Follow up", state.feed[0].id)), discussion);
    assert.equal(changeSample(discussion, { ...post("Wrong place", first.id), channel: "chat" }), discussion);

    const remove = id => ({ type: "remove", channel: "posts", id });
    const followUp = changeSample(discussion, post("And two pencils.", mine.id));
    const deleted = changeSample(followUp, remove(mine.id));
    assert.equal(deleted.posts[0].replyTo, mine.id);
    assert.equal(deleted.posts.some(item => item.id === mine.id), false);
    assert.equal(changeSample(deleted, post("Stale reply", mine.id)), deleted);
    assert.deepEqual(changeSample(deleted, remove(first.id)).posts, deleted.posts);
    assert.deepEqual(fresh(), state);
});

test("4B has local, informational notices in both languages and no pending confirmations", () => {
    for (const language of ["en", "it"]) {
        const { samples } = require("../locales/" + language + ".json");
        const state = sampleClass(key => samples[key]);
        const rows = [...state.posts, ...state.chat, ...state.feed];
        assert.equal(new Set(rows.map(item => item.id)).size, rows.length);
        assert.ok(rows.every(item => item.id.startsWith("sample:") && item.text && !item.media));
        assert.ok(state.notices.length >= 2);
        for (const notice of state.notices) {
            assert.ok(notice._id.startsWith("sample:") && notice.title && notice.content);
            assert.equal(notice.requiresConfirmation, false);
            assert.equal(notice.responses.length, 0);
        }
    }
    assert.deepEqual([...storage], [["activeClass", "my-class"], ["homework", "my-draft"]]);
});

test("sample work stays in its own session, sorted into the selected school day", () => {
    const original = fresh();
    const day = new Date(2027, 3, 13, 9);
    const selected = changeSample(original, { type: "day", date: day });
    assert.equal(selected.selected, day);
    const art = changeSample(selected, { type: "subject", name: "  Art  " });
    assert.equal(art.subjects.at(-1).name, "Art");
    for (const name of ["ART", "  ", "Árt"]) {
        assert.equal(changeSample(art, { type: "subject", name }), art);
    }
    const lesson = { type: "lesson", subject: art.subjects.at(-1)._id, date: day, title: "Drawing" };
    for (const invalid of [{ subject: "my-class" }, { title: " " }, { date: new Date(NaN) }]) {
        assert.equal(changeSample(art, { ...lesson, ...invalid }), art);
    }
    const lessonAdded = changeSample(art, lesson);
    const updated = changeSample(lessonAdded, {
        ...lesson, type: "homework", title: "  Portrait  ", date: new Date(2027, 3, 13, 11),
    });
    const work = agenda.activitiesOn(updated.items, updated.selected);
    assert.deepEqual(Array.from(work, item => item.title), ["Drawing", "Quadratic equations", "Portrait"]);
    assert.equal(work[0].subject, "Art");
    const complete = id => ({ type: "complete", id });
    const done = changeSample(updated, complete(work[2].id));
    const find = (state, item) => state.items.find(row => row.id === item.id);
    assert.equal(find(done, work[2]).completed, true);
    assert.equal(find(changeSample(done, complete(work[2].id)), work[2]).completed, false);
    assert.equal(find(changeSample(done, complete(work[0].id)), work[0]).completed, false);
    assert.equal(find(updated, work[2]).completed, false);
    assert.deepEqual(original, fresh());
    assert.equal(fresh().subjects.length, 3);
    assert.deepEqual([...storage], [["activeClass", "my-class"], ["homework", "my-draft"]]);
});

test("sample seats follow the same timetable, capacity and cancellation rules as class bookings", () => {
    const state = fresh();
    const book = when => ({ type: "book", when });
    const entries = current => current.items.filter(item => item.id === state.exam.id);
    const [available, full, booked] = state.schedule.dates;
    assert.equal(entries(state)[0].date.toISOString(), booked.day);
    assert.equal(changeSample(state, book(full.day)), state);
    assert.equal(changeSample(state, book("invalid")), state);
    const moved = changeSample(state, book(available.day));
    assert.deepEqual(Array.from(entries(moved), item => item.date.toISOString()), [available.day]);
    assert.equal(moved.selected.toISOString(), available.day);
    assert.equal(moved.schedule.dates[0].students.includes(sampleStudent), true);
    assert.equal(moved.schedule.dates[2].students.includes(sampleStudent), false);
    assert.equal(booked.students.includes(sampleStudent), true);
    const cleared = changeSample(moved, book(null));
    assert.equal(entries(cleared).length, 0);
    assert.equal(cleared.schedule.dates.some(slot => slot.students.includes(sampleStudent)), false);
    assert.equal(entries(changeSample(cleared, book(booked.day))).length, 1);
});

test("the two demo conversations keep independent local messages and never enqueue a send", () => {
    const state = fresh();
    assert.ok(state.chat.every(item => !item.media));
    const publish = (channel, text) => ({ type: "publish", channel, text });
    for (const text of [" ", "x".repeat(4001)]) assert.equal(changeSample(state, publish("chat", text)), state);
    const one = changeSample(state, publish("feed", "Hello"));
    const both = changeSample(one, publish("chat", "  Lab 3  "));
    assert.equal(both.feed[0].text, "Hello");
    assert.equal(both.chat.at(-1).text, "Lab 3");
    assert.notEqual(both.feed[0].id, both.chat.at(-1).id);
    assert.ok(both.chat.at(-1).createdAt > both.chat.at(-2).createdAt);
    assert.ok(both.feed[0].createdAt > both.feed[1].createdAt);
    for (const channel of ["chat", "feed"]) {
        const remove = id => changeSample(both, { type: "remove", channel, id });
        assert.deepEqual(remove(state[channel][0].id)[channel], both[channel]);
        const mine = both[channel].find(item => item.canRemove);
        assert.match(mine.id, /^sample:/);
        assert.deepEqual(Array.from(remove(mine.id)[channel]), Array.from(state[channel]));
    }
    assert.deepEqual(state, fresh());
    assert.deepEqual([...storage], [["activeClass", "my-class"], ["homework", "my-draft"]]);
});
