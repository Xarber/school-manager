const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const load = require("./load.cjs");

function fixture(platform = "ios") {
    const device = { level: 1, verified: false, value: null };
    const lock = load("utils/deviceLock.ts", undefined, {
        "expo-local-authentication": {
            SecurityLevel: { NONE: 0 },
            getEnrolledLevelAsync: async () => device.level,
            authenticateAsync: async options => {
                device.policy = options;
                return { success: device.verified };
            },
        },
        "expo-secure-store": {
            getItemAsync: async () => device.value,
            setItemAsync: async (key, value) => { device.value = value; },
        },
        "@/constants/i18n": { t: key => key },
        "react-native": { Platform: { OS: platform, Version: 31 } },
    });
    return { lock, device };
}

test("a previous device lock is retained even after a profile update", async () => {
    const { lock, device } = fixture();
    const enabled = { enabled: true, background: true };
    assert.deepEqual({ ...await lock.readDeviceLock(enabled) }, enabled);
    assert.deepEqual({ ...await lock.readDeviceLock(lock.off) }, enabled);
    device.value = "{}";
    await assert.rejects(() => lock.readDeviceLock(lock.off));
});

test("cancelled, missing or rejected device verification cannot grant access or disable the lock", async () => {
    const { lock, device } = fixture("android");
    const enabled = { enabled: true, background: false };
    device.verified = true;
    await lock.changeDeviceLock(enabled);
    assert.equal(device.policy.disableDeviceFallback, false);
    assert.equal(device.policy.biometricsSecurityLevel, "strong");
    device.level = 0;
    await assert.rejects(() => lock.verifyDeviceOwner());
    await assert.rejects(() => lock.changeDeviceLock(lock.off));
    device.level = 1;
    device.verified = false;
    assert.equal(await lock.verifyDeviceOwner(), false);
    assert.equal(await lock.changeDeviceLock(lock.off), null);
    assert.equal((await lock.readDeviceLock(lock.off)).enabled, true);
    device.verified = true;
    assert.equal((await lock.changeDeviceLock(lock.off)).enabled, false);
    assert.equal((await lock.readDeviceLock(enabled)).enabled, false);
});

test("web never offers or claims device authentication", async () => {
    const { lock, device } = fixture("web");
    assert.equal((await lock.readDeviceLock({ enabled: true, background: true })).enabled, false);
    await assert.rejects(() => lock.verifyDeviceOwner());
    assert.equal(device.value, null);
});

function template(filename) {
    return execFileSync("tar", ["-xOzf", path.join(__dirname, "../node_modules/expo/template.tgz"),
        "package/" + filename], { encoding: "utf8" });
}

test("the Android activity keeps drafts while React Native updates the text size", async () => {
    const { AndroidConfig, XML } = require("expo/config-plugins");
    const xml = template("android/app/src/main/AndroidManifest.xml");
    const manifest = await XML.parseXMLAsync(xml);
    const main = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
    const original = main.$["android:configChanges"].split("|");
    const changes = new Set([...original, "fontScale"]);
    const { updateManifest } = require("../plugins/withAndroidFontScale");
    updateManifest(manifest);
    updateManifest(manifest);
    assert.deepEqual(main.$["android:configChanges"].split("|"), [...changes]);
    assert.equal(main.$["android:windowSoftInputMode"], "adjustResize");
    assert.equal(main.$["android:launchMode"], "singleTask");
});

test("font changes remeasure mounted content within the Android window before the parent lays it out", () => {
    const { activity } = require("../plugins/withAndroidFontScale");
    const { activity: privacy } = require("../plugins/withTaskPrivacy");
    const source = template("android/app/src/main/java/com/helloworld/MainActivity.kt");
    for (const result of [activity(privacy(source)), privacy(activity(source))]) {
        assert.equal(result, activity(result));
        assert.equal(result, privacy(result));
        assert.equal(result.match(/override fun onConfigurationChanged/g).length, 1);
        assert.match(result, /super\.onCreate\(null\)[^]*schoolFontScale = resources\.configuration\.fontScale/);
        assert.match(result, /super\.onConfigurationChanged\(newConfig\)[^]*newConfig.fontScale == schoolFontScale/);
        assert.match(result, /reactDelegate\?\.reactRootView[^]*postOnAnimation[^]*root\.requestLayout\(\)/);
        assert.match(result, /DisplayMetricsHolder\.initDisplayMetrics\(root\.context\)\s+root\.postOnAnimation/);
        assert.match(result, /!root\.isAttachedToWindow \|\| root\.width == 0 \|\| root\.height == 0/);
        assert.match(result, /makeMeasureSpec\(root\.width, android\.view\.View\.MeasureSpec\.EXACTLY\)/);
        assert.match(result, /makeMeasureSpec\(root\.height, android\.view\.View\.MeasureSpec\.AT_MOST\)/);
        assert.match(result, /root\.forceLayout\(\)\s+root\.measure\(width, height\)\s+root\.requestLayout\(\)/);
        assert.doesNotMatch(result, /SchoolGuestText/);
        assert.doesNotMatch(result, /\brecreate\(\)/);
    }
    assert.throws(() => activity(source.replace("super.onCreate(null)", "super.onCreate(state)")));
});

