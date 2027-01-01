const test = require("node:test");
const assert = require("node:assert/strict");
const { school, managed, guest, origin, json } = require("./schoolFixture.cjs");
const mount = require("./render.cjs");

test("Account Overview refreshes profile and photo, masks protected information and separates sessions", async t => {
    const f = school();
    await f.ready;
    const person = { given_name: "Marc", family_name: "Sample", preferred_username: "marc", email: "sample@example.test" };
    const image = "data:image/jpeg;base64,AAAA";
    let status = "active";
    f.respond = ({ path }) => {
        if (path.endsWith("/connection")) return json({ status, accountTotals: true });
        if (path.endsWith("/profile")) return json({ profile: person });
        if (path.endsWith("/avatar")) return json({ photo: image });
        return json({ data: { storage: { used: 100, capacity: 200 }, connectedApps: 2 } });
    };
    f.include("utils/managedProfile.ts", "./managedProfile");
    const { useManagedProfile } = f.read("utils/useManagedProfile.ts");
    const view = await mount(t, useManagedProfile);
    assert.ok(f.requests.every(request => request.method === "GET"));
    assert.equal(view.current.profile.name, "Marc Sample");
    assert.equal(view.current.profile.username, person.preferred_username);
    assert.equal(view.current.profile.photo.uri, image);
    assert.equal(view.current.summary.connectedApps, 2);
    status = "email_reauthorization_required";
    await view.act(f.foreground);
    assert.equal(view.current.reauthorize, true);
    assert.equal(view.current.profile.photo, undefined);
    assert.equal(view.current.summary, undefined);
    status = "active";
    person.family_name = "Example";
    await view.act(view.current.reload);
    assert.equal(view.current.profile.name, "Marc Example");
    assert.equal(view.current.profile.photo.uri, image);
    f.respond = () => json({ code: "REAUTHORIZE" }, 403);
    await view.act(view.current.reload);
    assert.equal(view.current.reauthorize, true);

    f.respond = () => { throw new Error("offline"); };
    f.user = { userid: managed.userid, userInfo: { username: "marc", name: "Marc", surname: "Example" } };
    await f.changeAccount({ ...managed, token: "next", userid: "second" });
    await view.render();
    assert.ok(view.current.error);
    assert.equal(view.current.profile, null);
    f.user = { ...f.user, userid: "second", userInfo: { username: "other", name: "Second", surname: "Example" } };
    await view.render();
    assert.equal(view.current.profile.name, "Second Example");
    assert.equal(view.current.summary, undefined);
    await f.changeAccount(guest);
    await view.render();
    assert.equal(view.current.profile, null);
});

test("the open notice board uses the selected class roster without changing Home", async t => {
    const f = school();
    await f.ready;
    const { useRoster, useClassRoles } = f.read("data/useRegister.ts");
    const other = { _id: "class-b", teachers: [{ _id: "student" }], students: [] };
    const view = await mount(t, () => ({ home: useRoster(), open: useClassRoles(other) }));
    assert.ok(view.current.home.student && !view.current.home.teacher);
    assert.ok(view.current.open.teacher && !view.current.open.student);
    other.teachers = [];
    await view.render();
    assert.ok(!view.current.open.student && !view.current.open.teacher);
    other.students = ["student"];
    await view.render();
    assert.ok(view.current.open.student && !view.current.open.teacher);
    other._id = f.keys.classData.offline;
    await view.render();
    assert.equal(view.current.open.student, false);
    other._id = "class-b";
    await f.changeAccount(guest);
    await view.render();
    assert.equal(view.current.open.student, false);
    assert.equal(f.group._id, "class-a");
    assert.equal(f.requests.length, 0);
});

