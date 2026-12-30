const assert = require("node:assert/strict");
const { test } = require("node:test");
const { school, managed, guest, origin, json } = require("./schoolFixture.cjs");
const mount = require("./render.cjs");

function read(fixture, name, id, fields) {
    const keys = fixture.keys[name];
    const key = id ? keys.app + ":" + id : keys.app;
    return fixture.manager.useAppDataSync(keys.db, key, keys.default, fields);
}

test("a fresh guest can open a class directly, add subjects, lessons and homework and reopen them", async t => {
    const f = school(guest);
    await f.ready;
    f.network.serverPath = null;
    const classid = f.local.localClassId;
    const item = name => f.manager.useDBitem(f.keys[name].db, {}, { classid });
    const view = await mount(t, () => {
        const group = read(f, "classData", classid, { classid });
        const user = read(f, "userData");
        const subjects = f.linked.useLinkedRecords(f.keys.subjectData, "subjectid", f.linked.recordIds(group.data.subjects));
        return { group, user, subjects, addSubject: item("subjectData"), addLesson: item("lessonData"),
            addHomework: item("homeworkData"), unsupported: item("gradeData") };
    }, ({ subjects }) => subjects.loaders);

    assert.equal(view.current.group.data._id, classid);
    assert.equal(view.current.user.data.settings.activeClassId, classid);
    assert.equal(view.current.group.data.teachers[0].role, "teacher");
    const subjectid = await view.act(() => view.current.addSubject.create({ name: "Geometry" }));
    assert.equal(view.current.subjects.map[subjectid].name, "Geometry");
    const [lesson, homework] = await view.act(() => Promise.all([
        view.current.addLesson.create({ subjectid, title: "Angles" }),
        view.current.addHomework.create({ subjectid, title: "Measure an angle" }),
    ]));
    await view.act(view.current.subjects.reload);
    const subject = view.current.subjects.records[0];
    assert.equal(subject.lessons[0], lesson);
    assert.equal(subject.homework[0], homework);
    assert.equal(await view.act(() => view.current.unsupported.create({})), null);
    assert.equal(view.current.unsupported.error, "components.saveFailed");
    const changes = { ...view.current.group.data, name: "Home study" };
    await view.act(() => view.current.group.save(changes));
    await view.act(view.current.group.load);
    assert.equal(view.current.group.data.name, changes.name);
    assert.equal(f.requests.length, 0);
});

test("restricted items and revoked rosters cannot be reopened from an earlier public copy", async t => {
    const f = school();
    await f.ready;
    const id = "lesson";
    const key = f.outbox.cacheKeyFor(f.keys.lessonData.app + ":" + id, managed);
    const original = { _id: id, title: "Practice", _revision: 2 };
    f.respond = () => json({ data: original });
    const view = await mount(t, () => read(f, "lessonData", id, { lessonid: id }));
    assert.deepEqual(JSON.parse(f.storage.get(key)), original);
    f.respond = () => json({ error: "Outage" }, 503);
    await view.act(view.current.load);
    assert.equal(view.current.data.title, original.title);
    assert.equal(view.current.error, "Outage");
    f.respond = () => json({ onlineOnly: true, data: { ...original, title: "Private" } });
    await view.act(view.current.load);
    assert.equal(view.current.data.title, "Private");
    assert.equal(f.storage.has(key), false);
    for (const status of [403, 404]) {
        f.storage.set(key, JSON.stringify(original));
        f.respond = () => json({ error: "Out of scope" }, status);
        await view.act(view.current.load);
        assert.equal(view.current.data._loaded, false);
        assert.equal(f.storage.has(key), false);
    }
});

test("a class notice only caches its summary, and a removed link drops from the list", async t => {
    const f = school();
    await f.ready;
    const linked = f.linked;
    const ids = linked.recordIds(["a", { _id: "a" }], undefined, [{ _id: "b" }]);
    assert.deepEqual([...ids], ["a", "b"]);
    f.respond = ({ body }) => body.id === "a"
        ? json({ data: { _id: "a", responses: ["private reply"] } }) : json({}, 403);
    const view = await mount(t, () => linked.useLinkedRecords(f.keys.comunicationData, "id", ids), value => value.loaders);
    assert.equal(view.current.loading, false);
    assert.deepEqual([...view.current.missing], ["b"]);
    assert.equal(view.current.map.a.responses.length, 0);
    assert.ok(f.requests.every(request => request.body.summary === true));
    assert.ok(!JSON.stringify([...f.storage.values()]).includes("private reply"));
    ids.shift();
    await view.render();
    assert.equal(view.current.records.length, 0);
});

