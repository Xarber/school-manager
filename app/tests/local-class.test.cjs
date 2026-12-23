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
    const save = () => local.editLocalAssignment("homework", id, start.editedAt, patch);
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
    assert.equal(await local.editLocalAssignment("lesson", lesson, original.editedAt, patch), false);
    assert.equal(await local.editLocalAssignment("lesson", lesson, original.editedAt, {
        title: "Practice", description: "", date: "2027-01-03", time: "16:00",
    }), true);
    assert.equal(JSON.parse(storage.get("lesson:" + lesson)).time, "16:00");
    assert.equal(await local.editLocalAssignment("homework", "shared", 0, patch), false);
});
