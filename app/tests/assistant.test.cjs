// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { XML } = require("expo/config-plugins");
const xcode = require("xcode");
const { parse } = require("xcode/lib/parser/pbxproj");
const load = require("./load.cjs");
const plugin = require("../plugins/withSchoolAssistants");

const { assistantAction, destination, shortcutIds } = load("data/shortcuts.ts");
const source = name => fs.readFileSync(path.join(__dirname, "../plugins", name), "utf8");
const template = name => execFileSync("tar", ["-xOf", path.join(__dirname, "../node_modules/expo/template.tgz"),
    "package/" + name], { encoding: "utf8" });

test("only recent public launcher requests can pass from Siri to the router", () => {
    const start = 1800000000000;
    for (const id of shortcutIds) {
        const value = start + ":" + id;
        assert.deepEqual({ ...assistantAction(value, start) }, { id, expires: start + 120000 });
        assert.ok(destination(assistantAction(value, start + 119999).id));
        assert.equal(assistantAction(value, start + 120000), undefined);
        assert.equal(assistantAction(value, start - 1), undefined);
    }
    for (const value of [null, 1, {}, "search", start + ":registry", start + ":constructor",
        start + ":homework:submit", start + ":file:///tmp", start + ":/profile", start + ":search?user=1"]) {
        assert.equal(assistantAction(value, start), undefined);
    }
});

function assertLinkedTables(project) {
    const target = project.getTarget("com.apple.product-type.application").uuid;
    const resources = project.pbxResourcesBuildPhaseObj(target).files;
    const builds = project.pbxBuildFileSection();
    const files = project.pbxFileReferenceSection();
    assert.ok(resources.every(item => !item.comment.endsWith(".xcstrings in Resources")));

    for (const name of ["AppShortcuts.strings", "Localizable.strings"]) {
        const id = project.findPBXVariantGroupKey({ name });
        assert.ok(id, "Missing language group for " + name);
        const links = resources.filter(({ value }) => builds[value]?.fileRef === id);
        assert.equal(links.length, 1, name + " must be compiled once by the app target");
        const group = project.getPBXVariantGroupByKey(id);
        assert.equal(group.children.length, 2);
        for (const language of ["en", "it"]) {
            const file = group.children.map(item => files[item.value]).find(item => item.name === language);
            assert.equal(file, project.hasFile("HelloWorld/" + language + ".lproj/" + name));
            assert.ok(project.hasKnownRegion(language));
        }
    }
}

test("Expo links both shortcut languages once on an iOS 16.4 target", () => {
    const project = xcode.project("template");
    project.hash = parse(template("ios/HelloWorld.xcodeproj/project.pbxproj"));
    plugin.linkApple(project, "HelloWorld");
    const first = project.writeSync();
    plugin.linkApple(project, "HelloWorld");
    assert.equal(project.writeSync(), first);
    project.hash = parse(first);
    assertLinkedTables(project);
    assert.match(first, /SchoolIntents\.swift in Sources/);
});

test("both iOS 16 shortcut tables match the four protected actions and retain edits", t => {
    const root = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "sm-shortcuts-"));
    t.after(() => fs.rmSync(root, { force: true, recursive: true }));
    plugin.installApple(root);
    plugin.installApple(root);
    const swift = source("SchoolIntents.swift");
    const names = [...swift.matchAll(/requestSchoolAction\("([a-z]+)"\)/g)].map(match => match[1]);
    assert.deepEqual(names.sort(), [...shortcutIds].sort());
    assert.equal(swift.match(/\.requiresAuthentication/g).length, names.length);

    for (const [table, values] of [["AppShortcuts", plugin.shortcutPhrases], ["Localizable", plugin.titles]]) {
        assert.equal(Object.keys(values).length, names.length);
        assert.equal(fs.existsSync(path.join(root, table + ".xcstrings")), false);
        for (const lang of ["en", "it"]) {
            const file = fs.readFileSync(path.join(root, lang + ".lproj", table + ".strings"), "utf8");
            for (const [en, it] of Object.entries(values)) {
                assert.notEqual(en, it);
                if (table === "AppShortcuts") assert.ok(it.includes("${applicationName}"));
                assert.ok(swift.includes(en.replace("${applicationName}", "\\(.applicationName)")));
                assert.ok(file.includes('"' + en + '" = "' + (lang === "it" ? it : en) + '";'));
            }
        }
    }

    const file = path.join(root, "it.lproj", "AppShortcuts.strings");
    fs.writeFileSync(file, "custom");
    assert.throws(() => plugin.installApple(root), /Review existing/);
    assert.equal(fs.readFileSync(file, "utf8"), "custom");
});