test("edits made offline keep the original revision through reconnect and expire on sign out", async t => {
    const f = school();
    await f.ready;
    const id = "class-a";
    const remote = { _id: id, name: "Class", _revision: 3, teachers: ["a"] };
    const key = f.outbox.cacheKeyFor(f.keys.classData.app + ":" + id, managed);
    f.storage.set(key, JSON.stringify(remote));
    f.network.serverPath = null;
    const view = await mount(t, () => read(f, "classData", id, { classid: id }));
    const saved = await view.act(() => view.current.save({ ...view.current.data, name: "Edited" }));
    assert.equal(saved.name, "Edited");
    assert.equal(f.requests.length, 0);
    const [queued] = await f.outbox.pendingChanges(managed);
    assert.equal(queued.revision, 3);
    assert.equal(queued.body.teachers, undefined);
    f.network.serverPath = origin;
    await view.render();
    f.respond = () => json({ data: { ...remote, teachers: ["b"] } });
    await view.act(view.current.load);
    assert.equal(view.current.data.teachers[0], "b");
    assert.equal(view.current.data.name, "Edited");
    f.respond = ({ path }) => path.endsWith("/update")
        ? json({ revision: 4 }) : json({ data: { ...remote, name: "Edited", _revision: 4 } });
    await view.act(() => f.sync.syncNow());
    const sent = f.requests.find(request => request.path.endsWith("/update"));
    assert.deepEqual(sent.body, { classid: id, name: "Edited", _revision: 3, _mutation: queued.id });
    assert.equal(sent.headers.Authorization, "Bearer " + managed.token);
    assert.equal((await f.outbox.pendingChanges(managed)).length, 0);
    assert.equal(view.current.data._revision, 4);
    await view.act(() => f.changeAccount(guest));
    await f.sync.clearAccountCache(managed);
    assert.equal(f.storage.has(key), false);
    assert.equal(view.current.data._loaded, false);
});

test("an editor opened by a previous student cannot write to the replacement student's profile", async t => {
    const f = school();
    await f.ready;
    f.respond = () => json({ data: { _id: f.account.userid, _revision: 7, settings: { theme: "system" } } });
    const view = await mount(t, () => read(f, "userData"));
    const old = view.current;
    await view.act(() => f.changeAccount({ ...managed, userid: "second", token: "session-b" }));
    assert.equal(view.current.data._id, "second");
    const stale = await view.act(() => old.save({ ...old.data, settings: { theme: "dark" } }));
    assert.equal(stale, null);
    assert.equal((await f.outbox.pendingChanges(f.account)).length, 0);
    assert.equal(view.current.data._id, "second");
    assert.equal(f.requests.length, 2);
});

test("paused preferences preserve local edits and overlay only permitted fields after reconnect", async t => {
    const f = school();
    await f.ready;
    const key = f.outbox.cacheKeyFor(f.keys.userData.app, managed);
    const previous = { _revision: 3, settings: { theme: "dark" }, completedhomework: ["abc"] };
    f.storage.set(key, JSON.stringify(previous));
    const reply = { name: "New name", settings: { theme: "light" }, _revision: 5, syncOptions: { settings: false } };
    f.respond = () => json({ data: reply });
    const view = await mount(t, () => read(f, "userData"));
    assert.equal(view.current.data._revision, 3);
    assert.equal(view.current.data.name, reply.name);
    assert.equal(view.current.data.settings.theme, "dark");
    await view.act(() => view.current.save({ ...view.current.data, settings: { theme: "system" } }));
    await view.act(() => f.sync.syncNow(false));
    assert.equal(f.requests.at(-1).path, "/api/account/sync");
    assert.equal((await f.outbox.pendingChanges(managed)).length, 1);
    f.respond = ({ path }) => path.endsWith("/sync") ? json({ data: { settings: true } })
        : path.endsWith("/update") ? json({}, 409) : json({ data: { ...reply, syncOptions: { settings: true } } });
    await view.act(() => f.sync.syncNow());
    assert.equal((await f.outbox.pendingChanges(managed))[0].issue, "conflict");
    const updated = await view.act(() => view.current.save({ ...view.current.data, completedhomework: [] }));
    assert.equal(updated, null);
    assert.match(view.current.error, /Review unsynced/);
    await view.act(view.current.clear);
    assert.equal(f.storage.has(key), false);
});

