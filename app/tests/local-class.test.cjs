const assert = require("node:assert/strict");
const { test } = require("node:test");
const load = require("./load.cjs");

function localClass(storage) {
    return load("data/localClass.ts", storage);
}

const stores = {
    classData: { app: "class", default: { subjects: [] } },
    subjectData: { app: "subject", default: { lessons: [], homework: [] } },
    lessonData: { app: "lesson", default: { scheduled: false } },
    homeworkData: { app: "homework", default: {} },
};

test("the 1.0.5 offline class keeps its teacher, work and revision when two screens open it", async () => {
    const key = "class:oflclsid";
    const original = {
        _id: "", name: "Offline Class", teachers: [{ name: "Alex", surname: "Sample" }],
        subjects: ["oflclsid-art"], notes: ["Bring a sketchbook"], editedAt: 16,
    };
    const storage = new Map([[key, JSON.stringify(original)], ["class:shared", JSON.stringify(original)]]);
    const local = localClass(storage);
    const open = () => local.openLocalClass("class", () => assert.fail("Existing class replaced"));
    const [first, second] = await Promise.all([open(), open()]);
    assert.deepEqual(JSON.parse(first), { ...original, _id: local.localClassId });
    assert.equal(first, second);
    assert.equal(storage.get(key), first);
    assert.equal(storage.get("class:shared"), JSON.stringify(original));

    const subject = await local.createLocalClassItem("subject", { name: "Music" }, stores);
    assert.deepEqual(JSON.parse(await open()).subjects, [...original.subjects, subject]);
});

test("opening a new local class never replaces damaged data or a different record", async () => {
    const key = "class:oflclsid";
    const storage = new Map();
    const local = localClass(storage);
    const open = () => local.openLocalClass("class", () => ({ name: "New", subjects: [], teachers: [] }));
    assert.equal(JSON.parse(await open())._id, local.localClassId);
    for (const raw of ["null", "{}", '{"_id":"","name":"Incomplete"}',
        '{"_id":"shared","name":"Other","subjects":[],"teachers":[]}']) {
        storage.set(key, raw);
        assert.equal(await open(), raw);
        assert.equal(storage.get(key), raw);
    }
    storage.set(key, "{");
    await assert.rejects(open(), { name: "SyntaxError" });
    assert.equal(storage.get(key), "{");
});

test("a guest can create a subject, lesson and homework and reopen them from storage", async () => {
    const storage = new Map();
    const local = localClass(storage);
    const changes = [];
    const stop = local.watchLocalClass(key => changes.push(key));

    const subject = await local.createLocalClassItem("subject", {
        classid: local.localClassId, name: "Mathematics",
    }, stores);
    const [lesson, homework] = await Promise.all([
        local.createLocalClassItem("lesson", { subjectid: subject, title: "Geometry", isScheduled: true }, stores),
        local.createLocalClassItem("homework", { subjectid: subject, title: "Practice" }, stores),
    ]);
    stop();

    assert.deepEqual(JSON.parse(storage.get("class:" + local.localClassId)).subjects, [subject]);
    assert.deepEqual(JSON.parse(storage.get("subject:" + subject)).lessons, [lesson]);
    assert.deepEqual(JSON.parse(storage.get("subject:" + subject)).homework, [homework]);
    assert.equal(JSON.parse(storage.get("lesson:" + lesson)).scheduled, false);
    assert.deepEqual(changes, ["class:" + local.localClassId, "subject:" + subject, "subject:" + subject]);
    assert.equal(localClass(storage).isLocalClassKey("lesson:" + lesson), true);
    assert.equal(local.isLocalClassKey("lesson:shared-id"), false);
});

test("a guest cannot attach an item to a shared or missing subject", async () => {
    const storage = new Map();
    const local = localClass(storage);
    await assert.rejects(() => local.createLocalClassItem("lesson", { subjectid: "shared-id" }, stores),
        /Choose a subject from this offline class/);
    assert.equal(storage.size, 0);
});

