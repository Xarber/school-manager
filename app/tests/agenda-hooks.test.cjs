const test = require("node:test");
const assert = require("node:assert/strict");
const React = require("react");
const { school, managed, guest, json } = require("./schoolFixture.cjs");
const mount = require("./render.cjs");

// Exercise the same nested providers as RootLayout. Only platform I/O and
// the server response are substituted, so stale links surface in the agenda.
async function install(t, fixture) {
    const { include } = fixture;
    await fixture.ready;
    const context = name => include("data/" + name + "Context.tsx", "./" + name + "Context", "@/data/" + name + "Context");
    const account = context("AccountData");
    const debug = context("DebugData");
    const user = context("UserData");
    include("data/linkedRecords.tsx", "./linkedRecords");
    include("utils/useSchoolApi.ts", "@/utils/useSchoolApi");
    const entries = include("data/personal.ts", "./personal");
    const personal = context("Personal");
    const group = context("Class");
    const classmates = context("ClassmateData");
    const subjects = context("SubjectMap");
    const notices = context("ComunicationMap");
    const lessons = context("LessonMap");
    const schedules = context("LessonSchedule");
    const tasks = context("HomeworkMap");
    include("utils/schoolDates.ts", "@/utils/schoolDates");
    include("data/agenda.ts", "./agenda");
    include("data/search.ts", "./search");
    const { useAgenda } = fixture.read("data/useAgenda.ts");
    const { useSearch } = fixture.read("data/useSearch.ts");
    const providers = [
        account.AccountDataProvider, debug.DebugDataProvider, user.UserDataProvider,
        personal.PersonalProvider, group.ClassDataProvider, classmates.ClassmateDataProvider,
        subjects.SubjectDataProvider, notices.ComunicationDataProvider, lessons.LessonDataProvider,
        schedules.LessonScheduleDataProvider, tasks.HomeworkDataProvider,
    ];
    const wrap = child => providers.reduceRight((inside, provider) => React.createElement(provider, {}, inside), child);
    const view = await mount(t, () => ({
        agenda: useAgenda(), search: useSearch(), personal: personal.usePersonal(),
        user: user.useUserData(), group: group.useClassData(), classmates: classmates.useClassmateData(),
        notices: notices.useComunicationData(), debug: debug.useDebugData(), account: account.useAccountData(),
    }), undefined, wrap);
    return Object.assign(view, { entries });
}

test("offline agenda and search receive new tasks, completion and personal records without restarting", async t => {
    const f = school(guest);
    f.network.serverPath = null;
    const app = await install(t, f);
    const classid = f.local.localClassId;
    assert.equal(app.current.agenda.local, true);
    assert.equal(app.current.agenda.canEdit, true);
    assert.equal(app.current.agenda.loading, false);
    const subjectid = await app.act(() => f.local.createLocalClassItem("subject", { classid, name: "Music" }, f.keys));
    const date = "2030-09-10T09:00:00.000Z";
    const assignment = await app.act(() => f.local.createLocalClassItem("homework",
        { classid, subjectid, title: "Composition", dueDate: date }, f.keys));
    assert.equal(app.current.agenda.items[0].id, assignment);
    assert.equal(app.current.agenda.items[0].subject, "Music");
    await app.act(() => f.local.setLocalHomeworkDone(f.keys.homeworkData.app, assignment, true));
    assert.equal(app.current.agenda.items[0].completed, true);
    await app.act(() => app.current.personal.save({
        ...app.entries.newEntry("goal", classid, subjectid, new Date(date)), title: "Practice", progress: 10,
    }));
    assert.equal(app.current.agenda.items.length, 2);
    assert.ok(app.current.search.rows.some(item => item.title === "Composition"));
    assert.ok(app.current.search.rows.some(item => item.title === "Practice" && item.personal));
    await app.act(app.current.agenda.reload);
    assert.equal(app.current.agenda.incomplete, false);
    assert.equal(app.current.agenda.items.length, 2);
    assert.equal(f.requests.length, 0);
});

test("a confirmed exam time flows into the agenda, restricted data and personal records stay with the student", async t => {
    const f = school();
    const classid = "class-a";
    const booked = "2030-10-14T09:30:00.000Z";
    const other = { _id: "other", name: "Alex" };
    const student = { _id: managed.userid, name: "Example" };
    const exam = { _id: "exam", scheduled: true, isExam: true, title: "Oral", date: "2030-10-12",
        time: "09:30:00Z", schedule: "dates", priorityOnly: true };
    const course = { ...f.keys.subjectData.default, _id: "science", name: "Science", lessons: ["exam"] };
    const group = { ...f.keys.classData.default, _id: classid, name: "Class", students: [student, other],
        subjects: [course._id], comunications: ["notice"] };
    const user = { ...f.keys.userData.default, userid: managed.userid, userInfo: student, classes: [classid],
        settings: { ...f.keys.userSettings.default, activeClassId: classid } };
    const documents = {
        "/api/account/get": { data: user },
        "/api/debug/get": { data: { firstLaunch: true } },
        "/api/classes/get": { data: group },
        "/api/classes/subjects/get": { data: course },
        "/api/classes/comunications/get": { data: { _id: "notice", title: "Check in" } },
        "/api/classes/lessons/get": { onlineOnly: true, data: exam },
        "/api/classes/scheduled/get": { onlineOnly: true, data: { dates: [{ day: booked, students: [student._id] }] } },
        "/api/personal/list": { data: [] },
        "/api/account/sync": { data: { planner: false, study: false, settings: true } },
    };
    f.respond = ({ path }) => documents[path] ? json(documents[path]) : json({}, 404);
    const app = await install(t, f);
    assert.equal(app.current.debug.data.firstLaunch, true);
    assert.equal(app.current.agenda.loading, false);
    assert.equal(app.current.agenda.canEdit, false);
    assert.equal(app.current.agenda.items[0].date.toISOString(), booked);
    assert.equal(app.current.agenda.items[0].booked, true);
    assert.equal(app.current.notices.comunications[0].title, "Check in");
    assert.equal(app.current.classmates.classmates.length, 1);
    assert.equal(app.current.classmates.classmateMap.other.name, "Alex");
    assert.equal(app.current.search.rows.some(row => row.title === "Oral"), false);
    const draft = { ...app.entries.newEntry("session", classid), title: "Read a chapter", minutes: 25 };
    const old = app.current.personal;
    await app.act(() => old.save(draft));
    assert.equal(app.current.personal.entries[0].pending, true);
    assert.ok(!f.requests.some(req => req.path === "/api/personal/update"));
    assert.equal(app.current.agenda.items.length, 2);
    f.network.serverPath = null;
    await app.render();
    assert.equal(app.current.agenda.items.some(item => item.id === "exam"), false);
    await app.act(() => f.changeAccount(guest));
    assert.equal(app.current.agenda.local, true);
    assert.equal(app.current.personal.entries.length, 0);
    assert.equal(app.current.search.rows.some(row => row.title === draft.title), false);
    assert.equal(app.current.notices.comunications.length, 0);
    await assert.rejects(() => old.save(draft), /Account changed/);
});
