const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");
const load = require("./load.cjs");
const plugin = require("../plugins/withAndroidUpdates");
const { releaseSummary } = require("../scripts/ci/release-data");
const policy = load("data/updatePolicy.ts");
const distribution = load("data/distribution.ts", new Map(), {
    zod: require("zod"), "./publishedReleases.json": require("../data/publishedReleases.json"),
});

test("Expo 58 Android template registration is reversible and Play builds exclude the APK installer", () => {
    const source = file => execFileSync("tar", ["xOf", path.join(__dirname, "../node_modules/expo/template.tgz"),
        "package/android/app/" + file], { encoding: "utf8" });
    const main = source("src/main/java/com/helloworld/MainApplication.kt");
    const build = source("build.gradle");
    const registered = plugin.application(main, "direct");
    assert.equal(plugin.application(registered, "store"), registered);
    assert.equal(plugin.application(registered, "development"), main);
    assert.throws(() => plugin.application("A changed template", "direct"));
    const play = plugin.gradle(build, "store");
    assert.equal(plugin.gradle(play, "store"), play);
    assert.ok(play.includes("com.google.android.play:app-update:2.1.0"));
    assert.equal(plugin.gradle(play, "direct"), build);
    const doc = { manifest: { $: {}, application: [{ $: { "android:name": ".MainApplication" } }] } };
    const uses = () => doc.manifest["uses-permission"];
    for (const variant of ["direct", "store", "development", "direct"]) {
        for (const file of plugin.sources[variant]) assert.ok(existsSync(path.join(__dirname, "../plugins", file)));
        plugin.manifest(doc, variant);
        assert.equal(uses().length, 1);
        assert.equal(uses()[0].$["android:name"], "android.permission.REQUEST_INSTALL_PACKAGES");
        const receivers = doc.manifest.application[0].receiver;
        if (variant === "direct") {
            assert.equal(uses()[0].$["tools:node"], undefined);
            assert.equal(receivers[0].$["android:exported"], "false");
            assert.ok(!plugin.sources[variant].includes("PlayUpdates.kt"));
        } else {
            assert.equal(uses()[0].$["tools:node"], "remove");
            assert.equal(receivers.length, 0);
            assert.ok(!plugin.sources[variant].includes("DirectUpdates.kt"));
        }
    }
});

const digest = "a".repeat(64);
const manifest = {
    ...releaseSummary(), version: "1.2.0", build: 4, critical: true,
    android: { certificate: "b".repeat(64), minSdk: 26 },
    ios: { sha256: digest, minimum: "16.4", size: 4000 },
};
const entry = {
    version: manifest.version, manifest, channel: "stable",
    downloads: [{ size: 10000, platform: "android", sha256: digest,
        url: distribution.repository + "/releases/download/v1.2.0/school-manager-1.2.0.apk" }],
};
function native({ os = "android", module, entries = [entry], source = 3, variant = "direct",
    updates = {}, env = {}, dev = false } = {}) {
    const events = new Map();
    const opened = [];
    const platform = {
        Platform: { OS: os, Version: os === "android" ? 36 : "17.3" },
        Linking: { openURL: url => opened.push(url) },
        DeviceEventEmitter: { addListener: (key, fn) => { events.set(key, fn); return { remove: () => events.delete(key) }; } },
        NativeModules: { SchoolUpdate: module },
    };
    const android = load("data/androidUpdates.ts", new Map(), {
        "react-native": platform, "./updatePolicy": policy,
    });
    const client = load("data/updateClient.native.ts", new Map(), {
        "react-native": platform, "./androidUpdates": android, "./distribution": distribution,
        "expo-constants": { appOwnership: "standalone" }, "expo-updates": updates,
        "expo-application": {
            nativeApplicationVersion: "1.1.0", nativeBuildVersion: "3",
            getIosApplicationReleaseTypeAsync: async () => source,
            ApplicationReleaseType: { SIMULATOR: 1, APP_STORE: 5 },
        },
        "./buildInfo": { buildInfo: { channel: "stable", variant } },
        "./releaseCatalog": { releaseCatalog: async () => ({ releases: entries, checked: Date.now() }) },
    }, { __DEV__: dev, process: { env } });
    return { client, android, events, opened };
}

test("Android direct transfers filter progress by digest, cancel and use the exact expected signing certificate", async () => {
    let calls = 0;
    let cancelled = 0;
    let confirmed = 0;
    const { client, events } = native({ module: {
        status: async () => ({ variant: "direct", result: "cancelled" }),
        transfer: async target => {
            calls++;
            assert.equal(target.certificate, manifest.android.certificate);
            assert.equal(target.size, 10000);
            assert.equal(target.build, 4);
            const event = events.get("schoolUpdateProgress");
            event({ sha256: "wrong", bytes: 42 });
            event({ sha256: digest, bytes: 99999 });
            event({ sha256: digest, bytes: 2800 });
        },
        pause() { cancelled++; },
        install: async target => { assert.equal(target.sha256, digest); confirmed++; return "permission"; },
        discard: async () => {},
    } });
    const { delivery, installation } = await client.discover(true);
    assert.equal(installation, "cancelled");
    assert.equal(delivery.kind, "android");
    const stop = new AbortController();
    const samples = [];
    await delivery.download(event => { samples.push(event.saved); stop.abort(); }, stop.signal);
    assert.deepEqual(samples, [2800]);
    assert.equal(events.size, 0);
    assert.equal(calls, 1);
    assert.equal(cancelled, 1);
    assert.equal(confirmed, 0);
    assert.equal(await delivery.apply(), "permission");
});