test("account, legacy edits and non-idempotent creates require a current session on the right host", async t => {
    const legacy = { ...managed, xcenter: false };
    const f = school(legacy);
    await f.ready;
    const value = { _id: "old", name: "Legacy" };
    f.respond = ({ path }) => path.endsWith("/update")
        ? json({ revision: 2, data: { name: "Saved" } }) : json({ data: value });
    const view = await mount(t, () => ({
        account: read(f, "accountData"),
        user: read(f, "userData"),
        createClass: f.manager.useDBitem(f.keys.classData.db, value),
    }));
    assert.equal(view.current.account.data.userid, legacy.userid);
    const remote = await view.act(() => view.current.user.save({ ...value, name: "Edited" }));
    assert.equal(remote._revision, 2);
    assert.equal(remote.name, "Saved");
    const added = await view.act(() => view.current.createClass.create({ classid: "c", subjectid: "s" }));
    assert.equal(added._id, value._id);
    assert.equal(await view.act(view.current.createClass.remove), true);
    assert.ok(f.requests.some(request => request.path.endsWith("/delete") && request.body._id === value._id));
    f.network.serverPath = null;
    await view.render();
    assert.equal(await view.act(() => view.current.user.save(value)), null);
    assert.equal(await view.act(() => view.current.createClass.create(value)), null);
    await view.act(() => view.current.account.save(managed));
    assert.equal(view.current.account.data.xcenter, true);
    await view.act(view.current.account.remove);
    assert.equal(view.current.account.data.active, false);
});

test("the native background worker registers once and only replays for the active installation", async () => {
    const f = school();
    await f.ready;
    await f.sync.ensureBackgroundSyncRegistered();
    await f.sync.ensureBackgroundSyncRegistered();
    const [name, settings] = [...f.registered][0];
    assert.equal(settings.minimumInterval, 15);
    const background = f.tasks.get(name);
    const key = f.outbox.cacheKeyFor("@app:classData:a", managed);
    await f.outbox.enqueue(managed, key, "/api/classes", { name: "Edited" }, 5);
    f.dbpaths.use = "https://other.example";
    assert.equal(await background(), "success");
    assert.equal(f.requests.length, 0);
    f.dbpaths.use = origin;
    f.respond = () => { throw new Error("offline"); };
    assert.equal(await background(), "failed");
    f.respond = () => json({ revision: 6 });
    const stop = f.sync.startForegroundSync(true);
    try {
        await f.foreground();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal((await f.outbox.pendingChanges(managed)).length, 0);
        assert.equal(JSON.parse(f.storage.get(key))._revision, 6);
    } finally {
        stop();
    }
});

