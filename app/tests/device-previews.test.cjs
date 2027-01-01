// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { prepare, requireRunner, testManifest, previewBuild, guestTextMetrics } = require("../scripts/ci/prepare-capture");
const { archive, expected, waitForDriver } = require("../scripts/ci/device-results");
const { current } = require("../scripts/ci/screenshots");
const pkg = require("../package.json");
const config = require("../app.json");
const revision = "f".repeat(40);

test("the guest text probe needs the generated Android callback and measures a fixed sample", () => {
    const anchor = "schoolFontScale = newConfig.fontScale";
    const probe = guestTextMetrics(anchor);
    assert.ok(probe.startsWith(anchor));
    assert.match(probe, /SchoolGuestText/);
    assert.match(probe, /toPixelFromSP\(16f\)/);
    assert.match(probe, /findFocus\(\) as\? android\.widget\.EditText\)\?\.textSize/);
    assert.doesNotMatch(probe, /\.(?:text|getText)\b/);
    assert.throws(() => guestTextMetrics(""));
    assert.throws(() => guestTextMetrics(anchor + anchor));
});

test("only manual checks in a hosted testing checkout can replace the entry point", () => {
    const env = {
        GITHUB_ACTIONS: "true", RUNNER_ENVIRONMENT: "github-hosted",
        GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_REF: "refs/heads/testing",
        GITHUB_REPOSITORY: "Xarber/school-manager", APP_CHANNEL: "development",
        APP_VARIANT: "development", GITHUB_SHA: revision,
    };
    requireRunner(env, revision);
    for (const key of Object.keys(env)) {
        assert.throws(() => requireRunner({ ...env, [key]: "" }, revision));
    }
    assert.throws(() => requireRunner(env, "0".repeat(40)));
    const copy = structuredClone({ pkg, config });
    for (const target of ["android", "ios", "desktop"]) {
        const sample = prepare(target, pkg, config);
        assert.equal(sample.config.expo.extra.captureTarget, target);
        assert.equal(sample.config.expo.updates.enabled, false);
        assert.equal(sample.pkg.main, "scripts/ci/device-preview.tsx");
        const samples = sample.config.expo.extra.captureSamples;
        if (target === "desktop") assert.equal(samples, undefined);
        else {
            assert.match(Buffer.from(samples.audio, "base64").toString("ascii"), /mp4a/);
            assert.match(Buffer.from(samples.video, "base64").toString("ascii"), /avc1/);
        }
    }
    const iosGuest = prepare("guest-ios", pkg, config);
    assert.equal(iosGuest.pkg.main, "expo-router/entry");
    assert.equal(iosGuest.config.expo.updates.enabled, false);
    assert.equal(iosGuest.config.expo.extra.captureTarget, "guest-ios");
    assert.equal(iosGuest.config.expo.extra.captureSamples, undefined);
    const guest = prepare("guest", pkg, config);
    assert.equal(guest.pkg.main, "expo-router/entry");
    assert.equal(guest.config.expo.updates.enabled, false);
    assert.equal(guest.config.expo.extra.captureTarget, "guest");
    assert.equal(guest.config.expo.extra.captureSamples, undefined);
    assert.deepEqual({ pkg, config }, copy);
    assert.throws(() => prepare("web", pkg, config));
    assert.throws(() => prepare("ios", { ...pkg, main: "other" }, config));
    assert.throws(() => prepare("ios", pkg, { expo: { android: { package: "other" } } }));
});