test("editing classwork keeps completion and related IDs and refuses stale or cross-kind changes", async () => {
    const storage = new Map();
    const local = localClass(storage);
    const subjectid = await local.createLocalClassItem("subject", { name: "Music" }, stores);
    const id = await local.createLocalClassItem("homework", { subjectid, title: "Play", completed: true,
        dueDate: "2027-01-02T10:00:00Z", material: ["item"] }, stores);
    const key = "homework:" + id;
    const start = JSON.parse(storage.get(key));
    const patch = { title: "  Practice  ", description: "Scales", dueDate: "2027-01-03T08:00:00Z", completed: false };
    const seen = [];
    const stop = local.watchLocalClass(item => seen.push(item));
    const save = () => local.editLocalAssignment(stores, { kind: "homework", subjectid, id }, start.editedAt, patch);
    assert.deepEqual(await Promise.all([save(), save()]), [true, false]);
    assert.deepEqual(seen, [key]);
    stop();
    const current = JSON.parse(storage.get(key));
    assert.deepEqual(current.material, ["item"]);
    assert.equal(current.title, "Practice");
    assert.equal(current.completed, true);
    assert.equal(current.dueDate, patch.dueDate);
    assert.equal(current._id, id);
    const lesson = await local.createLocalClassItem("lesson", { subjectid, date: "2027-01-02", time: "15:00" }, stores);
    const original = JSON.parse(storage.get("lesson:" + lesson));
    assert.equal(await local.editLocalAssignment(stores, { kind: "lessons", subjectid, id: lesson }, original.editedAt, patch), false);
    assert.equal(await local.editLocalAssignment(stores, { kind: "lessons", subjectid, id: lesson }, original.editedAt, {
        title: "Practice", description: "", date: "2027-01-03", time: "16:00",
    }), true);
    assert.equal(JSON.parse(storage.get("lesson:" + lesson)).time, "16:00");
    assert.equal(await local.editLocalAssignment(stores, { kind: "homework", subjectid, id: "shared" }, 0, patch), false);
});

function offlineBin(storage) {
    const local = localClass(storage);
    return { ...local, ...load("data/classTrash.ts", storage, { "./localClass": local }) };
}

test("deletion and recovery retain progress and refuse stale saves, unknown links and active timetable use", async () => {
    const storage = new Map();
    const local = offlineBin(storage);
    const subjectid = await local.createLocalClassItem("subject", { name: "Music" }, stores);
    const id = await local.createLocalClassItem("homework", { subjectid, title: "Sing", completed: true }, stores);
    const group = "class:" + local.localClassId;
    const editable = () => JSON.parse(storage.get("subject:" + subjectid));
    const subject = () => ({ kind: "subjects", id: subjectid, name: "Music", _revision: editable().editedAt });
    const target = { kind: "homework", id, subjectid, name: "Sing",
        _revision: JSON.parse(storage.get("homework:" + id)).editedAt };
    const change = (item, restore) => local.changeLocalTrash(stores, item, restore);
    assert.equal(await change(subject()), "SUBJECT_IN_USE");
    assert.equal(await change({ ...target, id: "shared" }), "STALE_RECORD");
    assert.equal(await change({ ...target, subjectid: "other" }), "STALE_RECORD");
    assert.equal(await change({ ...target, _revision: 0 }), "STALE_RECORD");
    const old = editable();
    assert.deepEqual(await Promise.all([change(target), change(target)]), [undefined, "STALE_RECORD"]);
    assert.equal(await local.saveLocalRecord("subject:" + subjectid, old, old.editedAt), null);
    assert.equal(await local.saveLocalRecord("shared", old, old.editedAt), null);
    assert.deepEqual(editable().homework, []);
    assert.equal(await local.editLocalAssignment(stores, target, target._revision, {
        title: "Removed", description: "", dueDate: "2027-01-03T08:00:00Z",
    }), false);
    await assert.rejects(local.setLocalHomeworkDone(stores, id, subjectid, false));
    const [work] = await local.localTrash(stores);
    const initial = JSON.parse(storage.get(group));
    const linked = await local.saveLocalRecord(group, { ...initial,
        schedule: [{ day: 3, hours: [{ subjects: [subjectid] }] }] }, initial.editedAt);
    assert.equal(await change(subject()), "TIMETABLE");
    await local.saveLocalRecord(group, { ...linked, schedule: [] }, linked.editedAt);
    assert.equal(await change(subject()), undefined);
    assert.equal(await change(work, true), "STALE_RECORD");
    const [parent] = await offlineBin(storage).localTrash(stores);
    assert.equal(parent.id, subjectid);
    assert.equal(await change(parent, true), undefined);
    assert.equal(await change(work, true), undefined);
    assert.equal(await change(work, true), "STALE_RECORD");
    assert.equal(JSON.parse(storage.get("homework:" + id)).completed, true);
    assert.deepEqual(editable().homework, [id]);
});

