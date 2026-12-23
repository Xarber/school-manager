const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const load = require("./load.cjs");

const agenda = load("data/agenda.ts", undefined, { "@/utils/schoolDates": load("utils/schoolDates.ts") });
const local = load("data/localClass.ts");
const storage = new Map();
const outbox = load("data/outbox.ts", storage);
const { readIndex, searchIndex, nearbyTitles } = load("data/search.ts", storage, {
    "./agenda": agenda, "./localClass": local, "./outbox": outbox,
});
const study = load("data/study.ts", undefined, { "./agenda": agenda, "./register": load("data/register.ts") });
const label = row => row.kind;
const account = { origin: "https://school.test", userid: "student", xcenter: true, active: true, token: "session" };
const user = { userid: "student", userInfo: { _id: "member" }, classes: ["west", "former", "broken"] };

test("search follows live links for this owner and omits private or invalid copies", async () => {
    const put = (part, value, owner = account) => {
        const key = "test:" + part;
        storage.set(owner ? outbox.cacheKeyFor(key, owner) : key, JSON.stringify(value));
    };
    put("classData:west", { _id: "west", name: "3D", students: ["member"], subjects: ["it"], comunications: ["notice"] });
    put("classData:west", { _id: "west", name: "Secret", students: ["member"] }, { ...account, userid: "other" });
    put("classData:former", { _id: "former", name: "Former", teachers: ["other"], students: [] });
    storage.set(outbox.cacheKeyFor("test:classData:broken", account), "{");
    put("classData:unlinked", { _id: "unlinked", name: "Old school", students: ["member"] });
    put("subjectData:it", { _id: "it", name: "Italiano", homework: ["poem", "wrong", "hidden"],
        lessons: ["first", "private", "priority", "badId", "missing"] });
    put("homeworkData:poem", { _id: "poem", title: "Poesia", description: "Versi e rime", dueDate: "2026-03-02" });
    put("homeworkData:wrong", { _id: "wrong", classid: "other", title: "Another class" });
    put("homeworkData:hidden", { _id: "hidden", title: "Hidden", hidden: true });
    put("lessonData:first", { _id: "first", title: "Versi", description: "Poesia e libertà", date: "2026-03-01", time: "09:00" });
    put("lessonData:private", { _id: "private", title: "Selected", audience: ["member"] });
    put("lessonData:priority", { _id: "priority", title: "Priority", priorityOnly: true });
    put("lessonData:badId", { _id: "other", title: "Invalid" });
    put("comunicationData:notice", { _id: "notice", title: "Gita", content: "Firenze" });
    put("register:west:grades", { rows: [
        { _id: "grade", user: "member", subject: "it", title: "Scrittura" },
        { _id: "foreign", user: "other", subject: "it", title: "Other result" },
    ] });
    put("register:west:attendance", { rows: [{ date: "2026-03-01", status: "present" }] });
    put("classData:oflclsid", { _id: "oflclsid", name: "On device" }, null);
    const entries = [{ id: "own", kind: "goal", title: "Read a book", description: "Firenze", classid: "west" },
        { id: "old", title: "Gone", removed: true }];
    const rows = await readIndex("test", account, user, entries);
    assert.deepEqual(Array.from(rows, row => row.title), [
        "On device", "3D", "Italiano", "Versi", "Poesia", "Gita", "Scrittura", "2026-03-01", "Read a book",
    ]);
    assert.equal(searchIndex(rows, "liberta italiano", label)[0].id, "first");
    assert.equal(searchIndex(rows, " poesia ", label)[0].id, "poem");
    assert.equal(searchIndex(rows, "3d 2026-03-02", label)[0].id, "poem");
    assert.equal(searchIndex(rows, "firenze", label).length, 2);
    assert.equal(searchIndex(rows, "", label).length, 0);
    assert.equal(nearbyTitles(rows, "Poesie")[0].id, "poem");
    assert.equal(nearbyTitles(rows, "no").length, 0);
    assert.equal((await readIndex("test", { ...account, userid: "other" }, user, entries)).length, 0);
    assert.equal((await readIndex("test", {}, user, [])).length, 1);
    assert.equal((await readIndex("test", account, user, entries, AbortSignal.abort())).length, 0);
});

