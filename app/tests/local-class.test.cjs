const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { runInNewContext } = require("node:vm");
const { test } = require("node:test");
const { join } = require("node:path");
const ts = require("typescript");

function localClass(storage) {
    const source = readFileSync(join(__dirname, "../data/localClass.ts"), "utf8");
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    });
    const module = { exports: {} };
    runInNewContext(outputText, {
        exports: module.exports,
        require: name => ({
            "@react-native-async-storage/async-storage": {
                getItem: async key => storage.get(key) ?? null,
                setItem: async (key, value) => storage.set(key, value),
            },
            "expo-crypto": { randomUUID },
        }[name]),
    });
    return module.exports;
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