test("only students cache their own grades, with a stale marker and immediate removal on access denial", async t => {
    const f = school();
    await f.ready;
    const { useRoster, useOwnRegister } = f.read("data/useRegister.ts");
    const row = { _id: "grade", score: 9 };
    f.respond = () => json({ data: [row] });
    const view = await mount(t, () => ({ ...useRoster(), ...useOwnRegister("grades") }));
    assert.equal(view.current.student, true);
    assert.equal(view.current.teacher, false);
    assert.equal(view.current.rows[0].score, 9);
    const captured = view.current.captured;
    const key = [...f.storage.keys()].find(id => id.includes(":register:"));
    assert.ok(key && key.includes(managed.userid));
    f.network.serverPath = null;
    await view.render();
    assert.equal(view.current.cached, true);
    assert.equal(view.current.captured, captured);
    f.network.serverPath = origin;
    f.respond = () => json({ error: "No access" }, 403);
    await view.render();
    assert.equal(view.current.rows.length, 0);
    assert.equal(view.current.error, "No access");
    assert.equal(f.storage.has(key), false);

    f.storage.set(key, "corrupt");
    f.respond = () => json({ data: [{ ...row, score: 8 }] });
    await view.act(view.current.reload);
    assert.equal(view.current.rows[0].score, 8);
    f.user = { userInfo: { _id: "teacher" } };
    await view.render();
    assert.equal(view.current.teacher, true);
    assert.equal(view.current.student, false);
    assert.equal(view.current.rows.length, 0);
    f.group = { ...f.group, _id: f.local.localClassId };
    await view.render();
    assert.equal(view.current.local, true);
    assert.equal(view.current.teacher, false);
    assert.equal(view.current.students[0]._id, "student");
});

test("class changes cancel older reads and a disabled request cannot expose earlier results", async t => {
    const f = school();
    await f.ready;
    const { useSchoolQuery } = f.read("utils/useSchoolQuery.ts");
    const first = Promise.withResolvers();
    let classid = "one";
    let enabled = true;
    f.respond = ({ body }) => body.classid === "one" ? first.promise : json({ data: body.classid });
    const view = await mount(t, () => useSchoolQuery("classes/get", { classid }, enabled));
    assert.equal(view.current.loading, true);
    classid = "two";
    await view.render();
    assert.equal(f.requests[0].signal.aborted, true);
    assert.equal(view.current.data.data, classid);
    await view.act(() => first.resolve(json({ data: "one" })));
    assert.equal(view.current.data.data, "two");
    f.respond = () => json({ code: "MAINTENANCE", error: "Internal reason" }, 503);
    await view.act(view.current.reload);
    assert.equal(view.current.error, "hosting.maintenance");
    assert.equal(view.current.data, undefined);
    enabled = false;
    await view.render();
    assert.equal(view.current.error, undefined);
    assert.equal(view.current.loading, false);
    assert.equal(f.requests.length, 3);
});

test("only an explicit full queue signal can spread first page retries", async t => {
    const f = school();
    await f.ready;
    const view = await mount(t, () => f.schoolApi.useSchoolApi());
    for (const [status, code, slowPolling, expected] of [
        [503, "STORAGE_BUSY", true, true], [503, "STORAGE_BUSY", undefined, false],
        [429, "STORAGE_BUSY", true, false], [503, "MAINTENANCE", true, false], [503, "STORAGE_BUSY", "true", false],
    ]) {
        f.respond = () => json({ code, slowPolling }, status);
        await assert.rejects(view.current("chat/messages", {}), error =>
            error.status === status && error.code === code && error.slowPolling === expected);
    }
});

test("action locks, file uploads, retries, expired credentials and incorrect servers are handled safely", async t => {
    const f = school();
    await f.ready;
    const { useSchoolAction } = f.read("utils/useSchoolQuery.ts");
    const view = await mount(t, useSchoolAction);
    const file = new FormData();
    file.set("classid", "example");
    const upload = Promise.withResolvers();
    f.respond = () => upload.promise;
    let pending;
    await view.act(() => {
        pending = view.current.run(() => view.current.request("resources", file));
        void view.current.run(() => view.current.request("resources", file));
    });
    assert.equal(view.current.busy, true);
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].headers["Content-Type"], undefined);
    assert.equal(f.requests[0].body, file);
    await view.act(async () => {
        await f.changeAccount({ ...managed, token: "next" });
        upload.resolve(json({ data: "previous" }));
        assert.equal(await pending, undefined);
    });
    assert.equal(view.current.error, "commonActions.unavailable");
    assert.equal(view.current.busy, false);
    await view.act(view.current.clear);
    assert.equal(view.current.error, "");
    f.respond = () => new Response("No access", { status: 403 });
    await view.act(() => view.current.run(() => view.current.request("booking", {}), e => e.status === 403 ? "denied" : undefined));
    assert.equal(view.current.error, "denied");
    f.network.serverPath = "https://different.school.example";
    await view.render();
    await assert.rejects(view.current.request("booking"), { status: 0 });
    assert.equal(f.requests.length, 2);
});