test("the installed Android template protects Recents without a permanent screen capture ban", () => {
    const { activity } = require("../plugins/withTaskPrivacy");
    const source = template("android/app/src/main/java/com/helloworld/MainActivity.kt");
    const result = activity(source);
    assert.equal(result, activity(result));
    assert.throws(() => activity(source.replace("super.onCreate(null)", "super.onCreate(state)")));
    assert.match(result, /super\.onCreate\(null\)[^]*SchoolTaskPreview\(window\.decorView\)/);
    assert.equal(result.match(/SchoolTaskPreview\(/g).length, 1);
    assert.match(result, /SDK_INT >= 33\) \{\s+setRecentsScreenshotEnabled\(false\)/);
    assert.match(result, /override fun onPause\(\)[^]*SDK_INT < 33[^]*flags and secure\) == 0/);
    assert.match(result, /window.addFlags\(secure\)[^]*super.onPause\(\)/);
    assert.match(result, /super.onResume\(\)[^]*if \(securedForRecents\) \{\s+window.clearFlags/);
});

test("the Android preview follows window focus even when Overview keeps the activity resumed", t => {
    const { installPreview } = require("../plugins/withTaskPrivacy");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sm-preview-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const file = path.join(dir, "SchoolTaskPreview.kt");

    installPreview(dir);
    const code = fs.readFileSync(file, "utf8");
    assert.match(code, /onWindowFocusChanged[^]*if \(hasFocus\) windows.forEach\(::uncover\)[^]*postOnAnimation\(checkFocus\)/);
    assert.match(code, /SDK_INT >= 29[^]*getGlobalWindowViews\(\)[^]*windows.any \{ it.hasWindowFocus\(\) \}/);
    assert.match(code, /overlay.add\(cover\)[^]*overlay.remove\(cover\)/);
    assert.match(code, /onViewDetachedFromWindow[^]*removeOnWindowFocusChangeListener\(this\)/);

    installPreview(dir);
    assert.equal(fs.readFileSync(file, "utf8"), code);
    fs.writeFileSync(file, "// user file");
    assert.throws(() => installPreview(dir), /unmanaged/);
    assert.equal(fs.readFileSync(file, "utf8"), "// user file");
});

test("the Recents check rejects visible text, transparent and clipped cards", () => {
    const { covered } = require("../scripts/ci/task-preview");
    const card = [20, 20, 180, 380];
    const data = Buffer.alloc(200 * 400 * 4, 255);
    const image = { width: 200, height: 400, data };
    data.fill(0, 0, 200 * 4 * 20); // Surrounding launcher
    assert.equal(covered(image, card), true);
    const title = 4 * (200 * 53 + 38);
    data[title] = 90;
    assert.equal(covered(image, card), false);
    for (let i = 0; i < data.length; i += 4) data.fill(0, i, i + 3);
    assert.equal(covered(image, card), true);
    data[title + 3] = 0;
    assert.equal(covered(image, card), false);
    assert.throws(() => covered(image, [0, 10, 4, 390]), /clipped/);
    assert.throws(() => covered(image, [0, 10, 270, 390]), /clipped/);
});

test("the installed iOS template covers each scene only in the background", () => {
    const { scene } = require("../plugins/withTaskPrivacy");
    const source = template("ios/HelloWorld/SceneDelegate.swift");
    const result = scene(source);
    assert.equal(result, scene(result));
    assert.throws(() => scene(source.replace("ExpoAppSceneDelegate", "SceneBase")));
    assert.equal(result.match(/import UIKit/g).length, 1);
    assert.match(result, /super.sceneDidEnterBackground\(scene\)[^]*window.addSubview\(cover\)/);
    assert.match(result, /super.sceneWillEnterForeground\(scene\)[^]*schoolPreviewCover\?\.removeFromSuperview\(\)/);
    assert.doesNotMatch(result, /DispatchQueue|UIApplication.shared|\.animate\(/);
});