test("test-only flags on the disposable manifest are never silently overwritten", () => {
    const input = '<manifest><application\n android:label="School Manager"/></manifest>';
    const output = testManifest(input);
    assert.match(output, /android:testOnly="true"/);
    assert.doesNotMatch(output, /android:debuggable/);
    assert.throws(() => testManifest(output));
    assert.throws(() => testManifest(input + input));
    assert.throws(() => testManifest("<manifest/>"));

    const template = execFileSync("tar", ["-xOzf", "node_modules/expo/template.tgz", "package/android/app/build.gradle"],
        { cwd: path.join(__dirname, ".."), encoding: "utf8" });
    const isolated = previewBuild(template);
    assert.match(isolated, /release \{\n +debuggable true/);
    assert.equal(isolated.replace("\n            debuggable true", ""), template);
    assert.throws(() => previewBuild(isolated));
    assert.throws(() => previewBuild(template.replaceAll("signingConfigs.debug", "signingConfigs.other")));
});

test("a visible calendar cannot mask a faded or missing reserved seat in a booking preview", () => {
    const { PNG } = require("pngjs");
    const { verify, imageName } = require("../scripts/ci/screenshots");
    const { captures } = require("../assets/images/screenshots.json");
    for (const device of ["webMobile", "desktop"]) for (const theme of ["light", "dark"]) {
        const file = imageName({ feature: "booking", locale: "en", theme, device });
        const entry = captures.find(item => item.file === file);
        const bytes = fs.readFileSync(path.join(__dirname, "../assets/images", file));
        verify(entry, bytes);

        // Blend only the detail pane towards its background, leaving the
        // calendar, markers and the overall image contrast intact.
        const frame = PNG.sync.read(bytes);
        const background = theme === "light" ? 255 : 0;
        const startX = device === "desktop" ? Math.ceil(frame.width / 2) : 0;
        const startY = device === "webMobile" ? Math.floor(frame.height * 0.66) : 0;
        for (const opacity of [0.15, 0]) {
            for (let y = startY; y < frame.height; y++) for (let x = startX; x < frame.width; x++) {
                const offset = (y * frame.width + x) * 4;
                for (let channel = offset; channel < offset + 3; channel++) {
                    frame.data[channel] = background + (frame.data[channel] - background) * opacity;
                }
            }
            assert.throws(() => verify({ ...entry, sha256: undefined }, PNG.sync.write(frame)), /reserved seat/);
        }
    }
});

test("the reserved seat check recognizes the same outline in sRGB and Display P3", () => {
    const { PNG } = require("pngjs");
    const { verify, imageName } = require("../scripts/ci/screenshots");
    const { captures } = require("../assets/images/screenshots.json");
    const file = imageName({ feature: "booking", locale: "en", theme: "light", device: "webMobile" });
    const entry = captures.find(item => item.file === file);
    const original = fs.readFileSync(path.join(__dirname, "../assets/images", file));

    // Keep the calendar unchanged and substitute the measured P3 ink
    // in the seat area only. These buffers never enter the tour archive.
    for (const [red, green, blue, visible] of [
        [43, 90, 176, true],
        [64, 107, 184, false], // The same colour at 90% on white.
        [0, 0, 255, false],    // A different blue in the detail pane.
    ]) {
        const frame = PNG.sync.read(original);
        const start = Math.ceil(frame.height * 0.68) * frame.width * 4;
        for (let i = start; i < frame.data.length; i += 4) {
            if (frame.data[i + 2] - frame.data[i] > 15) frame.data.set([red, green, blue], i);
        }
        const check = () => verify({ ...entry, sha256: undefined }, PNG.sync.write(frame));
        if (visible) assert.doesNotThrow(check);
        else assert.throws(check, /reserved seat/);
    }
});

test("archives reject wrong revisions, devices, duplicate and incomplete sets before reporting a capture", () => {
    for (const device of ["iphone", "ipad", "androidPhone", "androidTablet", "desktop", "webMobile", "webDesktop"]) {
        const files = expected(device);
        const required = ["agenda", "calendar", "booking", "chat", "feed", "grades", "study"].flatMap(feature =>
            ["light", "dark"].flatMap(theme => ["en", "it"].map(locale =>
                ["tour", feature, device, theme, locale].join("-") + ".png")));
        assert.equal(files.length, required.length);
        assert.deepEqual(new Set(files), new Set(required));
    }
    assert.throws(() => expected("web"));
    const entry = { device: "iphone", source: "simulator", revision, version: pkg.version, file: expected("iphone")[0] };
    let reads = 0;
    for (const patch of [{ source: "browser" }, { device: "ipad" }, { file: "other" }, { revision: "0" }, { version: "2" }]) {
        assert.throws(() => archive("iphone", revision, [{ ...entry, ...patch }], () => { reads++; }));
    }
    assert.equal(reads, 0);
    assert.throws(() => archive("iphone", revision, [], () => null), /Missing/);
    const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8", cwd: __dirname }).trim();
    assert.ok(current({ ...entry, revision: head }, head));
    assert.equal(current({ ...entry, version: "", revision: head }, head), false);
    assert.equal(current({ ...entry, revision: "--help" }, head), false);
    assert.equal(current(entry, head), false);
});

test("the browser archives contain only the selected size and require the exact capture revision", async () => {
    const { images } = require("../scripts/ci/device-results");
    const { verify } = require("../scripts/ci/screenshots");
    await assert.rejects(images("../webMobile"));
    for (const device of ["webMobile", "webDesktop"]) {
        const { entries, read } = await images(device);
        assert.ok(entries.length > 0);
        assert.ok(entries.every(item => item.device === device && item.source === "browser"));
        const [first] = entries;
        verify(first, read(first.file));
        assert.throws(() => archive(device, revision, entries, read), /Expected values/);
        const wrong = { ...first, version: pkg.version, revision, source: "desktop" };
        assert.throws(() => archive(device, revision, [wrong], read), /browser/);
    }
});

test("the package check identifies the smallest set of missing or outdated preview jobs", () => {
    const { requiredPreviews } = require("../scripts/ci/screenshots");
    const stale = new Map([["iphone", 28], ["ipad", 28], ["androidPhone", 28], ["androidTablet", 28]]);
    const missing = [{ device: "webMobile", missing: 1 }, { device: "desktop", missing: 1 }];
    assert.deepEqual(requiredPreviews(stale, [], false), ["android", "ios"]);
    assert.deepEqual(requiredPreviews(stale, [], true), []);
    assert.deepEqual(requiredPreviews(stale, missing, false), ["android", "desktop", "ios", "pwa"]);
    assert.deepEqual(requiredPreviews(stale, missing, true), ["pwa"]);
    stale.set("webDesktop", 1);
    assert.deepEqual(requiredPreviews(stale, missing, true), ["pwa"]);
    assert.deepEqual(requiredPreviews(new Map(), [], false), []);
});

test("an invalid second preview archive never changes the first device or the tracked index", t => {
    const { importPreviews } = require("../scripts/ci/screenshots");
    const { captures } = require("../assets/images/screenshots.json");
    const { zipSync } = require("fflate");
    const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "sm-import-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const sample = captures.find(entry => entry.device === "androidPhone" && entry.feature === "agenda");
    const bytes = fs.readFileSync(path.join(__dirname, "../assets/images", sample.file));
    const entry = { ...sample, revision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim() };
    const valid = path.join(dir, "first.zip");
    const invalid = path.join(dir, "second.zip");
    const manifest = Buffer.from(JSON.stringify({ schemaVersion: 1, captures: [entry] }));
    fs.writeFileSync(valid, zipSync({ "screenshots.json": manifest, [entry.file]: bytes }));
    fs.writeFileSync(invalid, zipSync({ "screenshots.json": manifest }));
    const write = t.mock.method(fs, "writeFileSync", () => assert.fail("Unexpected write to a tracked file"));
    assert.throws(() => importPreviews([]), /one archive/);
    assert.throws(() => importPreviews(Array(8).fill(valid)), /one archive/);
    assert.throws(() => importPreviews([valid, invalid]), /Incomplete archive/);
    assert.throws(() => importPreviews([valid, valid]), /Duplicate/);
    assert.equal(write.mock.callCount(), 0);
});

test("each alternate Apple image is opt-in and limited to hosted testing jobs", () => {
    const read = name => require("yaml").parse(fs.readFileSync(
        path.resolve(__dirname, "../../.github/workflows", name), "utf8"));
    const release = read("releases.yaml");
    const input = release.on.workflow_dispatch.inputs.apple_runner;
    assert.deepEqual(input.options, ["macos-26", "xcode-27", "macos-26-intel"]);
    assert.equal(input.default, "macos-26");
    for (const [caller, filename, job, condition] of [
        ["testing_packages", "testing-packages.yml", "packages", "matrix.format == 'ipa' || matrix.format == 'simulator'"],
        ["device_checks", "device-previews.yml", "preview", "matrix.target == 'ios' || endsWith(matrix.target, '-ios')"],
    ]) {
        const workflow = read(filename);
        assert.equal(release.jobs[caller].with.xcode_27, "${{ inputs.apple_runner == 'xcode-27' }}");
        assert.deepEqual(workflow.on.workflow_call.inputs.xcode_27, { type: "boolean", default: false });
        assert.equal(release.jobs[caller].with.intel_mac, "${{ inputs.apple_runner == 'macos-26-intel' }}");
        assert.deepEqual(workflow.on.workflow_call.inputs.intel_mac, { type: "boolean", default: false });
        const image = workflow.jobs[job]["runs-on"].replace(/\s+/g, " ");
        assert.equal(image, "${{ (" + condition + ") && (inputs.intel_mac && 'macos-26-intel' || inputs.xcode_27 && 'xcode-27' || 'macos-26') || 'ubuntu-24.04' }}");
    }
    for (const [key, job] of Object.entries(release.jobs)) {
        if (!["device_checks", "testing_packages"].includes(key)) {
            assert.doesNotMatch(JSON.stringify(job), /inputs\.(apple_runner|xcode_27|intel_mac)/);
        }
    }
});

test("device jobs cannot trigger automatically, receive release secrets or publish packages", () => {
    const workflow = name => fs.readFileSync(path.resolve(__dirname, "../../.github/workflows", name), "utf8");
    const release = workflow("releases.yaml");
    const preview = workflow("device-previews.yml");
    assert.match(release, /branches: \[master, development, alpha, beta\]/);
    assert.match(release, /github.event_name == 'workflow_dispatch' && github.ref == 'refs\/heads\/testing' &&\s+!inputs.deliver/);
    assert.match(release, /github.event_name != 'workflow_dispatch' \|\| inputs.device_checks == 'off'/);
    assert.match(preview, /github.event_name == 'workflow_dispatch' && github.ref == 'refs\/heads\/testing'/);
    assert.match(preview, /contents: read/);
    assert.doesNotMatch(preview, /^  (?:push|workflow_dispatch|workflow_run|pull_request):|secrets:|secrets\.|eas (?:update|deploy)|gh release/m);
    assert.match(preview, /persist-credentials: false/);
    const devices = ["android", "ios", "desktop", "pwa", "guest", "guest-ios", "pwa-ios", "pwa-android"];
    const options = ["all", ...devices];
    assert.ok(release.includes("options: ['off', " + options.join(", ") + ", packages]"));
    const packages = workflow("testing-packages.yml");
    assert.match(release, /!inputs.deliver && inputs.device_checks == 'packages' && inputs.build_mode == 'local'/);
    assert.match(packages, /github.event_name == 'workflow_dispatch' && github.ref == 'refs\/heads\/testing'/);
    assert.match(packages, /format: \[apk, aab, ipa, simulator\]/);
    assert.match(packages, /app.updates = .*enabled: false/);
    const saved = packages.indexOf("uses: actions/upload-artifact");
    const starts = packages.split("\n      - ").filter(step => step.includes("standalone_launch.py"));
    assert.match(packages, /architectures=arm64\s+if .*x86_64.*architectures="arm64 x86_64"/);
    assert.match(packages, /ARCHS="\$architectures" ONLY_ACTIVE_ARCH=NO/);
    assert.match(packages, /for arch in \$architectures; do\s+xcrun lipo "\$app\/SchoolManager" -verify_arch "\$arch"\s+done/);
    const inspection = packages.indexOf("native_packages.py");
    assert.ok(inspection > 0 && saved > inspection);
    const jobs = require("yaml").parse(packages).jobs;
    assert.equal(jobs.previews["runs-on"], "ubuntu-24.04");
    assert.ok(jobs.previews.steps.some(step => step.with?.["fetch-depth"] === 0));
    assert.match(jobs.previews.steps.find(step => step.id === "review").run,
        /node scripts\/ci\/screenshots.js --release\s+echo "revision=\$GITHUB_SHA" >> "\$GITHUB_OUTPUT"/);
    assert.equal(jobs.packages.needs, "previews");
    assert.equal(jobs.packages.if, "needs.previews.outputs.revision == github.sha");
    assert.ok(jobs.packages.steps.some(step => step.run?.includes('git diff --exit-code "$BUILD_COMMIT" -- assets/images data/captureIndex.ts')));
    assert.deepEqual(starts.map(step => step.match(/if: matrix.format == '(\w+)'/)?.[1]), ["apk", "simulator"]);
    for (const step of starts) assert.ok(packages.indexOf(step) > saved);
    assert.doesNotMatch(packages, /^  (?:push|workflow_dispatch|workflow_run|pull_request):|secrets:|secrets\.|eas (?:update|deploy)|gh release/m);
    assert.ok(release.includes("contains(fromJSON('" + JSON.stringify(options) + "'), inputs.device_checks)"));
    assert.ok(preview.includes("contains(fromJSON('" + JSON.stringify(options) + "'), inputs.target)"));
    assert.ok(preview.includes("inputs.target == 'all' && '" + JSON.stringify(devices) + "'"));
    assert.match(preview, /EXPO_PUBLIC_API_URL: https:\/\/school\.invalid/);
    assert.match(preview, /device_previews.py androidPhone .*\.apk guest/);
    assert.match(preview, /!cancelled\(\) && contains\(fromJSON\('\["android","ios","desktop","pwa"\]'\), matrix.target\) }}\s+uses: actions\/upload-artifact/);
    assert.match(preview, /if: matrix.target == 'pwa'\s+run: \|\s+npm ci[\s\S]*?npm run export:web\s+xvfb-run -a node --test scripts\/ci\/install-pwa\.test\.js/);
    const steps = preview.split("\n      - ");
    const capture = steps.find(step => step.includes("npm run capture:web"));
    assert.match(capture, /if: matrix.target == 'pwa'\s+run: \|\s+npm run capture:web -- --from-export\s+node scripts\/ci\/screenshots\.js --web/);
    for (const target of ["webMobile", "webDesktop"]) {
        assert.ok(capture.includes("node scripts/ci/device-results.js " + target));
        assert.ok(preview.includes("runner.temp }}/" + target + ".zip"));
    }
    const web = steps.find(step => step.includes("npm run test:web"));
    assert.ok(steps.indexOf(capture) < steps.indexOf(web));
    assert.match(web, /if: matrix.target == 'pwa'\s+env:\s+MONGOMS_VERSION: '8\.2\.1'/);
    assert.ok(web.includes("EXPO_PUBLIC_API_URL: " + require("../constants/xcenter.json").api));
    const setNumber = web.indexOf(`BUILD_NUMBER=$(node -p 'require("./scripts/ci/build-context").workflowBuildNumber(process.env.GITHUB_RUN_NUMBER)')`);
    assert.ok(setNumber >= 0 && setNumber < web.indexOf("export BUILD_NUMBER"));
    assert.match(web, /export BUILD_NUMBER\s+npm run export:web/);
    assert.match(web, /npm run export:web\s+npm run test:web[\s\S]*?grep -Fq "\$SCHOOL_DEPLOYMENT" dist\/index.html/);
    assert.match(web, /packageWebsite\('dist', process.env.RUNNER_TEMP \+ '\/test-site'\)/);
    const retained = steps.find(step => step.includes("name: test-site-"));
    assert.ok(steps.indexOf(retained) > steps.indexOf(web));
    assert.match(retained, /if: inputs.target == 'pwa' && matrix.target == 'pwa'\s+uses: actions\/upload-artifact/);
    assert.match(retained, /runner.temp }}\/test-site\s+if-no-files-found: error\s+retention-days: 1/);
    const hostless = steps.filter(step => step.includes("simulator_target.rb"));
    assert.equal(hostless.length, 1);
    assert.match(hostless[0], /id: simulator\s+if: matrix.target == 'pwa-ios' \|\| matrix.target == 'ios'\s+env:\s+EXPO_PUBLIC_API_URL: https:\/\/school\.invalid/);
    const safari = steps.filter(step => step.includes("id: safari"));
    assert.equal(safari.length, 1);
    assert.match(safari[0], /if: matrix.target == 'pwa-ios' && steps.simulator.outcome == 'success'\s+env:\s+EXPO_PUBLIC_API_URL: https:\/\/school\.invalid\s+run: npm run export:web/);
    const launches = steps.filter(step => step.includes("safari_pwa.py"));
    assert.equal(launches.length, 2);
    for (const step of launches) {
        assert.match(step, /steps.safari.outcome == 'success'/);
        assert.match(step, /env:\s+EXPO_PUBLIC_API_URL: https:\/\/school\.invalid/);
    }
    assert.match(preview, /matrix.target == 'pwa-android'\s+env:\s+EXPO_PUBLIC_API_URL: https:\/\/school\.invalid/);
    for (const family of ["iphone", "ipad"]) assert.ok(preview.includes("safari_pwa.py " + family));
    const emulators = steps.filter(block => block.includes("device_previews.py android"));
    assert.equal(emulators.length, 4);
    for (const step of [...emulators, starts[0]]) {
        assert.match(step, /bash \.\.\/scripts\/check-android-acceleration\.sh\s+python3/);
    }
    const acceleration = fs.readFileSync(path.resolve(__dirname, "../../scripts/check-android-acceleration.sh"), "utf8");
    assert.ok(acceleration.includes('runner=$(id -u)'));
    assert.ok(acceleration.includes('KERNEL=="kvm", RUN+="/usr/bin/setfacl -m u:%s:rw /dev/kvm"'));
    assert.match(acceleration, /--sysname-match=kvm --settle[\s\S]*"\$ANDROID_HOME\/emulator\/emulator" -accel-check/);
    assert.doesNotMatch(acceleration, /chmod|MODE=|0666/);
    assert.match(preview, /Select the isolated app entry point\s+if: \$\{\{ !startsWith\(matrix.target, 'pwa'\) }}/);
    for (const device of ["iphone", "ipad", "androidPhone", "androidTablet", "desktop"]) {
        assert.ok(preview.includes("runner.temp }}/" + device + ".zip"));
    }
});

