const assert = require("node:assert/strict");
const test = require("node:test");
const load = require("./load.cjs");
const dates = load("utils/schoolDates.ts");
const slots = load("data/examSlots.ts", new Map(), { "@/utils/schoolDates": dates });
const source = load("data/samples.ts", new Map(), { "./examSlots": slots, "@/utils/schoolDates": dates });
const registration = require("../assets/images/screenshots.json");
const screenshots = load("data/screenshots.ts", new Map(), {
    "./samples": source, "base64-js": require("base64-js"), "@/assets/images/screenshots.json": registration,
});
const device = { locale: "en", version: "1.1.0", revision: "a".repeat(40), device: "webMobile", theme: "light" };

test("simulated sessions are discoverable only with temporary access and reset when it expires", () => {
    const session = load("data/developerMode.ts").makeDeveloperSession();
    session.toggleSamples();
    assert.equal(session.samples(), false);
    for (let i = 0; i < 3; i++) session.tap();
    session.toggleSamples();
    assert.equal(session.samples(), true);
    session.navigate("/profile/settings/screenshots");
    assert.equal(session.samples(), true);
    session.navigate("/calendar");
    assert.equal(session.samples(), false);
});

test("sample records are deterministic, use timetable dates, and cannot be submitted as production IDs", () => {
    const sample = source.samples(key => key);
    assert.deepEqual(sample, source.samples(key => key));
    assert.equal(sample.day.getDay(), 1);
    assert.ok(sample.agenda.items.every(item => item.id.startsWith("sample:")));
    assert.ok(sample.messages.every(item => !item.canRemove && item.id.startsWith("sample:")));
    const [resource] = sample.messages[1].media;
    const sheet = "Frequency (Hz)\nA,440\nC,523.25\n";
    assert.equal(resource.size, Buffer.byteLength(sheet));
    assert.equal(resource.sha256, require("node:crypto").createHash("sha256").update(sheet).digest("hex"));
    assert.equal(sample.posts[0].event.title, "concertTitle");
    assert.equal(sample.posts[1].announcement, true);
    assert.equal(sample.posts.length, 3);
    assert.ok(sample.posts.every(item => !item.canRemove && item.id.startsWith("sample:post:")));
    assert.ok(sample.posts.every((item, index) => item.createdAt < (sample.posts[index - 1]?.createdAt ?? sample.feedTime)));
    assert.ok(sample.grades.every(item => item._id.startsWith("sample:")));
    assert.ok(sample.schedule.dates.length >= 3);
    for (const slot of sample.schedule.dates) {
        const date = new Date(slot.day);
        const period = sample.agenda.group.schedule.find(row => row.day === date.getDay());
        assert.equal(dates.timeKey(date), period.hours[0].startTime);
    }
    sample.agenda.items.pop();
    assert.equal(source.samples(key => key).agenda.items.length, 8);
});

test("capture targeting separates native devices, browser sizes, appearances, revisions and releases", () => {
    const { deviceClass, targetName, captureGroup } = screenshots;
    assert.equal(deviceClass("web", 450, false), "webMobile");
    assert.equal(deviceClass("web", 1440, false), "webDesktop");
    assert.equal(deviceClass("web", 1440, false, true), "desktop");
    assert.equal(deviceClass("android", 740, false), "androidPhone");
    assert.equal(deviceClass("android", 740, true), "androidTablet");
    assert.equal(deviceClass("ios", 820, true), "ipad");
    assert.equal(deviceClass("ios", 900, false), "iphone");
    assert.deepEqual([...source.sampleFeatures], registration.features);
    assert.deepEqual([...captureGroup("current", "chat", device, [])], ["chat"]);
    assert.equal(captureGroup("latest", "chat", device, []).length, registration.newFeatures.length);
    assert.equal(captureGroup("all", "chat", device, []).length, registration.features.length);
    const files = registration.features.map(feature => ({ ...device, file: targetName(device, feature) }));
    assert.equal(captureGroup("outdated", "chat", device, files, []).length, 0);
    for (const change of [{ revision: null }, { theme: "dark" }, { device: "iphone" }, { version: "9" }]) {
        assert.equal(captureGroup("outdated", "chat", { ...device, ...change }, files, []).length, files.length);
    }
});