test("a paused offline appearance exit retries only for its owner and the matching grant", async t => {
    const f = school();
    await f.ready;
    const key = f.outbox.cacheKeyFor(f.keys.userData.app, managed);
    let grant = { name: "redgradient", id: "original" };
    let declined = false;
    f.respond = ({ path, body }) => {
        if (path === "/api/account/theme/leave") {
            assert.equal(body.id, "original");
            assert.equal(f.account.userid, managed.userid);
            if (!declined) return json({}, 503);
            grant = null;
            return json({});
        }
        assert.equal(path, "/api/account/get");
        return json({ data: { _revision: 0, settings: { theme: "system" }, themeGrant: grant, syncOptions: { settings: false } } });
    };
    f.storage.set(key, "corrupt");
    const view = await mount(t, () => read(f, "userData"));
    assert.equal(view.current.data.themeGrant.id, "original");
    f.network.serverPath = null;
    await view.act(() => view.current.save({ ...view.current.data, settings: { theme: "dark" },
        themeGrant: null, pendingThemeExit: "original" }));
    await view.act(view.current.load);
    assert.equal(view.current.data.themeGrant, null);
    assert.equal(view.current.data.pendingThemeExit, "original");
    assert.equal(view.current.data.settings.theme, "dark");
    const [queued] = await f.outbox.pendingChanges(managed);
    assert.deepEqual(Object.keys(queued.body), ["settings"]);
    await view.act(() => f.changeAccount({ ...managed, userid: "second", token: "session-b" }));
    assert.equal(view.current.data.pendingThemeExit, undefined);
    assert.equal(view.current.data.themeGrant, undefined);
    f.network.serverPath = origin;
    await view.act(() => f.changeAccount(managed));
    assert.equal(view.current.data.pendingThemeExit, "original");
    assert.equal(view.current.data.themeGrant, null);
    declined = true;
    await view.act(view.current.load);
    assert.equal(view.current.data.pendingThemeExit, undefined);
    assert.equal(view.current.data.themeGrant, null);
    assert.equal(view.current.data.settings.theme, "dark");
    // A disconnected device might deliver the old exit a second time.
    f.storage.set(key, JSON.stringify({ ...view.current.data, pendingThemeExit: "original" }));
    grant = { name: "redgradient", id: "later" };
    await view.act(view.current.load);
    assert.equal(view.current.data.themeGrant.id, "later");
    assert.equal(view.current.data.pendingThemeExit, undefined);
    grant = { name: "rainbow" };
    await view.act(view.current.load);
    assert.equal(view.current.data.themeGrant.name, "rainbow");
    assert.equal(f.requests.filter(row => row.path.endsWith("/leave")).length, 2);
    await view.act(() => f.changeAccount(guest));
    assert.equal(view.current.data.themeGrant, undefined);
});

test("old offline choices are normalized before display and replay without losing the language", async t => {
    const f = school();
    await f.ready;
    f.network.serverPath = null;
    const key = f.outbox.cacheKeyFor(f.keys.userData.app, managed);
    const settings = { language: "it", theme: "rainbow" };
    f.storage.set(key, JSON.stringify({ settings, _revision: 4 }));
    await f.outbox.enqueue(managed, key, "/api/account", { settings }, 4);
    const view = await mount(t, () => read(f, "userData"));
    assert.equal(view.current.data.settings.theme, "system");
    f.respond = ({ path }) => path.endsWith("/sync") ? json({ data: { settings: true } }) : json({ revision: 5 });
    await view.act(() => f.sync.syncNow(false));
    assert.deepEqual(f.requests.find(row => row.path.endsWith("/update")).body.settings, { language: "it", theme: "system" });
});

test("old timetable forms cannot put a removed subject back in the local class", async t => {
    const f = school(guest);
    await f.ready;
    const classid = f.local.localClassId;
    const trash = f.read("data/classTrash.ts");
    const view = await mount(t, () => read(f, "classData", classid, { classid }));
    const key = f.keys.subjectData.app;
    const id = await view.act(() => f.local.createLocalClassItem("subject", { name: "Music" }, f.keys));
    const stale = view.current.data;
    const subject = JSON.parse(f.storage.get(key + ":" + id));
    await view.act(() => trash.changeLocalTrash(f.keys, { kind: "subjects", id, name: "Music", _revision: subject.editedAt }));
    assert.equal(view.current.data.subjects.length, 0);
    assert.equal(await view.act(() => view.current.save(stale)), null);
    const schedule = [{ day: 2, hours: [{ startTime: "08:00", endTime: "09:00", subjects: [id] }] }];
    assert.equal(await view.act(() => view.current.save({ ...view.current.data, schedule })), null);
    assert.equal(view.current.data.schedule.length, 0);
    assert.equal((await trash.localTrash(f.keys))[0].id, id);
});

test("paused preferences and draft edits follow the current roster after leaving a class", async t => {
    const f = school();
    await f.ready;
    const settings = { activeClassId: "removed", language: "it" };
    const key = f.outbox.cacheKeyFor(f.keys.userData.app, managed);
    f.storage.set(key, JSON.stringify({ _revision: 2, settings }));
    const data = { classes: ["remaining"], settings: {}, syncOptions: { settings: false } };
    f.respond = () => json({ data });
    const view = await mount(t, () => read(f, "userData"));
    assert.equal(view.current.data.settings.activeClassId, "remaining");
    assert.equal(view.current.data.settings.language, "it");
    await f.outbox.enqueue(managed, key, "/api/account", { settings }, 2);
    data.classes = [];
    await view.act(view.current.load);
    assert.equal(view.current.data.settings.activeClassId, "");
    await view.act(() => view.current.save({ ...view.current.data,
        settings: { ...settings, activeClassId: f.local.localClassId } }));
    await view.act(view.current.load);
    assert.equal(view.current.data.settings.activeClassId, f.local.localClassId);
});

