const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomUUID } = require("node:crypto");
const load = require("./load.cjs");

const account = { origin: "https://school.test", userid: "student", xcenter: true, active: true, token: "secret" };
const peer = { ...account, userid: "teacher" };
const path = "/api/classes";
const live = async () => account;
const fixture = () => {
    const storage = new Map();
    const api = load("data/outbox.ts", storage);
    const key = api.cacheKeyFor("class:123", account);
    return { api, storage, key };
};

test("offline submissions use independent retry identities and wait for a positive server receipt", async () => {
    const { api, storage } = fixture();
    const body = { classid: "group", title: "Angles", token: "secret" };
    const lesson = "/api/classes/lessons";
    const first = randomUUID();
    await api.queueSubmission(account, lesson, body, first);
    await api.queueSubmission(account, lesson, body, first);
    await assert.rejects(api.queueSubmission(account, lesson, { ...body, title: "Other" }, first));
    const second = randomUUID();
    await api.queueSubmission(account, lesson, body, second);
    assert.ok(!JSON.stringify([...storage]).includes("secret"));
    const restarted = load("data/outbox.ts", storage);
    const pending = () => restarted.pendingChanges(account);
    assert.equal((await pending()).length, 2);
    assert.equal((await restarted.pendingChanges(peer)).length, 0);
    assert.equal((await restarted.pendingChanges({ ...account, origin: "https://other.test" })).length, 0);
    await restarted.flush(account, { current: async () => peer, send: assert.fail });
    for (const status of [0, 429, 502, 200]) {
        await restarted.flush(account, { current: live, send: async () => ({ status }) });
        assert.equal((await pending()).length, 2);
    }
    await restarted.cancelSubmission(account, first);
    await assert.rejects(restarted.cancelSubmission(account, first));
    const receipts = [];
    await restarted.flush(account, { current: live, send: async change => {
        assert.equal(restarted.submissionPath(change), lesson + "/add");
        receipts.push(change.id);
        return { status: 201, accepted: true };
    } });
    assert.deepEqual(receipts, [second]);
    assert.equal((await pending()).length, 0);
});

test("a tab that only understands cached edits skips new class submissions", async () => {
    const { api, storage, key } = fixture();
    const paths = [path, ...["subjects", "lessons", "homework", "comunications"].map(item => path + "/" + item)];
    for (const route of paths) {
        await api.queueSubmission(account, route, { classid: "group", title: "Angles" }, randomUUID());
    }
    await api.enqueue(account, key, path, { name: "Group B" }, 3);

    // This is the selection rule in the previous web export. Check the
    // stored records, before the new client has a chance to interpret them.
    const stored = JSON.parse(storage.get(api.queueKey(account)));
    const oldEdits = stored.filter(change => paths.includes(change.path) &&
        change.key.endsWith(":owner:" + api.ownerScope(account)));
    assert.deepEqual(oldEdits.map(change => change.key), [key]);

    const restarted = load("data/outbox.ts", storage);
    const routes = [];
    await restarted.flush(account, { current: live, send: async change => {
        routes.push(change.submission ? restarted.submissionPath(change) : change.path + "/update");
        return { status: 200, accepted: true, revision: 4 };
    } });
    assert.deepEqual(routes, [...paths.map(item => item + "/add"), path + "/update"]);
    assert.equal((await restarted.pendingChanges(account)).length, 0);
});