test("captures retain real PNG dimensions and invalid data never becomes an export", () => {
    const { pngDimensions, imageBytes } = screenshots;
    const icon = require("node:fs").readFileSync(require.resolve("../assets/icons/icon-monochrome.png"));
    const bytes = imageBytes("data:image/png;base64," + icon.toString("base64"));
    assert.deepEqual({ ...pngDimensions(bytes) }, { width: icon.readUInt32BE(16), height: icon.readUInt32BE(20) });
    assert.throws(() => imageBytes("data:text/html;base64,abc"));
    assert.throws(() => pngDimensions(bytes.slice(0, 25)));
});

test("capture tooling checks the source, platform, path, digest and dimensions before inclusion", () => {
    const { verify, imageName } = require("../scripts/ci/screenshots");
    const { localPreview } = require("../scripts/ci/capture-web");
    assert.equal(localPreview("http://127.0.0.1:8081/"), "http://127.0.0.1:8081");
    assert.throws(() => localPreview("https://schoolmanager.example/"));
    assert.throws(() => localPreview("http://localhost@schoolmanager.example/"));
    // Reuse a local PNG strictly as a parser fixture. This test never writes to the archive.
    const bytes = require("node:fs").readFileSync(require.resolve("../assets/images/tour-agenda-webMobile-light-en.png"));
    const entry = { ...device, source: "browser", captured: new Date().toISOString(),
        feature: "agenda", width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
    entry.file = imageName(entry);
    assert.doesNotThrow(() => verify(entry, bytes));
    assert.throws(() => verify(entry, bytes.subarray(0, -100)));
    const { PNG } = require("pngjs");
    const blank = new PNG({ width: entry.width, height: entry.height });
    blank.data.fill(255);
    assert.throws(() => verify(entry, PNG.sync.write(blank)), /Blank capture/);
    for (const change of [{ file: "../preview.png" }, { revision: null }, { width: entry.width + 1 },
        { source: "physical" }, { sha256: "wrong" }, { locale: "unknown" }, { captured: "invalid" }]) {
        assert.throws(() => verify({ ...entry, ...change }, bytes));
    }
});

test("each production bundle retains only its own lazy screenshot loaders", () => {
    const { registry } = require("../scripts/ci/screenshots");
    const expo = require("node:module").createRequire(require.resolve("expo/package.json"));
    const { transformSync } = expo("@babel/core");
    const renders = registration.devices.map(device => ({
        device, file: "tour-chat-" + device + "-dark-en.png",
    }));
    assert.throws(() => registry([{ device: "unregistered" }]), /Unknown screenshot/);

    const groups = {
        android: ["androidPhone", "androidTablet"],
        ios: ["iphone", "ipad"],
        web: ["webMobile", "webDesktop", "desktop"],
    };
    for (const [platform, expected] of Object.entries(groups)) {
        // Use the installed Expo transform. A runtime selection alone
        // would leave native images in the browser's dependency graph.
        const { code } = transformSync(registry(renders), {
            filename: require.resolve("../data/captureIndex.ts"),
            presets: [expo.resolve("babel-preset-expo")],
            configFile: false, babelrc: false, envName: "production",
            caller: { name: "metro", bundler: "metro", platform, isDev: false },
        });
        const files = renders.filter(item => expected.includes(item.device)).map(item => item.file);
        assert.deepEqual(renders.filter(item => code.includes(item.file)).map(item => item.file), files);
        const exports = {};
        const resolved = [];
        require("node:vm").runInNewContext(code, {
            exports,
            require(id) {
                if (id === "react-native" || id === "react-native-web/dist/exports/Platform") return {};
                if (id === "@babel/runtime/helpers/interopRequireDefault") return expo(id);
                assert.ok(id.startsWith("../assets/"), id);
                resolved.push(id);
                return id;
            },
        });
        assert.deepEqual(resolved, []);
        assert.deepEqual(Object.keys(exports.captureIndex), files);
        assert.equal(exports.captureIndex[files[0]](), "../assets/images/" + files[0]);
        assert.equal(resolved.length, 1);
    }
});