test("confirmed removal cancels reads, forgets only this member's copy and retains queued work", async t => {
    const f = school();
    await f.ready;
    const id = "shared";
    const key = f.keys.lessonData.app + ":" + id;
    const current = f.outbox.cacheKeyFor(key, managed);
    const other = { ...managed, userid: "different" };
    const separate = f.outbox.cacheKeyFor(key, other);
    const original = { _id: id, title: "Optics", _revision: 2 };
    f.respond = () => json({ data: original });
    const view = await mount(t, () => read(f, "lessonData", id, { lessonid: id }));
    assert.equal(view.current.data.title, original.title);
    await view.act(() => f.sync.forgetSharedRecord(guest, key));
    await view.act(() => f.sync.forgetSharedRecord(other, key));
    assert.ok(f.storage.has(current));
    assert.equal(view.current.data.title, original.title);

    f.storage.set(separate, "unchanged");
    await f.outbox.enqueue(managed, current, f.keys.lessonData.db, { lessonid: id, title: "Draft" }, 2);
    const { promise, resolve } = Promise.withResolvers();
    f.respond = () => promise;
    let loading;
    await view.act(() => { loading = view.current.load(); });
    assert.equal(view.current.loading, true);
    await view.act(() => f.sync.forgetSharedRecord(managed, key));
    await view.act(async () => {
        resolve(json({ data: original }));
        await loading;
    });
    assert.equal(view.current.data._loaded, false);
    assert.equal(view.current.loading, false);
    assert.equal(view.current.error, null);
    assert.equal(f.requests.length, 2);
    assert.equal(f.storage.has(current), false);
    assert.equal(f.storage.get(separate), "unchanged");
    assert.equal((await f.outbox.pendingChanges(managed))[0].body.title, "Draft");
});

test("checking live access refreshes only restricted work and recovers after an outage", async t => {
    const f = school();
    await f.ready;
    const ids = ["private", "public"];
    f.respond = ({ body }) => json({
        onlineOnly: body.lessonid === "private",
        data: { _id: body.lessonid, title: body.lessonid + " topic", subjectid: "art" },
    });
    const view = await mount(t, () => f.linked.useLinkedRecords(f.keys.lessonData, "lessonid", ids), value => value.loaders);
    assert.equal(view.current.records.length, 2);
    const parent = f.keys.subjectData.app + ":art";
    const refreshed = [];
    t.after(f.sync.watchRefresh(key => refreshed.push(key)));
    const publicItem = view.current.map.public;
    const key = f.outbox.cacheKeyFor(f.keys.lessonData.app + ":private", managed);
    f.requests.length = 0;
    f.storage.set(key, JSON.stringify({ title: "An earlier public copy" }));
    f.respond = () => json({}, 503);
    await view.act(f.sync.recheckLiveWork);
    assert.equal(view.current.map.private, undefined);
    assert.equal(view.current.map.public, publicItem);
    assert.equal(f.storage.has(key), false);
    assert.deepEqual(refreshed, []);

    f.respond = () => json({ onlineOnly: true, data: { _id: "private", title: "New topic", subjectid: "art" } });
    await view.act(f.sync.recheckLiveWork);
    assert.equal(view.current.map.private.title, "New topic");
    f.respond = () => json({}, 404);
    await view.act(f.sync.recheckLiveWork);
    assert.deepEqual(refreshed, [parent]);
    assert.deepEqual([...view.current.missing], ["private"]);
    await view.act(f.sync.recheckLiveWork);
    assert.deepEqual(f.requests.map(({ body }) => body.lessonid), ["private", "private", "private"]);
    assert.equal(view.current.map.public, publicItem);
});