test("incremental prebuild detaches the old catalogs even if CocoaPods removed a build link", () => {
    const project = xcode.project("template");
    project.hash = parse(template("ios/HelloWorld.xcodeproj/project.pbxproj"));
    const { XcodeUtils } = require("expo/config-plugins").IOSConfig;
    for (const table of ["AppShortcuts", "Localizable"]) {
        XcodeUtils.addResourceFileToGroup({
            project, groupName: "HelloWorld", filepath: "HelloWorld/" + table + ".xcstrings",
            isBuildFile: table === "AppShortcuts",
        });
    }
    const original = project.pbxResourcesBuildPhaseObj().files.length;
    project.hash = parse(project.writeSync());
    plugin.linkApple(project, "HelloWorld");
    project.hash = parse(project.writeSync());
    plugin.linkApple(project, "HelloWorld");
    assertLinkedTables(project);
    assert.equal(project.pbxResourcesBuildPhaseObj().files.length, original);
});

test("fresh and existing Android projects resolve the KSP build plugin", () => {
    const app = template("android/app/build.gradle");
    const generated = plugin.gradle(app);
    const header = generated.slice(0, generated.indexOf(app));
    const repositories = /    repositories \{\n        mavenCentral\(\)\n    \}\n/;
    assert.match(header, repositories);
    assert.ok(header.indexOf("mavenCentral()") < header.indexOf("classpath"));
    assert.ok(header.includes("rootProject.kspVersion"));
    assert.equal(plugin.gradle(generated.replace(repositories, "")), generated);
    assert.equal(plugin.gradle(generated), generated);
});

test("the manifest resolves the assistant description in both Android locales", async t => {
    const root = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "sm-assistant-"));
    t.after(() => fs.rmSync(root, { force: true, recursive: true }));
    const app = { $: { "android:name": ".MainApplication" } };
    plugin.androidService({ manifest: { application: [app] } });
    const resource = app.property[0].$["android:resource"];
    const file = path.join(root, resource.slice(1) + ".xml");
    plugin.installAndroidMetadata(root);
    plugin.installAndroidMetadata(root);
    const metadata = (await XML.readXMLAsync({ path: file })).AppFunctionAppMetadata.$;
    assert.equal(metadata["xmlns:app"], "http://schemas.android.com/apk/res-auto");
    assert.ok(metadata["app:instructions"].includes("School Manager"));
    const label = metadata["app:displayDescription"];
    assert.ok(label.startsWith("@string/"));
    const descriptions = [];
    for (const dir of ["values", "values-it"]) {
        const resource = await XML.readXMLAsync({ path: path.join(root, dir, "school_assistant.xml") });
        const strings = resource.resources.string;
        const value = strings.find(entry => "@string/" + entry.$.name === label);
        assert.ok(value?._.trim());
        descriptions.push(value._);
    }
    assert.notEqual(descriptions[0], descriptions[1]);
    fs.writeFileSync(file, "<other/>");
    assert.throws(() => plugin.installAndroidMetadata(root), /Unmanaged/);
    assert.equal(fs.readFileSync(file, "utf8"), "<other/>");
});

test("the Android assistant service is protected and exposes only immutable launcher destinations", () => {
    const service = { $: { "android:name": "system.ExistingService" } };
    const app = { $: { "android:name": ".MainApplication" }, service: [service] };
    const config = { manifest: { application: [app] } };
    plugin.androidService(config);
    plugin.androidService(config);
    assert.equal(app.service.length, 2);
    assert.equal(app.service[0], service);
    assert.equal(app.service[1].$["android:permission"], "android.permission.BIND_APP_FUNCTION_SERVICE");
    assert.equal(app.property.length, 1);
    const gradle = plugin.gradle(template("android/app/build.gradle"));
    assert.ok(gradle.includes("appfunctions-compiler:1.0.0"));
    assert.throws(() => plugin.gradle("unsupported"));
    app.property[0].$["android:resource"] = "@xml/other";
    assert.throws(() => plugin.androidService(config));

    const kotlin = source("SchoolFunctions.kt");
    const routes = [...kotlin.matchAll(/destination\((\d+), "([a-z]+)"\)/g)];
    assert.equal(new Set(routes.map(match => match[1])).size, shortcutIds.length);
    assert.deepEqual(routes.map(match => match[2]).sort(), [...shortcutIds].sort());
    assert.match(kotlin, /PendingIntent\.FLAG_IMMUTABLE/);
    assert.match(kotlin, /Intent\(this, MainActivity::class\.java\)/);
    assert.doesNotMatch(kotlin, /startActivity|FLAG_MUTABLE/);
});
