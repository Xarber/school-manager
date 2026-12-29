const test = require("node:test");
const assert = require("node:assert/strict");
const React = require("react");
const { school, managed, guest, json } = require("./schoolFixture.cjs");
const mount = require("./render.cjs");

// Exercise the same nested providers as RootLayout. Only platform I/O and
// the server response are substituted, so stale links surface in the agenda.
async function install(t, fixture, screen) {
    const { include } = fixture;
    await fixture.ready;
    const context = name => include("data/" + name + "Context.tsx", "./" + name + "Context", "@/data/" + name + "Context");
    const account = context("AccountData");
    const debug = context("DebugData");
    const user = context("UserData");
    include("data/linkedRecords.tsx", "./linkedRecords");
    include("utils/useSchoolApi.ts", "@/utils/useSchoolApi");
    const entries = include("data/personal.ts", "./personal");
    const { RecordDemandProvider } = include("data/recordDemand.tsx", "./recordDemand");
    const personal = context("Personal");
    const group = context("Class");
    include("data/register.ts", "./register");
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
        RecordDemandProvider, personal.PersonalProvider, group.ClassDataProvider, classmates.ClassmateDataProvider,
        subjects.SubjectDataProvider, notices.ComunicationDataProvider, lessons.LessonDataProvider,
        schedules.LessonScheduleDataProvider, tasks.HomeworkDataProvider,
    ];
    const wrap = child => fixture.withConnection(
        providers.reduceRight((inside, provider) => React.createElement(provider, {}, inside), child)
    );
    const view = await mount(t, screen ? () => screen({ useAgenda, useSearch, user, subjects, notices, tasks, schedules }) : () => ({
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
    await app.act(() => f.local.setLocalHomeworkDone(f.keys, assignment, subjectid, true));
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

test("the clock reuses a guest agenda until work changes, without freezing the overdue count", async t => {
    const f = school(guest);
    f.network.serverPath = null;
    const due = "2030-09-10T09:00:00.000Z";
    let now = Date.parse(due) - 15_000;
    const app = await install(t, f, ({ useAgenda }) => useAgenda("all", now));
    const { homeHighlights } = f.read("data/agenda.ts");
    const classid = f.local.localClassId;
    const subjectid = await app.act(() => f.local.createLocalClassItem("subject", { classid, name: "Music" }, f.keys));
    const id = await app.act(() => f.local.createLocalClassItem("homework",
        { classid, subjectid, title: "Composition", dueDate: due }, f.keys));
    const first = app.current.items;
    assert.equal(homeHighlights(first, now).lateCount, 0);
    now += 30_000;
    await app.render();
    assert.equal(app.current.items, first);
    assert.equal(homeHighlights(app.current.items, now).lateCount, 1);
    await app.act(() => f.local.setLocalHomeworkDone(f.keys, id, subjectid, true));
    assert.notEqual(app.current.items, first);
    assert.equal(homeHighlights(app.current.items, now).lateCount, 0);
});

test("the next seat follows the clock without reloading class data and honors a new reservation", async t => {
    const f = school();
    const classid = "class-a";
    const early = "2030-10-14T09:30:00.000Z";
    const late = "2030-10-14T10:30:00.000Z";
    const student = { _id: managed.userid, name: "Example" };
    const slots = [{ day: early, students: [], availability: 2 }, { day: late, students: [], availability: 2 }];
    const documents = {
        "/api/account/get": { data: { ...f.keys.userData.default, userid: managed.userid, userInfo: student,
            classes: [classid], settings: { ...f.keys.userSettings.default, activeClassId: classid } } },
        "/api/debug/get": { data: {} },
        "/api/classes/get": { data: { ...f.keys.classData.default, _id: classid, students: [student], subjects: ["math"] } },
        "/api/classes/subjects/get": { data: { ...f.keys.subjectData.default, _id: "math", name: "Math", lessons: ["oral"] } },
        "/api/classes/lessons/get": { data: { _id: "oral", scheduled: true, isExam: true, title: "Oral", schedule: "dates" } },
        "/api/classes/scheduled/get": { onlineOnly: true, data: { allowed: true, dates: slots } },
    };
    f.respond = ({ path }) => documents[path] ? json(documents[path]) : json({}, 404);
    let now = Date.parse(early) - 60_000;
    const app = await install(t, f, ({ useAgenda }) => useAgenda("lessons", now));
    const first = app.current.items;
    assert.equal(first[0].date.toISOString(), early);
    assert.equal(first[0].openSeat, true);
    const reads = f.requests.length;
    now += 30_000;
    await app.render();
    assert.equal(app.current.items, first);
    now += 30_000;
    await app.render();
    assert.equal(app.current.items[0].date.toISOString(), late);
    assert.equal(f.requests.length, reads);
    slots[0].students.push(student._id);
    await app.act(app.current.reload);
    assert.equal(app.current.items[0].date.toISOString(), early);
    assert.equal(app.current.items[0].booked, true);
    assert.equal(app.current.items[0].openSeat, false);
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
    assert.equal(app.current.classmates.findMember("other").name, "Alex");
    assert.equal(app.current.classmates.findMember(student).name, "Example");
    assert.equal(app.current.classmates.findMember(undefined), undefined);
    assert.equal(app.current.classmates.findMember("former"), undefined);
    assert.equal(app.current.classmates.classmateMap[student._id], undefined);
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

test("a profile stays light, and each open view requests only its class dependencies", async t => {
    const f = school();
    const settings = { ...f.keys.userSettings.default, activeClassId: "a" };
    const student = { _id: managed.userid, name: "Example" };
    const user = { ...f.keys.userData.default, userid: managed.userid, userInfo: student, classes: ["a", "b"], settings };
    const group = { ...f.keys.classData.default, students: [student], subjects: ["art"], comunications: ["letter"] };
    const course = { ...f.keys.subjectData.default, _id: "art", name: "Art", lessons: ["oral"], homework: ["paint"] };
    f.respond = ({ path, body }) => {
        switch (path) {
            case "/api/account/get": return json({ data: user });
            case "/api/debug/get": return json({ data: {} });
            case "/api/classes/get": return json({ data: { ...group, _id: body.classid } });
            case "/api/classes/subjects/get": return json({ data: course });
            case "/api/classes/homework/get": return json({ data: { _id: "paint", title: "Colour", dueDate: "2030-10-12" } });
            case "/api/classes/comunications/get": return json({ data: { _id: "letter", title: "Letter" } });
            case "/api/classes/lessons/get": return json({ data: { _id: "oral", scheduled: true, schedule: "dates" } });
            case "/api/classes/scheduled/get": return json({ onlineOnly: true, data: { dates: [] } });
            case "/api/personal/list": return json({ data: [] });
            default: return json({}, 404);
        }
    };
    const reads = () => f.requests.map(req => req.path)
        .filter(path => /^\/api\/(classes|personal)\//.test(path));
    let screen = "profile";
    const app = await install(t, f, ({ user, subjects, notices, tasks, schedules }) => ({
        user: user.useUserData(),
        course: subjects.useSubjectData(screen === "timetable"),
        homework: tasks.useHomeworkData(screen === "work"),
        secondReader: tasks.useHomeworkData(screen === "work"),
        exam: schedules.useLessonScheduleData(screen === "seats"),
        notices: notices.useComunicationData(screen === "board"),
    }));
    assert.deepEqual(reads(), []);
    screen = "timetable";
    await app.render();
    assert.deepEqual(reads(), ["/api/classes/get", "/api/classes/subjects/get"]);
    assert.equal(app.current.course.subjectMap.art.name, "Art");
    screen = "work";
    await app.render();
    assert.equal(app.current.secondReader.homeworkMap.paint.title, "Colour");
    assert.deepEqual(reads(), ["/api/classes/get", "/api/classes/subjects/get", "/api/classes/homework/get"]);
    screen = "seats";
    await app.render();
    assert.deepEqual(reads().slice(3), ["/api/classes/lessons/get", "/api/classes/scheduled/get"]);
    assert.equal(app.current.exam.lessonSchedules.length, 1);
    f.requests.length = 0;
    screen = "profile";
    await app.render();
    settings.activeClassId = "b";
    await app.act(() => app.current.user.load(true));
    assert.deepEqual(reads(), []);
    assert.deepEqual(Object.keys(app.current.homework.homeworkMap), []);
    screen = "board";
    await app.render();
    assert.deepEqual(reads(), ["/api/classes/get", "/api/classes/comunications/get"]);
    assert.equal(f.requests.find(req => req.path === "/api/classes/get").body.classid, "b");
    assert.equal(f.requests.at(-1).body.summary, true);
    assert.equal(app.current.notices.comunicationMap.letter.title, "Letter");
});

test("a retained assignment tab waits for focus before fetching a newly selected class", async t => {
    const f = school();
    let focused = true;
    f.adapters["expo-router"].useFocusEffect = function useFocusEffect(effect) {
        const active = focused;
        React.useEffect(() => {
            if (active) return effect();
        }, [effect, active]);
    };
    const settings = { ...f.keys.userSettings.default, activeClassId: "a" };
    const student = { _id: managed.userid, name: "Example" };
    const user = { ...f.keys.userData.default, userInfo: student, classes: ["a", "b"], settings };
    const group = { ...f.keys.classData.default, students: [student], subjects: ["art"], comunications: ["letter"] };
    const course = { ...f.keys.subjectData.default, _id: "art", name: "Art", lessons: ["oral"], homework: ["paint"] };
    f.respond = ({ path, body }) => {
        if (path === "/api/account/get") return json({ data: user });
        if (path === "/api/debug/get") return json({ data: {} });
        if (path === "/api/classes/get") return json({ data: { ...group, _id: body.classid } });
        if (path === "/api/classes/subjects/get") return json({ data: course });
        if (path === "/api/classes/homework/get") return json({ data: {
            _id: "paint", title: settings.activeClassId, dueDate: "2030-10-12",
        } });
        return json({}, 404);
    };
    const app = await install(t, f, ({ user, useAgenda }) => ({
        user: user.useUserData(), agenda: useAgenda("homework"),
    }));
    assert.equal(app.current.agenda.items[0].title, "a");
    assert.ok(!f.requests.some(({ path }) => /personal|lessons|scheduled|comunications/.test(path)));
    await app.act(app.current.agenda.reload);
    focused = false;
    await app.render();
    assert.equal(app.current.agenda.items[0].title, "a");
    f.requests.length = 0;
    settings.activeClassId = "b";
    await app.act(() => app.current.user.load(true));
    assert.equal(app.current.agenda.items.length, 0);
    assert.deepEqual(f.requests.map(({ path }) => path), ["/api/account/get"]);
    focused = true;
    await app.render();
    assert.equal(app.current.agenda.items[0].title, "b");
    assert.equal(app.current.agenda.loading, false);
});

test("opening Search first loads the active class but never indexes a priority task or its roster", async t => {
    const f = school();
    const settings = { ...f.keys.userSettings.default, activeClassId: "a" };
    const student = { _id: managed.userid, name: "Example" };
    const user = { ...f.keys.userData.default, userid: managed.userid, userInfo: student, classes: ["a"], settings };
    const group = { ...f.keys.classData.default, _id: "a", students: [student], subjects: ["art"], comunications: ["letter"] };
    const subject = { ...f.keys.subjectData.default, _id: "art", name: "Art", lessons: ["oral"], homework: ["paint"] };
    const documents = {
        "/api/account/get": { data: user },
        "/api/debug/get": { data: {} },
        "/api/classes/get": { data: group },
        "/api/classes/subjects/get": { data: subject },
        "/api/classes/comunications/get": { data: { _id: "letter", title: "Exhibition" } },
        "/api/classes/homework/get": { data: { _id: "paint", title: "Colour", dueDate: "2030-10-12" } },
        "/api/classes/lessons/get": { onlineOnly: true, data: {
            _id: "oral", title: "Restricted", priorityOnly: true, schedule: "seats", isExam: true, scheduled: true,
        } },
        "/api/personal/list": { data: [] },
        "/api/account/sync": { data: { planner: false, study: false, settings: true } },
    };
    f.respond = ({ path }) => documents[path] ? json(documents[path]) : json({}, 404);
    const app = await install(t, f, ({ useSearch }) => useSearch());
    assert.equal(app.current.loading, false);
    assert.deepEqual(Array.from(app.current.rows, item => item.title).sort(), ["Art", "Colour", "Exhibition"]);
    const queries = f.requests.map(request => request.path);
    assert.ok(queries.includes("/api/classes/lessons/get"));
    assert.ok(!queries.some(path => /scheduled|priority|response/.test(path)));
});