test("the desktop driver can connect late or reject readiness without opening two sessions", async () => {
    let calls = 0;
    const wait = async () => {};
    await waitForDriver(async (endpoint, method) => {
        assert.equal(endpoint, "/status");
        assert.equal(method, "GET");
        calls++;
        if (calls === 1) throw new Error("Connection refused");
        if (calls === 2) throw new Error("Empty reply");
        return { ready: calls > 3 };
    }, wait);
    assert.equal(calls, 4);
    await assert.rejects(waitForDriver(async () => ({ ready: false }), wait), /did not become ready/);
    await assert.rejects(waitForDriver(async () => ({}), wait), /did not become ready/);
});

test("the disposable browser handler rejects non-fixture URLs before opening a browser", async () => {
    const { openPreview, identity } = require("../scripts/ci/desktop-browser");
    for (const url of [identity + "&extra=1", "https://school.invalid/", "https://example.test", "file:///test"]) {
        await assert.rejects(openPreview(url), /Unexpected preview URL/);
    }
});

function resolverContext() {
    return {
        originModulePath: path.resolve(__dirname, "../components/ChatRoom.tsx"),
        sourceExts: ["js", "jsx", "ts", "tsx"], assetExts: new Set(), preferNativePlatform: true,
        getPackageForModule: () => null, resolveAsset: () => null,
        fileSystemLookup: file => fs.existsSync(file)
            ? { exists: true, type: fs.statSync(file).isFile() ? "f" : "d", realPath: file }
            : { exists: false },
    };
}