test("late sign-out responses leave the next account and drafts intact", async () => {
    const f = school();
    await f.ready;
    f.include("data/sync.ts", "@/data/sync");
    const { endSession } = f.read("utils/endSession.ts");
    const logout = Promise.withResolvers();
    f.respond = () => logout.promise;
    const done = endSession(managed, origin);
    const replacement = { ...managed, userid: "second", token: "next" };
    await f.changeAccount(replacement);
    logout.resolve(json({ revoked: true }));
    assert.equal(await done, true);
    const account = f.adapters["@/utils/accountStorage"];
    assert.equal((await account.readAccount(f.keys.accountData.app)).token, replacement.token);
    f.respond = () => { throw new Error("Offline"); };
    assert.equal(await endSession(replacement, origin), false);
    assert.equal((await account.readAccount(f.keys.accountData.app)).active, false);
    assert.equal(await endSession(guest, null), false);
});

test("the local sign-out notice belongs only to the session that just ended", async t => {
    const f = school();
    await f.ready;
    f.adapters["@/data/sync"] = f.sync;
    f.include("utils/endSession.ts", "./endSession");
    const { useSignOut } = f.read("utils/useSignOut.ts");
    let confirmed = 0;
    const view = await mount(t, () => useSignOut(() => confirmed++));

    f.network.serverPath = null;
    await view.act(view.current.signOut);
    f.account = guest;
    await view.render();
    assert.equal(view.current.warning, "accountSync.revokedLocally");
    assert.equal(confirmed, 0);

    await f.changeAccount({ ...managed, userid: "second", token: "next" });
    f.network.serverPath = origin;
    await view.render();
    assert.equal(view.current.warning, undefined);
    f.respond = () => json({ revoked: true });
    await view.act(view.current.signOut);
    f.account = guest;
    await view.render();
    assert.equal(confirmed, 1);
    assert.equal(view.current.warning, undefined);
});

test("failed local sign-out keeps the account visible and reports a storage problem", async t => {
    const f = school();
    await f.ready;
    const { useSignOut } = f.read("utils/useSignOut.ts", {
        "./endSession": { endSession: async () => { throw new Error("Cannot write"); } },
    });
    const view = await mount(t, () => useSignOut(assert.fail));
    await view.act(view.current.signOut);
    assert.equal(view.current.warning, "accountSync.sessionFailed");
    assert.equal(f.account, managed);
});

test("a fresh role triggers a quiet profile refresh without promoting the local user", async t => {
    const f = school();
    await f.ready;
    f.include("utils/useSchoolQuery.ts", "@/utils/useSchoolQuery");
    const { useSchoolRole } = f.read("data/useSchoolRole.ts");
    const changes = [];
    t.after(f.sync.watchRefresh(key => changes.push(key)));
    f.user.userInfo.role = "student";
    let enabled = false;
    let role = "student";
    f.respond = request => {
        assert.equal(request.method, "GET");
        return json({ role });
    };
    const view = await mount(t, () => useSchoolRole(enabled));
    assert.equal(f.requests.length, 0);
    enabled = true;
    await view.render();
    assert.equal(view.current.data.role, "student");
    assert.deepEqual(changes, []);
    role = "teacher";
    await view.act(view.current.reload);
    assert.deepEqual(changes, [f.keys.userData.app]);
    assert.equal(f.user.userInfo.role, "student");
    f.user.userInfo.role = role;
    await view.render();
    await view.act(view.current.reload);
    assert.equal(changes.length, 1);
    f.respond = () => json({ error: "Access changed" }, 403);
    await view.act(view.current.reload);
    assert.equal(view.current.data, undefined);
    assert.equal(changes.length, 1);
});