test("study activities keep quotes in order, use a graduated exercise and suggest bounded keywords", () => {
    const source = "La gravità agisce sulle masse. Giove ha molte lune. La gravità influenza le orbite.";
    assert.equal(study.highlights("Gravità", source), "La gravità agisce sulle masse.\n\nLa gravità influenza le orbite.");
    assert.equal(study.highlights("", ""), "");
    assert.match(study.worksheet("it", "Gravità", source, "guided"), /__________.*\n\n\n2\. Applica/);
    assert.match(study.worksheet("en", "Gravity", "", "practice"), /2\. Challenge/);
    assert.doesNotMatch(study.worksheet("en", "Gravity", "", "challenge"), /2\./);
    const query = study.studyPrompt("it", "summary", "practice", "Gravità", source.repeat(200));
    assert.ok(query.prompt.length < 3300);
    assert.match(query.instructions, /Italian/);
    assert.match(study.studyPrompt("en", "exercise", "guided", "Gravity", "").prompt, /guided/);
    assert.deepEqual(Array.from(study.suggestedTerms("1. force,force, mass,https://invalid, <a>,a,energia, pianeti; orbite; terra")),
        ["force", "mass", "energia", "pianeti", "orbite"]);
});

test("review groups marks by subject and title, excludes unknown scales and counts only completed duration", () => {
    const first = { subject: "physics", title: "Energy", maximum: 10, grade: 4 };
    const topics = study.reviewTopics([first, { ...first, title: "Energy ", maximum: 100, grade: 60 },
        { ...first, maximum: undefined }, { ...first, grade: 2, subject: "chemistry" }]);
    assert.equal(topics.length, 2);
    assert.equal(topics[0].subject, "chemistry");
    assert.equal(topics[1].average, 0.5);
    assert.equal(topics[1].count, 2);
    const entry = { kind: "session", completed: true };
    assert.equal(study.studyProgress([entry]).minutes, null);
    const result = study.studyProgress([entry, { ...entry, minutes: 25 }, { ...entry, completed: false, minutes: 5 },
        { ...entry, removed: true, minutes: 50 }, { ...entry, kind: "summary" }]);
    assert.deepEqual({ ...result }, { total: 3, completed: 2, minutes: 25 });
});

test("browser generation never starts a download and always releases the local session", async () => {
    let calls = 0;
    let closed = 0;
    let state = "downloadable";
    const LanguageModel = {
        availability: async () => state,
        create: async () => {
            calls++;
            return { prompt: async value => value, destroy: () => { closed++; } };
        },
    };
    const { localModel } = load("utils/localModel.ts", undefined, { "./modelTypes": load("utils/modelTypes.ts") }, { LanguageModel });
    const input = { instructions: "Instruction", prompt: "Material" };
    const signal = new AbortController().signal;
    assert.equal(await localModel.status(), "unsupported");
    await assert.rejects(() => localModel.generate(input, signal));
    assert.equal(calls, 0);
    state = "available";
    await assert.rejects(() => localModel.generate(input, AbortSignal.abort()));
    assert.equal(await localModel.generate(input, signal), "Instruction\nMaterial");
    assert.equal(calls, 1);
    assert.equal(closed, 1);
});

test("a real multi-page PDF embeds the bundled font and reports unsupported glyphs", async () => {
    // pdf-lib checks Uint8Array using instanceof, so use the host realm here.
    const source = readFileSync(require.resolve("../data/worksheet.ts"), "utf8");
    const { outputText } = ts.transpileModule(globalThis.__schoolInstrument?.("data/worksheet.ts", source) ?? source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
    });
    const mod = {};
    require("node:vm").compileFunction(outputText, ["exports", "require"])(mod, require);
    const font = readFileSync(require.resolve("@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf"));
    const bytes = await mod.makeWorksheet(font, "Esercizi", "Gravità", "È un’attività.\n".repeat(90));
    const document = await require("pdf-lib").PDFDocument.load(bytes);
    assert.ok(document.getPageCount() >= 3);
    assert.equal(document.getTitle(), "Gravità");
    await assert.rejects(() => mod.makeWorksheet(font, "Prova", "Titolo", "🌋"), /glyph/);
});