test("preview submissions keep their identity on upgrade and cannot move between owners", async () => {
    const { api, storage } = fixture();
    const id = randomUUID();
    const key = api.queueKey(account);
    const body = { name: "Group C" };
    const previous = owner => ({
        key: api.cacheKeyFor("schoolmanager.submission:" + id, owner),
        id, submission: true, path, body, revision: 0, changedAt: 123,
    });
    for (const other of [peer, { ...account, origin: "https://other.test" }]) {
        storage.set(key, JSON.stringify([previous(other)]));
        await api.flush(account, { current: live, send: assert.fail });
        assert.deepEqual(JSON.parse(storage.get(key)), [previous(other)]);
    }

    storage.set(key, JSON.stringify([previous(account)]));
    await api.queueSubmission(account, path, body, id);
    const [saved] = JSON.parse(storage.get(key));
    assert.equal(saved.key.endsWith(":owner:" + api.ownerScope(account)), false);
    assert.deepEqual({ ...saved, key: previous(account).key }, previous(account));
    const delivered = [];
    await api.flush(account, { current: live, send: async change => {
        delivered.push(change.id);
        return { status: 201, accepted: true };
    } });
    assert.deepEqual(delivered, [id]);
    assert.equal((await api.pendingChanges(account)).length, 0);
});

test("outbound posts cannot replay a privileged endpoint, attachment or restricted assignment", async () => {
    const { api } = fixture();
    const chat = { kind: "classFeed", target: "group", text: "Question" };
    for (const route of ["/api/management/action", "/api/chat/remove", "/api/classes/delete", "/api/invitation/add"]) {
        await assert.rejects(api.queueSubmission(account, route, chat, randomUUID()));
    }
    for (const data of [{ booking: {} }, { audience: ["student"] }, { priorityOnly: true }]) {
        await assert.rejects(api.queueSubmission(account, path + "/lessons", { classid: "group", ...data }, randomUUID()));
    }
    await assert.rejects(api.queueSubmission(account, "/api/chat/send", { ...chat, files: [{}] }, randomUUID()));
    const id = randomUUID();
    await api.queueSubmission(account, "/api/chat/send", chat, id);
    await api.flush(account, { current: live, send: async change => {
        assert.equal(api.submissionPath(change), "/api/chat/send");
        return { status: 403 };
    } });
    assert.equal((await api.pendingChanges(account))[0].issue, "access");
    await api.flush(account, { current: live, send: assert.fail });
    await assert.rejects(api.resolveChange(account, id, {}, false));
    await api.cancelSubmission(account, id);
});

test("offline seat requests retain only both versions, the lesson and the student's chosen times", async () => {
    const { api, storage } = fixture();
    const { canRequest, requestedSeat } = load("data/examSeats.ts");
    const first = "2099-01-08T09:00:00.000Z";
    const next = "2099-01-08T10:00:00.000Z";
    const schedule = { _revision: 7, requestRevision: 3, allowed: true, lock: false, exclude: [],
        dates: [{ day: first, availability: 1, students: ["student"] }, { day: next, availability: 2, students: [1] }] };
    const choice = (day, changes = {}) => requestedSeat({ ...schedule, ...changes }, "exam", 3, "student", day);
    assert.equal(canRequest(schedule, 2), false);
    for (const blocked of [{ requestRevision: undefined }, { classRevision: 9 }, { lock: true }, { allowed: false },
        { exclude: ["student"] }, { dates: [] }]) assert.equal(choice(next, blocked), undefined);
    assert.equal(choice(first), undefined);
    assert.equal(choice(null, { dates: [] }), undefined);
    const cancel = choice(null);
    const move = choice(next);
    const queue = fields => api.queueSubmission(account, api.bookingPath, fields, randomUUID());
    for (const invalid of [{ priority: [] }, { dates: [] }, { day: "tomorrow" }, { previousDay: "unknown" },
        { day: null, previousDay: undefined }, { lessonRevision: 0 }, { _revision: -1 }]) {
        await assert.rejects(queue({ ...move, ...invalid }));
    }
    await queue(move);
    await assert.rejects(queue(cancel));
    const [queued] = await api.pendingChanges(account);
    assert.deepEqual(JSON.parse(JSON.stringify(queued.body)), {
        lessonid: "exam", previousDay: first, day: next, lessonRevision: 3, _revision: 7,
    });
    assert.ok(!storage.get(api.queueKey(account)).includes("students"));
    await api.flush(account, { current: live, send: async () => ({ status: 409 }) });
    assert.equal((await api.pendingChanges(account))[0].issue, "conflict");
    await api.cancelSubmission(account, queued.id);
    await queue(cancel);
    assert.equal((await api.pendingChanges(account))[0].body.day, null);
});