test("a guest can restore a deleted lesson after adding homework and restarting", async () => {
    const storage = new Map();
    const first = offlineBin(storage);
    const subjectid = await first.createLocalClassItem("subject", { name: "Geometry" }, stores);
    const id = await first.createLocalClassItem("lesson", { subjectid, title: "Triangles" }, stores);
    const lesson = JSON.parse(storage.get("lesson:" + id));
    const key = "subject:" + subjectid;
    const subject = () => JSON.parse(storage.get(key));

    // The parent changes between deletion and recovery in the native guest flow.
    const second = offlineBin(storage);
    const target = { kind: "lessons", id, subjectid, name: lesson.title, _revision: lesson.editedAt };
    assert.equal(await second.changeLocalTrash(stores, target), undefined);
    const homework = await second.createLocalClassItem("homework", { subjectid, title: "Angles" }, stores);
    assert.deepEqual(subject().lessons, []);

    const third = offlineBin(storage);
    const removed = await third.localTrash(stores);
    assert.equal(removed.length, 1);
    assert.equal(removed[0].id, id);
    const changes = [];
    const stop = third.watchLocalClass(changed => changes.push(changed));
    assert.equal(await third.changeLocalTrash(stores, removed[0], true), undefined);
    stop();
    assert.deepEqual(changes, [key]);
    assert.equal((await third.localTrash(stores)).length, 0);
    assert.equal((await offlineBin(storage).localTrash(stores)).length, 0);
    assert.deepEqual(subject().lessons, [id]);
    assert.deepEqual(subject().homework, [homework]);
    assert.deepEqual(JSON.parse(storage.get("lesson:" + id)), lesson);
});

test("restoring an offline class preserves the replacement class, even after restarting", async () => {
    const storage = new Map();
    const local = offlineBin(storage);
    const group = () => JSON.parse(storage.get("class:" + local.localClassId));
    const first = await local.createLocalClassItem("subject", { name: "Music" }, stores);
    const id = await local.createLocalClassItem("lesson", { subjectid: first, title: "Jazz" }, stores);
    const remove = { kind: "classes", id: local.localClassId, name: "Offline", _revision: group().editedAt };
    assert.equal(await local.changeLocalTrash(stores, { ...remove, _revision: 0 }), "STALE_RECORD");
    assert.equal(await local.changeLocalTrash(stores, remove), undefined);
    assert.deepEqual(group().subjects, []);
    const second = await local.createLocalClassItem("subject", { name: "Biology" }, stores);
    const again = offlineBin(storage);
    const [previous] = await again.localTrash(stores);
    assert.equal(previous.snapshot, undefined);
    assert.equal(await again.changeLocalTrash(stores, previous, true), undefined);
    assert.deepEqual(group().subjects, [first]);
    assert.deepEqual(JSON.parse(storage.get("subject:" + first)).lessons, [id]);
    const [newer] = await again.localTrash(stores);
    assert.equal(await again.changeLocalTrash(stores, previous, true), "STALE_RECORD");
    assert.equal(await again.changeLocalTrash(stores, newer, true), undefined);
    assert.deepEqual(group().subjects, [second]);
});