test("legacy security can only read and manage its own keys and sessions on the active server", async t => {
    const f = school({ ...managed, xcenter: false });
    await f.ready;
    f.respond = () => json({ data: [], canManage: true });
    const { useSchoolAction, useSchoolQuery } = f.read("utils/useSchoolQuery.ts");
    const view = await mount(t, () => ({
        keys: useSchoolQuery("passkeys/get", {}, true, "legacySecurity"),
        normal: useSchoolAction(),
        old: useSchoolAction("legacySecurity"),
    }));
    assert.equal(view.current.keys.data.canManage, true);
    for (const path of ["account/sessions", "account/sessions/revoke", "passkeys/rename", "passkeys/delete"]) {
        await view.current.old.request(path);
    }
    await assert.rejects(view.current.normal.request("classes/get"));
    await assert.rejects(view.current.old.request("classes/get"));
    await assert.rejects(view.current.old.request("passkeys/add"));
    assert.equal(f.requests.length, 5);
    f.respond = () => json({ error: "server detail", code: "VERIFY_LEGACY" }, 403);
    await assert.rejects(view.current.old.request("passkeys/delete"), error =>
        error.code === "VERIFY_LEGACY" && !error.message.includes("server detail"));
    await f.changeAccount(managed);
    await view.render();
    await assert.rejects(view.current.old.request("account/sessions"));
    assert.equal(view.current.keys.data, undefined);
    assert.equal(f.requests.length, 6);
});

test("a teacher's confirmed register changes wait for a matching receipt and stop on revocation", async t => {
    const f = school();
    await f.ready;
    const { useConfirmedDelivery } = f.read("data/useConfirmedDelivery.ts");
    const { attendanceSubmission, gradeSubmission } = f.read("data/register.ts");
    const { usePendingList } = f.read("data/usePendingChanges.ts");
    const classid = "a".repeat(24);
    const subjectid = "b".repeat(24);
    const userid = "c".repeat(24);
    const result = { classid, userid, subjectid, grade: 8, expectedMaximum: 10, type: "oral", title: "Light", description: "" };
    const mark = { classid, date: "2027-01-19", marks: { [userid]: "late" }, emptyOnly: true };
    let refreshed = 0;
    const view = await mount(t, () => ({
        grade: useConfirmedDelivery(gradeSubmission), attendance: useConfirmedDelivery(attendanceSubmission),
        pending: usePendingList(item => item.body.classid === classid, () => refreshed++),
    }));
    const pending = () => view.current.pending.items;
    f.respond = () => json({}, 403);
    await assert.rejects(view.current.grade(result), error => error.status === 403);
    assert.equal(pending().length, 0);
    f.respond = () => json({ receipt: "someone-else" });
    assert.equal(await view.act(() => view.current.grade(result)), "pending");
    assert.equal(pending()[0].id, f.requests.at(-1).body._mutation);
    assert.equal(pending()[0].body.expectedMaximum, 10);
    f.network.serverPath = null;
    await view.render();
    assert.equal(await view.act(() => view.current.attendance(mark)), "pending");
    assert.equal(pending().length, 2);
    const restored = f.read("data/outbox.ts");
    const { randomUUID } = require("node:crypto");
    await assert.rejects(restored.queueSubmission(managed, attendanceSubmission, mark, randomUUID()));
    assert.equal((await restored.pendingChanges({ ...managed, userid: "other" })).length, 0);
    assert.equal((await restored.pendingChanges(managed)).length, 2);
    f.network.serverPath = origin;
    await view.render();
    f.respond = ({ body, path }) => path === gradeSubmission ? json({ receipt: body._mutation }) : json({}, 403);
    await view.act(() => f.sync.syncNow(false));
    assert.equal(pending().length, 1);
    assert.equal(pending()[0].issue, "access");
    assert.equal(refreshed, 1);
    const count = f.requests.length;
    await view.act(() => f.sync.syncNow(false));
    assert.equal(f.requests.length, count);
    await view.act(() => f.outbox.cancelSubmission(managed, pending()[0].id));
    assert.equal(refreshed, 2);
    f.respond = ({ body }) => json({ receipt: body._mutation });
    assert.equal(await view.act(() => view.current.attendance(mark)), "published");
    assert.equal(pending().length, 0);
});