test("a removed reference cannot momentarily restore a restricted title when it reappears", async t => {
    const f = school();
    await f.ready;
    const ids = ["private"];
    f.respond = () => json({ onlineOnly: true, data: { _id: "private", title: "Private" } });
    const view = await mount(t, () => f.linked.useLinkedRecords(f.keys.homeworkData, "homeworkid", ids), value => value.loaders);
    assert.equal(view.current.map.private.title, "Private");
    ids.pop();
    await view.render();
    let finish;
    f.respond = () => new Promise(resolve => { finish = resolve; });
    ids.push("private");
    await view.render();
    assert.equal(view.current.map.private, undefined);
    assert.equal(view.current.loading, true);
    await view.act(() => finish(json({}, 403)));
    assert.equal(view.current.loading, false);
    assert.equal(view.current.map.private, undefined);
});

test("overlapping focus events bound live checks and omit unmounted readers", async () => {
    const f = school();
    await f.ready;
    let active = 0;
    let most = 0;
    const visited = [];
    let release;
    const wait = new Promise(resolve => { release = resolve; });
    const readers = Array.from({ length: 10 }, (_, index) => f.sync.watchLiveWork(async () => {
        most = Math.max(most, ++active);
        visited.push(index);
        await wait;
        active--;
    }));
    const first = f.sync.recheckLiveWork();
    const next = f.sync.recheckLiveWork();
    readers[6]();
    release();
    await Promise.all([first, next]);
    assert.equal(most, 4);
    assert.deepEqual(visited, [0, 1, 2, 3, 4, 5, 7, 8, 9]);
    for (const stop of readers) stop();
    await f.sync.recheckLiveWork();
    assert.equal(visited.length, 9);
});

test("an interrupted cached copy can reopen the accepted draft before reconnecting", async t => {
    const f = school();
    await f.ready;
    f.network.serverPath = null;
    const id = "class-local";
    const key = f.outbox.cacheKeyFor(f.keys.classData.app + ":" + id, managed);
    const original = { _id: id, name: "Original", _revision: 2, teachers: ["a"] };
    f.storage.set(key, JSON.stringify(original));
    const view = await mount(t, () => read(f, "classData", id, { classid: id }));
    const first = view.current;
    const put = f.storage.set.bind(f.storage);
    f.storage.set = (target, value) => {
        if (target === key) throw new Error("Quota exceeded");
        return put(target, value);
    };
    assert.equal(await view.act(() => first.save({ ...original, name: "Updated" })), null);
    f.storage.set = put;
    assert.equal(JSON.parse(f.storage.get(key)).name, "Original");
    const [queued] = await f.outbox.pendingChanges(managed);
    await view.act(view.current.load);
    assert.equal(view.current.data.name, "Updated");
    assert.equal(view.current.data._pendingId, queued.id);
    assert.equal(await view.act(() => first.save({ ...original, name: "Stale" })), null);
    assert.equal((await f.outbox.pendingChanges(managed))[0].id, queued.id);

    f.network.serverPath = origin;
    f.respond = ({ path }) => path.endsWith("/update") ? json({ revision: 3 }) : json({ data: {
        ...original, name: "Updated", _revision: 3,
    } });
    await view.act(() => f.sync.syncNow());
    assert.equal(JSON.parse(f.storage.get(key))._pendingId, undefined);
    assert.equal(f.requests.find(request => request.path.endsWith("/update")).body._pendingId, undefined);
});

test("a late shared read keeps a newer receipt but uses the fresh roster", async t => {
    const f = school();
    await f.ready;
    const id = "class-room";
    const key = f.outbox.cacheKeyFor(f.keys.classData.app + ":" + id, managed);
    const original = { _id: id, name: "Original", _revision: 2, teachers: ["current"] };
    f.storage.set(key, JSON.stringify(original));
    f.respond = () => {
        f.storage.set(key, JSON.stringify({ ...original, name: "Changed", _revision: 3, teachers: ["old"] }));
        return json({ data: original });
    };
    const view = await mount(t, () => read(f, "classData", id, { classid: id }));
    assert.equal(view.current.data.name, "Changed");
    assert.equal(view.current.data._revision, 3);
    assert.deepEqual(JSON.parse(f.storage.get(key)).teachers, ["current"]);
});