test("Metro selects live text sizing only for Android", () => {
    const { resolve } = require("metro-resolver");
    const context = resolverContext();
    for (const platform of ["android", "ios", "web"]) {
        const selected = resolve(context, "./Typography", platform).filePath;
        const file = platform === "android" ? "Typography.android.tsx" : "Typography.tsx";
        assert.equal(selected, path.resolve(__dirname, "../components", file));
    }
});

test("native keyboard, calendar and microphone adapters require mobile captures and resolve separately on web", () => {
    const { resolve } = require("metro-resolver");
    const { changesCapture } = require("../scripts/ci/screenshots");
    const context = resolverContext();
    for (const [origin, file, extension] of [
        ["components/ChatRoom.tsx", "ChatViewport", ".tsx"],
        ["components/ExamCalendar.tsx", "MonthGrid", ".tsx"],
        ["utils/useVoiceDraft.ts", "useVoiceCapture", ".ts"],
    ]) {
        const native = path.join(path.dirname(origin), file + extension);
        const browser = native.replace(extension, ".web" + extension);
        context.originModulePath = path.resolve(__dirname, "..", origin);
        for (const platform of ["ios", "android", "web"]) {
            const selected = resolve(context, "./" + file, platform).filePath;
            assert.equal(path.relative(path.join(__dirname, ".."), selected), platform === "web" ? browser : native);
        }
        assert.equal(changesCapture([native]), true);
        for (const device of ["iphone", "ipad", "androidPhone", "androidTablet"]) {
            assert.equal(changesCapture([native], device), true);
        }
        for (const device of ["webDesktop", "webMobile", "desktop"]) {
            assert.equal(changesCapture([native], device), false);
            assert.equal(changesCapture([native, browser], device), true);
            assert.equal(changesCapture([native, origin], device), true);
            assert.equal(changesCapture([native, "components/ChatComposer.tsx"], device), true);
        }
    }
});