test("a draft survives a restart and never contains authentication credentials", async () => {
    const { api, key, storage } = fixture();
    await api.enqueue(account, key, path, { token: "secret", settings: { access_token: "secret", name: "A" } }, 8);
    assert.ok(!JSON.stringify([...storage]).includes("secret"));
    const next = load("data/outbox.ts", storage);
    const [edit] = await next.pendingChanges(account);
    assert.equal(edit.body.settings.name, "A");
    assert.equal(edit.revision, 8);
    assert.equal((await next.pendingChanges(peer)).length, 0);
    assert.equal((await next.pendingChanges({ ...account, origin: "https://other.test" })).length, 0);
    await assert.rejects(api.enqueue(account, key, "/api/invitation", {}, 4));
    await assert.rejects(api.enqueue(account, key, path, {}, -1));
    await assert.rejects(api.enqueue(peer, key, path, {}, 5));
    const old = [{ keys: { token: "old-token" }, data: { title: "Keep my draft" } }];
    storage.set("previous", JSON.stringify(old));
    await api.protectLegacyQueue("previous");
    assert.deepEqual(JSON.parse(storage.get("previous")), [{ keys: {}, data: { title: "Keep my draft" } }]);
});

test("reconnect uploads only the latest local edit with its initial base revision", async () => {
    const { api, key, storage } = fixture();
    await Promise.all(["A", "B"].map(name => api.enqueue(account, key, path, { name }, 2)));
    let sent = 0;
    const send = async (edit, token) => {
        sent++;
        assert.equal(edit.body.name, "B");
        assert.equal(edit.revision, 2);
        assert.equal(token, account.token);
        return { status: 200, revision: 3, data: { name: "B" } };
    };
    await api.flush(account, { current: async () => peer, send });
    assert.equal(sent, 0);
    await Promise.all([api.flush(account, { current: live, send }), api.flush(account, { current: live, send })]);
    assert.equal(sent, 1);
    assert.equal((await api.pendingChanges(account)).length, 0);
    assert.deepEqual(JSON.parse(storage.get(key)), { name: "B", _revision: 3 });
});

test("a response never discards a later edit or an edit from an interrupted session", async () => {
    const { api, key } = fixture();
    await api.enqueue(account, key, path, { name: "A" }, 5);
    await api.flush(account, { current: live, send: async () => {
        await api.enqueue(account, key, path, { name: "B" }, 5);
        return { status: 200, revision: 6 };
    } });
    const [pending] = await api.pendingChanges(account);
    assert.equal(pending.body.name, "B");
    assert.equal(pending.revision, 6);
    let loggedIn = true;
    await api.flush(account, { current: async () => loggedIn ? account : peer, send: async () => {
        loggedIn = false;
        return { status: 200, revision: 7 };
    } });
    assert.equal((await api.pendingChanges(account))[0].id, pending.id);
});

test("retry uncertain uploads, hold conflicts for review, clear inaccessible cache entries", async () => {
    const { api, key, storage } = fixture();
    await api.enqueue(account, key, path, { name: "Local" }, 1);
    storage.set(key, "private");
    const run = status => api.flush(account, { current: live, send: async () => ({ status }) });
    for (const status of [401, 408, 429, 503]) {
        await run(status);
        assert.equal((await api.pendingChanges(account))[0].issue, undefined);
    }
    await run(412);
    const [conflict] = await api.pendingChanges(account);
    assert.equal(conflict.issue, "conflict");
    await api.flush(account, { current: live, send: assert.fail });
    await api.resolveChange(account, conflict.id, { _revision: 2 }, true);
    assert.equal((await api.pendingChanges(account))[0].revision, 2);
    await run(403);
    const [denied] = await api.pendingChanges(account);
    assert.equal(denied.issue, "access");
    assert.equal(storage.has(key), false);
    await assert.rejects(api.resolveChange(account, denied.id, {}, true));
    await api.resolveChange(account, denied.id, {}, false);
    assert.equal((await api.pendingChanges(account)).length, 0);
});