test("offline calendar changes stay bound to the exact event version, school and author", async t => {
    const f = school();
    await f.ready;
    const { randomUUID } = require("node:crypto");
    const { useConfirmedDelivery } = f.read("data/useConfirmedDelivery.ts");
    const { queueSubmission, pendingChanges, calendarPath } = f.outbox;
    const view = await mount(t, () => useConfirmedDelivery(calendarPath));
    const event = { title: "Open day", date: "2027-01-16T08:30:00.000Z", location: "Hall", description: "",
        revision: 0, schoolId: "a".repeat(64) };
    const queue = input => queueSubmission(managed, calendarPath, input, randomUUID());
    for (const patch of [{ schoolId: "" }, { title: "" }, { date: "tomorrow" }, { id: "x" }, { revision: 1 },
        { location: 0 }, { description: null }, { remove: true }, { media: [] }]) {
        await assert.rejects(queue({ ...event, ...patch }));
    }

    f.respond = () => json({}, 503);
    assert.equal(await view.current(event), "pending");
    const initial = f.requests[0].body;
    const edit = { ...event, id: randomUUID(), revision: 1 };
    await queue(edit);
    await assert.rejects(queue(edit));
    assert.equal((await pendingChanges(managed)).length, 2);
    f.respond = ({ body }) => body.id ? json({}, 409) : json({ receipt: body._mutation });
    await f.sync.syncNow(false);
    assert.deepEqual(f.requests[1].body, initial);
    const pending = await pendingChanges(managed);
    assert.equal(pending.length, 1);
    assert.equal(pending[0].issue, "conflict");
    assert.equal(pending[0].body.id, edit.id);
});

test("pending notice replies stay private, reject a second answer and wait for their own receipt", async t => {
    const f = school();
    await f.ready;
    const { randomUUID } = require("node:crypto");
    const { usePendingSubmission } = f.read("data/usePendingChanges.ts");
    const { replyPath, queueSubmission, pendingChanges, cancelSubmission } = f.outbox;
    const id = randomUUID();
    const body = { comunicationid: "notice-a", _revision: 2, state: false };
    let refreshed = 0;
    const reload = () => refreshed++;
    const view = await mount(t, () => usePendingSubmission(replyPath, "comunicationid", body.comunicationid, reload));
    const queue = (fields, key = randomUUID()) => queueSubmission(f.account, replyPath, fields, key);
    for (const invalid of [{ _revision: 0 }, { comunicationid: "" }, { message: "extra" }, { state: "yes" }]) {
        await assert.rejects(queue({ ...body, ...invalid }));
    }

    await view.act(() => queue(body, id));
    assert.equal(view.current.item.body.state, false);
    await assert.rejects(queue({ ...body, state: true }));
    f.respond = request => {
        assert.equal(request.path, replyPath);
        assert.deepEqual(request.body, { ...body, _mutation: id });
        return json({ data: "student", receipt: randomUUID() });
    };
    await view.act(() => f.sync.syncNow(false));
    assert.equal((await pendingChanges(f.account)).length, 1);
    f.respond = () => json({ data: "student", receipt: id });
    await view.act(() => f.sync.syncNow(false));
    assert.equal(view.current.item, undefined);
    assert.equal(refreshed, 1);
    await view.act(() => queue({ ...body, state: undefined, message: "Library" }));
    f.respond = () => json({ code: "NOTICE_CHANGED" }, 409);
    await view.act(() => f.sync.syncNow(false));
    assert.equal(view.current.item.issue, "conflict");
    await view.act(() => cancelSubmission(f.account, view.current.item.id));
    assert.equal(refreshed, 2);
});