test("changes to the image reader never hide changes inside a capture", () => {
    const { changesCapture } = require("../scripts/ci/screenshots");
    const readers = ["components/ScreenshotFrame.tsx", "components/Introduction.tsx"];
    assert.equal(changesCapture(readers), false);
    for (const file of ["components/landing.css", "components/PwaInstallPrompt.web.tsx"]) {
        for (const device of ["webDesktop", "webMobile"]) assert.equal(changesCapture([file], device), true);
        for (const device of ["androidPhone", "ipad", "desktop"]) {
            assert.equal(changesCapture([file], device), false);
            assert.equal(changesCapture([file, "components/Agenda.tsx"], device), true);
        }
    }
    for (const file of ["scripts/ci/desktop-styles.js", "src-tauri/tauri.conf.json"]) {
        assert.equal(changesCapture([file], "desktop"), true);
        assert.equal(changesCapture([file], "webDesktop"), false);
    }
    for (const file of ["scripts/patch-web-images.js", "scripts/patch-desktop-styles.js"]) {
        for (const device of ["webMobile", "webDesktop", "desktop"]) assert.equal(changesCapture([file], device), true);
        for (const device of ["androidPhone", "ipad"]) assert.equal(changesCapture([file], device), false);
    }
    for (const file of ["components/Agenda.tsx", "data/samples.ts", "components/SampleScreen.tsx",
        "components/ScreenshotStudio.tsx", "app.config.js", "utils/captureScreens.ts", "locales/it.json"]) {
        assert.equal(changesCapture([...readers, file]), true);
    }
});

