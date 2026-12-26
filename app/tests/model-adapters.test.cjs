const test = require("node:test");
const assert = require("node:assert/strict");
const React = require("react");
const { execFileSync } = require("node:child_process");
const { join } = require("node:path");
const mount = require("./render.cjs");
const load = require("./load.cjs");

const types = load("utils/modelTypes.ts");
const input = { instructions: "Summarize", prompt: "Sample text" };

test("installed native model sources match the privacy review and link only their supported platforms", () => {
    execFileSync(process.execPath, [join(__dirname, "../scripts/patch-models.js"), "--check"]);
    const library = require("node:fs").readFileSync(join(__dirname, "../node_modules/expo-llm-mediapipe/android/build.gradle"), "utf8");
    assert.match(library, /implementation "com\.google\.mediapipe:tasks-genai:0\.10\.35"/);
    const { autolinking } = require("../package.json").expo;
    assert.ok(autolinking.ios.exclude.includes("expo-llm-mediapipe"));
    assert.ok(autolinking.android.exclude.includes("react-native-apple-llm"));
});

test("Apple uses one engine, resets native conversation state and drops cancelled text", async () => {
    let availability = "disabled";
    const platform = { Version: "18.6" };
    const calls = [];
    const output = Promise.withResolvers();
    class AppleLLMSession {
        async configure({ instructions }) { calls.push(instructions); return true; }
        async generateText({ prompt }) { calls.push(prompt); return output.promise; }
        async reset() { calls.push("reset"); return true; }
        dispose() { calls.push("disposed"); }
    }
    const { localModel } = load("utils/localModel.ios.ts", undefined, {
        "./modelTypes": types, "react-native": { Platform: platform },
        "react-native-apple-llm": { AppleLLMSession, isFoundationModelsEnabled: async () => availability },
    });
    assert.equal(await localModel.status(), "unsupported");
    platform.Version = "26.0";
    assert.equal(await localModel.status(), "unsupported");
    availability = "available";
    assert.equal(await localModel.status(), "ready");
    const controller = new AbortController();
    const current = localModel.generate(input, controller.signal);
    await assert.rejects(() => localModel.generate(input, controller.signal), /busy/);
    controller.abort();
    output.resolve("Generated text");
    await assert.rejects(() => current, /Cancelled/);
    assert.deepEqual(calls, ["Summarize", "Sample text", "reset", "disposed"]);
    const next = await localModel.generate(input, new AbortController().signal);
    assert.equal(next, "Generated text");
    assert.equal(calls.filter(item => item === "reset").length, 2);
});

test("Android imports only a verified file, cleans partial copies and releases a running model after cancellation", async () => {
    const files = new Map();
    const expected = "a".repeat(64);
    const uri = "content://picker/example";
    files.set(uri, { size: 100, sha: expected });
    class File {
        constructor(...location) { this.uri = location.join("/"); }
        get exists() { return files.has(this.uri); }
        get size() { return files.get(this.uri).size; }
        async digest(algorithm) { assert.equal(algorithm, "SHA-256"); return files.get(this.uri).sha; }
        async delete() { files.delete(this.uri); }
        async copy(target) { files.set(target.uri, files.get(this.uri)); }
        async move(target) {
            await this.copy(target);
            await this.delete();
            this.uri = target.uri;
        }
    }
    const signal = new AbortController();
    const released = [];
    const engine = {
        createModel: async path => {
            assert.equal(path, "/cache/school-manager-study.task");
            return 7;
        },
        generateResponse: async (handle, index, prompt) => {
            assert.equal(prompt, input.instructions + "\n" + input.prompt);
            signal.abort();
            return "Local answer";
        },
        releaseModel: async handle => { released.push(handle); return true; },
    };
    const selection = { canceled: true, assets: [{ uri, name: "example.task", size: 100 }] };
    const paths = { cache: "file:///cache", availableDiskSpace: 512 * 1024 * 1024 };
    const open = bridge => load("utils/localModel.android.ts", undefined, {
        "./modelTypes": types,
        "expo-modules-core": { requireOptionalNativeModule: () => bridge },
        "expo-document-picker": { getDocumentAsync: async () => selection },
        "expo-file-system": { File, Paths: paths },
    }).localModel;

    assert.equal(await open(null).status(), "unsupported");
    const model = open(engine);
    assert.equal(await model.status(), "missing");
    await assert.rejects(() => model.generate(input, signal.signal), /unavailable/);
    await assert.rejects(() => model.install("invalid"), /Invalid configuration/);
    assert.equal(await model.install(expected), false);
    selection.canceled = false;
    await assert.rejects(() => model.install("b".repeat(64)), /integrity/);
    assert.deepEqual([...files.keys()], [uri]);
    const space = paths.availableDiskSpace;
    paths.availableDiskSpace = 200;
    await assert.rejects(() => model.install(expected), /free space/);
    paths.availableDiskSpace = space;
    assert.equal(await model.install(expected), true);
    assert.equal(await model.status(), "ready");
    const generation = model.generate(input, signal.signal);
    await assert.rejects(() => model.remove(), /busy/);
    await assert.rejects(() => generation, /Cancelled/);
    assert.deepEqual(released, [7]);
    await model.remove();
    assert.equal(await model.status(), "missing");
    assert.deepEqual([...files.keys()], [uri]);
});

test("the study editor ignores duplicate submissions and late results, then allows a retry", async t => {
    const answer = Promise.withResolvers();
    let next = answer.promise;
    let installed = "";
    let attempts = 0;
    const localModel = {
        status: async () => installed ? "ready" : "missing",
        install: async digest => { installed = digest; },
        remove: async () => { installed = ""; },
        generate: async () => { attempts++; return next; },
    };
    const { useStudyModel } = load("utils/useStudyModel.ts", undefined, {
        react: React, "expo-router": { useFocusEffect: cb => React.useEffect(cb, [cb]) },
        "./localModel": { localModel },
    }, { AbortController });
    const view = await mount(t, useStudyModel);
    assert.equal(view.current.state, "missing");
    await view.act(() => view.current.install("  sha  "));
    assert.equal(installed, "sha");
    assert.equal(view.current.state, "ready");
    let pending;
    const results = [];
    const generate = () => view.current.generate(input, result => results.push(result));
    await view.act(() => { pending = generate(); void generate(); });
    assert.equal(view.current.busy, true);
    assert.equal(attempts, 1);
    await view.act(view.current.cancel);
    await view.act(async () => { answer.resolve("Cancelled"); await pending; });
    assert.deepEqual(results, []);
    next = " ";
    await view.act(generate);
    assert.equal(view.current.failed, true);
    next = "  Notes  ";
    await view.act(generate);
    assert.deepEqual(results, ["Notes"]);
    assert.equal(view.current.failed, false);
    await view.act(view.current.remove);
    assert.equal(view.current.state, "missing");
});