test("Play installs require an exact Play offer and never use direct APK transfer", async () => {
    const play = async build => native({ variant: "store", module: {
        status: async () => ({ variant: "play", playBuild: build }),
        play: async (target, critical) => { assert.equal(critical, true); assert.equal(target, 4); return "requested"; },
    } }).client.discover(true);
    assert.equal((await play(5)).delivery, undefined);
    const { delivery } = await play(4);
    assert.equal(delivery.kind, "play");
    assert.equal(delivery.download, undefined);
    assert.equal(await delivery.apply(), "requested");
    assert.equal((await native().client.discover(true)).delivery, undefined);
    assert.equal((await native({ dev: true }).client.discover(true)).unsupported, true);
});

test("only compatible sideloaded iOS builds use AltDirect, store builds require their own listing", async () => {
    const ios = native({ os: "ios" });
    const { delivery } = await ios.client.discover();
    await delivery.apply();
    assert.deepEqual(ios.opened, [distribution.altDirect]);
    for (const opts of [{ source: 5 }, { source: 1 }, { variant: "store" }]) {
        assert.equal((await native({ os: "ios", ...opts }).client.discover()).delivery, undefined);
    }
    const store = native({ os: "ios", source: 5, env: { EXPO_PUBLIC_APP_STORE_ID: "123456789" } });
    const available = await store.client.discover();
    assert.equal(available.delivery.kind, "appStore");
    await available.delivery.apply();
    assert.deepEqual(store.opened, ["https://apps.apple.com/app/id123456789"]);
});

test("Expo updates use the running native runtime, matching channel and reviewed identifier", async () => {
    let reload = 0;
    const item = { id: "update-one", runtimeVersion: "1.1.0",
        extra: { expoClient: { extra: { build: { channel: "stable" }, releaseSummary: releaseSummary() } } } };
    const settings = {
        isEnabled: true, updateId: "current", runtimeVersion: "1.1.0",
        checkForUpdateAsync: async () => ({ isAvailable: true, manifest: item }),
        fetchUpdateAsync: async () => ({ isNew: true, manifest: item }),
        reloadAsync: async () => { reload++; },
    };
    const { client } = native({ entries: [], updates: settings });
    const { delivery } = await client.discover();
    assert.equal(delivery.kind, "ota");
    await delivery.apply();
    assert.equal(reload, 1);
    settings.fetchUpdateAsync = async () => ({ isNew: true, manifest: { ...item, id: "different" } });
    await assert.rejects(delivery.apply(), { code: "E_CHANGED" });
    assert.equal(reload, 1);
    item.runtimeVersion = "1.2.0";
    await assert.rejects(client.discover(), { code: "E_CHANGED" });
    item.runtimeVersion = "1.1.0";
    item.extra.expoClient.extra.build.channel = "alpha";
    await assert.rejects(client.discover(), { code: "E_CHANGED" });
});

test("alternate Android launchers preserve sign-in links and register alongside the updater", () => {
    const icon = require("../plugins/withThemeIcons");
    const main = execFileSync("tar", ["xOf", path.join(__dirname, "../node_modules/expo/template.tgz"),
        "package/android/app/src/main/java/com/helloworld/MainApplication.kt"], { encoding: "utf8" });
    for (const variant of ["direct", "store", "development"]) {
        const registered = icon.application(plugin.application(main, variant));
        assert.equal((registered.match(/SchoolLauncherPackage\(\)/g) || []).length, 1);
        assert.equal(registered.includes("SchoolUpdatePackage()"), variant !== "development");
        assert.equal(icon.application(registered), registered);
    }
    assert.throws(() => icon.application("Unknown template"));
    const named = name => ({ $: { "android:name": name } });
    const launcher = { action: [named("android.intent.action.MAIN")], category: [named("android.intent.category.LAUNCHER")] };
    const custom = { action: [named("android.intent.action.VIEW")], data: [{ $: { "android:scheme": "schoolmanager" } }] };
    const https = { ...custom, data: [{ $: { "android:scheme": "https" } }] };
    const app = { ...named(".MainApplication"), activity: [{ ...named(".MainActivity"), "intent-filter": [launcher, https, custom] }],
        "activity-alias": ["Default", "Exams", "Rainbow", "Redgradient"].map(name => ({
            $: { "android:name": ".MainActivityIcon" + name, "android:targetActivity": ".MainActivity" },
            "intent-filter": [launcher, https],
        })) };
    const document = { manifest: { $: {}, application: [app] } };
    icon.manifest(document);
    assert.deepEqual(app.activity[0]["intent-filter"], [https, custom]);
    for (const item of app["activity-alias"]) {
        assert.deepEqual(item["intent-filter"], [launcher]);
        assert.equal(item.$["android:enabled"], String(item.$["android:name"].endsWith("Default")));
    }
    app["activity-alias"].pop();
    assert.throws(() => icon.manifest(document));
});