test("the desktop package reuses nonce-bearing sheets and rejects unstyled previews", () => {
    const { prepareStyles, checkStyles } = require("../scripts/ci/desktop-styles");
    const template = '<head><style id="expo-reset">body { margin: 0 }</style></head>';
    const html = prepareStyles(template);
    assert.equal(prepareStyles(html), html);
    assert.throws(() => prepareStyles("<head></head>"), /Expo document/);
    assert.equal(html.match(/<style /g).length, 4);
    assert.ok(!html.includes("nonce="));
    assert.ok(!html.includes("ReanimatedPredefinedWebAnimationsStyle"));
    const valid = { rules: 400, icons: "loaded", width: 1180 };
    checkStyles(valid);
    for (const invalid of [{ rules: 0 }, { icons: undefined }, { icons: "loading" }, { width: 500 }]) {
        assert.throws(() => checkStyles({ ...valid, ...invalid }));
    }
});

test("a background app or ordinary tab cannot stand in for the Android launcher window", async () => {
    const { activeWindow } = require("../scripts/ci/installed-android");
    const page = (visible, installed) => ({
        url: () => "http://127.0.0.1:19087/",
        evaluate: async (_fn, origin) => {
            assert.equal(origin, "http://127.0.0.1:19087");
            return { visible, installed };
        },
    });
    let inspected = false;
    const foreign = { url: () => "http://127.0.0.1:19088/", evaluate: () => { inspected = true; } };
    const installed = page(true, true);
    const pages = [foreign, page(true, false), page(false, true), installed];
    const current = await activeWindow({ contexts: () => [{ pages: () => pages }] });
    assert.equal(current, installed);
    assert.equal(inspected, false);
});