test("paused categories do not upload, cache cleaning preserves guest work, drafts and other owners", async () => {
    const { api, storage } = fixture();
    const prefix = "@app";
    const draft = api.cacheKeyFor(prefix + ":userData", account);
    const personal = api.cacheKeyFor(prefix + ":personal:1", account);
    const removable = api.cacheKeyFor(prefix + ":classData:1", account);
    const retained = [draft, personal, api.cacheKeyFor(prefix + ":classData:1", peer), prefix + ":classData:oflclsid",
        "schoolmanager.introduction.completed", "ideas"];
    for (const id of [...retained, removable]) storage.set(id, "preserve");
    await api.enqueue(account, draft, "/api/account", { settings: {} }, 4);
    await api.enqueue(account, personal, "/api/personal", { category: "planner" }, 1);
    await api.flush(account, { current: live, send: assert.fail, settings: { settings: false, planner: false, study: true } });
    await api.clearCachedRecords(account, prefix);
    assert.ok(!storage.has(removable));
    assert.ok(retained.every(key => storage.has(key)));
    assert.equal((await api.pendingChanges(account)).length, 2);
});

test("preference drafts preserve up-to-date profile and class membership on refresh", () => {
    const { api } = fixture();
    const remote = { name: "Current", userInfo: { username: "current" }, classes: ["new"],
        settings: { theme: "system" }, syncOptions: { settings: false }, _revision: 9 };
    const body = { name: "Stale", userInfo: { username: "old" }, classes: [], settings: { theme: "light" } };
    const updated = api.overlayDraft(remote, { path: "/api/account", body, revision: 4 });
    assert.equal(updated.name, "Current");
    assert.equal(updated.userInfo.username, "current");
    assert.deepEqual(updated.classes, ["new"]);
    assert.equal(updated.syncOptions.settings, false);
    assert.equal(updated.settings.theme, "light");
    assert.equal(updated._revision, 4);
    const subject = api.updatePayload("/api/classes/subjects", { subjectid: "a" },
        { ...body, teacher: ["me"], homework: ["peer"], lessons: ["private"] });
    assert.deepEqual(Object.keys(subject).sort(), ["name", "subjectid", "teacher"]);
    const times = [{ startTime: "08:00", endTime: "09:00", days: [0, 3] }];
    const change = api.updatePayload(path, { classid: "a" }, { standardPeriods: times, students: ["peer"], schedule: [] });
    assert.deepEqual(Object.keys(change).sort(), ["classid", "schedule", "standardPeriods"]);
    assert.equal(api.overlayDraft({}, { path, body: change, revision: 3 }).standardPeriods, times);
});

test("a sync pause between dispatch and upload keeps private edits for later", async () => {
    const { api, storage, key } = fixture();
    storage.set(key, "private");
    await api.enqueue(account, key, "/api/account", { settings: { language: "it" } }, 6);
    await api.flush(account, { current: live, send: async () => ({ status: 403 }) });
    const [queued] = await api.pendingChanges(account);
    assert.equal(queued.issue, undefined);
    assert.equal(storage.get(key), "private");
});

test("a bare receipt repairs a missing local write without restoring old permission fields", async () => {
    const { api, storage, key } = fixture();
    const before = { name: "Original", teachers: ["current"], _revision: 2 };
    storage.set(key, JSON.stringify(before));
    await api.enqueue(account, key, path, { classid: "123", name: "Edited", teachers: ["old"] }, 2);
    await api.flush(account, { current: live, send: async () => ({ status: 200, revision: 3 }) });
    assert.deepEqual(JSON.parse(storage.get(key)), { ...before, name: "Edited", _revision: 3 });
});