test("offline shared work returns no invented ID and reconnect sends one durable creation", async t => {
    const f = school();
    await f.ready;
    f.network.serverPath = null;
    const view = await mount(t, () => f.manager.useDBitem(f.keys.lessonData.db, {}, { classid: "group" }));
    const fields = { title: "Angles", subjectid: "geometry", audience: [] };
    assert.equal(await view.act(() => view.current.create(fields)), null);
    assert.ok(view.current.queued);
    assert.equal(f.requests.length, 0);
    const [item] = await f.outbox.pendingChanges(managed);
    assert.equal(item.path, "/api/classes/lessons");
    assert.equal(item.body.classid, "group");
    assert.equal(item.body.title, "Angles");
    await view.act(() => view.current.create(fields));
    assert.equal((await f.outbox.pendingChanges(managed)).length, 1);
    f.network.serverPath = origin;
    f.respond = () => json({ data: "saved" });
    await f.sync.syncNow();
    assert.equal(f.requests.length, 1);
    assert.match(f.requests[0].path, /\/api\/classes\/lessons\/add$/);
    assert.equal(f.requests[0].body._mutation, item.id);
    assert.equal(f.requests[0].body._revision, undefined);
    assert.equal((await f.outbox.pendingChanges(managed)).length, 0);
});

test("an interrupted managed creation is retried using the original receipt key", async t => {
    const f = school();
    await f.ready;
    const view = await mount(t, () => f.manager.useDBitem(f.keys.classData.db, {}));
    f.respond = () => json({ error: "Try later" }, 503);
    await view.act(() => view.current.create({ name: "Group 6" }));
    const id = f.requests.at(-1).body._mutation;
    assert.ok(view.current.queued);
    f.respond = () => json({ data: "class-id" });
    await f.sync.syncNow();
    assert.equal(f.requests.at(-1).body._mutation, id);
    assert.equal((await f.outbox.pendingChanges(managed)).length, 0);
});

test("Create retries keep the submission only for the same owner, form and content", async t => {
    const f = school();
    await f.ready;
    const view = await mount(t, () => f.manager.useDBitem(f.keys.lessonData.db, {}, { classid: "group" }));
    const submit = (title = "Lenses") => view.act(() => view.current.create({ title, subjectid: "physics" }));
    const last = () => f.requests.at(-1).body._mutation;

    f.respond = () => { throw new Error("Response interrupted"); };
    assert.equal(await submit(), null);
    const attempt = last();
    assert.match(attempt, /^[0-9a-f-]{36}$/);
    // A session renewal for the same owner can happen between taps.
    await f.changeAccount({ ...managed, token: "renewed" });
    await view.render();
    await submit();
    assert.equal(last(), attempt);
    await submit("Refraction");
    assert.notEqual(last(), attempt);
    const changed = last();
    await f.changeAccount({ ...managed, userid: "second", token: "different" });
    await view.render();
    await submit("Refraction");
    assert.notEqual(last(), changed);
    const retry = last();
    f.respond = () => json({ data: "saved" });
    assert.equal(await submit("Refraction"), "saved");
    assert.equal(last(), retry);
    assert.equal(await submit("Refraction"), "saved");
    assert.notEqual(last(), retry);
    assert.ok([...f.storage.values()].every(value => !value.includes("Refraction")));
});

test("a large class shares four reads, skips withdrawn rows and lets an open record through", async t => {
    const f = school();
    await f.ready;
    const ids = Array.from({ length: 240 }, (_, index) => "task-" + index);
    const pending = new Map();
    let peak = 0;
    f.respond = ({ body, signal }) => {
        if (body.lessonid) return json({ data: { _id: body.lessonid } });
        const id = body.homeworkid;
        return new Promise((resolve, reject) => {
            pending.set(id, response => {
                pending.delete(id);
                resolve(response ?? json({ data: { _id: id } }));
            });
            peak = Math.max(peak, pending.size);
            signal?.addEventListener("abort", () => {
                pending.delete(id);
                reject(new Error("Closed"));
            }, { once: true });
        });
    };
    const view = await mount(t, () => ({
        list: f.linked.useLinkedRecords(f.keys.homeworkData, "homeworkid", ids),
        detail: read(f, "lessonData", "open", { lessonid: "open" }),
    }), ({ list }) => list.loaders);

    assert.equal(view.current.detail.data._id, "open");
    assert.equal(view.current.list.loading, true);
    assert.equal(peak, 4);
    assert.deepEqual([...pending.keys()], ids.slice(0, 4));
    const first = f.requests.find(request => request.body.homeworkid === ids[0]);
    ids.splice(4, 230);
    ids.shift();
    await view.render();
    assert.equal(first.signal.aborted, true);
    assert.deepEqual([...pending.keys()], ids.slice(0, 4));
    await view.act(() => pending.get(ids[0])(json({}, 403)));
    assert.deepEqual([...pending.keys()], ids.slice(1, 5));
    while (pending.size) await view.act(() => [...pending.values()].reverse().forEach(finish => finish()));
    assert.equal(peak, 4);
    assert.equal(f.requests.length, ids.length + 2);
    assert.equal(view.current.list.loading, false);
    assert.deepEqual([...view.current.list.missing], ids.slice(0, 1));
    assert.deepEqual(Array.from(view.current.list.records, item => item._id), ids.slice(1));
});