test("Safari launches the precise manifest icon instead of the adjacent UI test runner", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "../../scripts/SafariUITests.swift"), "utf8");
    const manifest = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../public/manifest.webmanifest"), "utf8"));
    const titles = JSON.parse(/let titles = (\[.*\])/.exec(source)[1]);
    assert.deepEqual(titles, [manifest.short_name, manifest.name]);
    assert.equal(titles.includes("SchoolPreviewTests"), false);
    assert.ok(source.includes('format: "label IN %@ OR identifier IN %@", titles, titles'));
    assert.ok(source.includes('["More", "More Options", "Page Menu"]'));
    assert.ok(source.includes('["Share", "Share…", "Share..."]'));
    assert.ok(source.includes('try confirmInstallation(in: browser)'));
    assert.ok(source.includes('allElementsBoundByIndex.filter { $0.exists && $0.isEnabled && $0.isHittable }'));
    assert.ok(source.includes('actions.count == 1 ? actions.first : nil'));
    assert.ok(!source.includes('browser.buttons["Add"].firstMatch'));
    assert.ok(source.includes("browser.descendants(matching: .any).matching"));
    assert.ok(source.includes("icons.allElementsBoundByIndex.filter { $0.isHittable && $0.frame.midY < dock }"));
    assert.match(source, /XCTAssertEqual\(installed\.count, 1/);
    assert.ok(source.includes("try XCTUnwrap(installed.first).tap()"));
    assert.ok(source.includes('web.wait(for: .runningForeground'));
    const [install, reopen] = source.split("func testReopenWithoutServer()");
    assert.match(install, /"guest agenda"[\s\S]*try backgroundWebApp\(app\)[\s\S]*app\.terminate\(\)[\s\S]*\.notRunning/);
    assert.match(reopen, /for stage in \["after backgrounding", "after force quit"\][\s\S]*try launchFromHome\(\)/);
    assert.match(reopen, /try expect\(agenda,[\s\S]*XCTAssertFalse\(installedButton\("Skip",[\s\S]*app\.terminate\(\)[\s\S]*\.notRunning/);
});

test("Safari may refresh a buttonless offline window once without reinstalling or terminating it", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "../../scripts/SafariUITests.swift"), "utf8");
    const check = source.split("func testReopenWithoutServer()")[1].split("try expect(agenda,")[0];
    assert.match(check, /if !agenda\.waitForExistence[\s\S]*app\.state == \.runningForeground/);
    assert.match(check, /app\.webViews\.count > 0, app\.buttons\.count == 0/);
    assert.match(check, /try backgroundWebApp\(app\)[\s\S]*app = try launchFromHome\(\)[\s\S]*agenda = installedButton\("Add subject", in: app\)/);
    assert.equal(check.match(/try launchFromHome\(\)/g)?.length, 2);
    assert.doesNotMatch(check, /terminate\(|\.open\(|\.launch\(|continue\b|return\b/);
});

test("Safari must reach Home and observe a background state before a cold launch", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "../../scripts/SafariUITests.swift"), "utf8");
    const transition = source.split("private func backgroundWebApp")[1]?.split("@MainActor")[0] || "";
    assert.match(transition, /press\(\.home\)[\s\S]*runningBackgroundSuspended[\s\S]*runningBackground/);
    assert.match(transition, /home\.wait\(for: \.runningForeground/);
    assert.match(transition, /XCTFail\(/);
    assert.doesNotMatch(transition, /\.terminate\(|\.launch\(|\.notRunning\s*\{\s*return/);
});

test("a stalled desktop renderer may restart once and must deliver its own complete set", async () => {
    const { waitForCaptures } = require("../scripts/ci/device-results");
    const noDelay = async () => {};
    let attempts = 0;
    let images = 0;
    const restart = async () => { attempts++; };
    await waitForCaptures(3, async () => [attempts ? images++ : 1, ""], restart, noDelay);
    assert.equal(attempts, 1);
    assert.equal(images, 4);

    attempts = 0;
    await assert.rejects(waitForCaptures(3, async () => [2, ""], restart, noDelay), /Only 2/);
    assert.equal(attempts, 1);
    await assert.rejects(waitForCaptures(3, async () => [1, "failed"], restart, noDelay), /failed/);
    await assert.rejects(waitForCaptures(3, async () => [4, ""], restart, noDelay), /Unexpected/);
    assert.equal(attempts, 1);
});

test("the desktop driver accepts the whole sample view and rejects clipped, missing and corrupt pixels", () => {
    const { desktopFrame } = require("../scripts/ci/device-results");
    const { captures } = require("../assets/images/screenshots.json");
    const details = captures.find(entry => entry.device === "desktop" && entry.feature === "chat");
    const bytes = fs.readFileSync(path.resolve(__dirname, "../assets/images", details.file));
    const frame = { details, visible: true, width: details.width, height: details.height - 0.4 };
    const result = desktopFrame(frame, bytes);
    assert.equal(result.height, details.height);
    assert.equal(result.width, details.width);
    assert.equal(result.file, details.file);
    assert.throws(() => desktopFrame({ ...frame, visible: false }, bytes), /Incomplete/);
    assert.throws(() => desktopFrame({ ...frame, height: frame.height + 30 }, bytes), /Clipped/);
    assert.throws(() => desktopFrame({ ...frame, width: 410 }, bytes), /Incomplete/);
    assert.throws(() => desktopFrame(frame, Buffer.alloc(20)), /Missing/);
    assert.throws(() => desktopFrame(frame, bytes.subarray(0, 60)), /Invalid/);
});
