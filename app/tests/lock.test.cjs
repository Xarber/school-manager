const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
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

test("the installed Android template protects Recents without a permanent screen capture ban", () => {
    const { activity } = require("../plugins/withTaskPrivacy");
    const source = template("android/app/src/main/java/com/helloworld/MainActivity.kt");
    const result = activity(source);
    assert.equal(result, activity(result));
    assert.throws(() => activity(source.replace("super.onCreate(null)", "super.onCreate(state)")));
    assert.match(result, /SDK_INT >= 33\) \{\s+setRecentsScreenshotEnabled\(false\)/);
    assert.match(result, /override fun onPause\(\)[^]*SDK_INT < 33[^]*flags and secure\) == 0/);
    assert.match(result, /window.addFlags\(secure\)[^]*super.onPause\(\)/);
    assert.match(result, /super.onResume\(\)[^]*if \(securedForRecents\) \{\s+window.clearFlags/);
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