test("switching accounts while a class loads never sends its pending IDs to the next account", async t => {
    const f = school();
    await f.ready;
    const ids = Array.from({ length: 30 }, (_, index) => "old-" + index);
    const delayed = [];
    f.respond = ({ body }) => body.lessonid === "new" ? json({ data: { _id: "new" } })
        : new Promise(resolve => delayed.push(() => resolve(json({ data: { _id: body.lessonid } }))));
    const view = await mount(t, () => f.linked.useLinkedRecords(f.keys.lessonData, "lessonid", ids), value => value.loaders);
    assert.equal(delayed.length, 4);

    await view.act(() => f.changeAccount({ ...managed, token: "session-b", userid: "second" }));
    assert.ok(f.requests.every(request => request.signal.aborted));
    ids.splice(0, ids.length, "new");
    await view.render();
    await view.act(() => delayed.splice(0).forEach(finish => finish()));
    assert.equal(f.requests.length, 5);
    assert.equal(f.requests.at(-1).headers.Authorization, "Bearer session-b");
    assert.deepEqual(Array.from(view.current.records, item => item._id), ["new"]);
    assert.equal(f.storage.has(f.outbox.cacheKeyFor(f.keys.lessonData.app + ":old-0", managed)), false);
});

test("reusing a list preserves row order and connectivity still hides live-only records", async t => {
    const f = school();
    await f.ready;
    f.respond = ({ body }) => json({ onlineOnly: body.lessonid === "8", data: { _id: body.lessonid } });
    const ids = ["8", "2", "1"];
    const view = await mount(t, () => f.linked.useLinkedRecords(f.keys.lessonData, "lessonid", [...ids]),
        value => value.loaders, f.withConnection);
    const first = view.current;
    await view.render();
    assert.equal(view.current.records, first.records);
    assert.equal(view.current.loaders, first.loaders);
    assert.deepEqual(Array.from(first.records, row => row._id), ids);
    ids.reverse();
    await view.render();
    assert.equal(f.requests.length, 3);
    assert.deepEqual(Array.from(view.current.records, row => row._id), ids);
    f.network.serverPath = null;
    await view.render();
    assert.deepEqual([...view.current.missing], ["8"]);
    assert.deepEqual(Array.from(view.current.records, row => row._id), ["1", "2"]);
    assert.equal(f.requests.length, 3);
});

test("cancelled or failed class reads release their slot even during handoff", async () => {
    const f = school();
    await f.ready;
    const { readLinkedRecord } = f.adapters["./recordReads"];
    const closed = new AbortController();
    closed.abort();
    await readLinkedRecord(closed.signal, () => assert.fail("Already closed"));
    const active = new AbortController();
    const jobs = Array.from({ length: 4 }, () => Promise.withResolvers());
    const running = jobs.map(job => readLinkedRecord(active.signal, () => job.promise));
    const failed = assert.rejects(running[2], /offline/);
    const switched = new AbortController();
    const pending = readLinkedRecord(switched.signal, () => assert.fail("Left during handoff"));
    const next = readLinkedRecord(active.signal, async () => "ready");
    jobs[0].resolve();
    await Promise.resolve();
    switched.abort();
    assert.equal(await pending, undefined);
    assert.equal(await next, "ready");
    jobs[1].resolve();
    jobs[2].reject(new Error("offline"));
    jobs[3].resolve();
    await Promise.all([running[0], running[1], failed, running[3]]);
});
