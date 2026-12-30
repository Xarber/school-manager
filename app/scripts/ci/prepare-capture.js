// SPDX-License-Identifier: AGPL-3.0-only
// Only the manual, disposable Actions checkout uses this entry point.
// Don't add a hidden route, command or runtime switch to the real client.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "../..");

function requireRunner(env, revision) {
    assert.equal(env.GITHUB_ACTIONS, "true");
    assert.equal(env.RUNNER_ENVIRONMENT, "github-hosted");
    assert.equal(env.GITHUB_REPOSITORY, "Xarber/school-manager");
    assert.equal(env.GITHUB_EVENT_NAME, "workflow_dispatch");
    assert.equal(env.GITHUB_REF, "refs/heads/testing");
    assert.equal(env.APP_VARIANT, "development");
    assert.equal(env.APP_CHANNEL, "development");
    assert.match(revision, /^[a-f0-9]{40}$/);
    assert.equal(env.GITHUB_SHA, revision);
}

function prepare(type, pkg, config) {
    assert.ok(["ios", "android", "desktop", "guest", "guest-ios"].includes(type));
    assert.equal(pkg.main, "expo-router/entry");
    assert.equal(config.expo.android.package, "com.xarber.schoolmanager");
    const expo = config.expo;
    const extra = { ...expo.extra, captureTarget: type };
    if (type === "ios" || type === "android") {
        // One second each. Use the same byte-to-cache path as an actual
        // attachment, without a network request or microphone permission.
        extra.captureSamples = {
            audio: fs.readFileSync(path.join(__dirname, "sample-voice.m4a"), "base64"),
            video: fs.readFileSync(path.join(__dirname, "sample-video.mp4"), "base64"),
        };
    }
    return {
        // Guest exercises use the original Expo Router entry point.
        pkg: type === "guest" || type === "guest-ios" ? pkg : { ...pkg, main: "scripts/ci/device-preview.tsx" },
        config: { ...config, expo: {
            ...expo,
            updates: { ...expo.updates, enabled: false },
            extra,
        } },
    };
}

function testManifest(xml) {
    // The test runner retrieves only its own app-private PNGs with run-as.
    // The normal application manifest is never modified by a source check.
    assert.equal(xml.match(/<application\b/g)?.length, 1);
    assert.doesNotMatch(xml, /android:(debuggable|testOnly)=/);
    return xml.replace(/<application\b/, '<application android:testOnly="true"');
}

// Only the disposable guest build reports the size of a fixed 16sp
// sample and the focused editor's font. Never read the input value.
function guestTextMetrics(source) {
    const anchor = "schoolFontScale = newConfig.fontScale";
    assert.equal(source.split(anchor).length, 2);
    return source.replace(anchor, `$&
    val requestedScale = newConfig.fontScale
    window.decorView.postDelayed({
      val surface = reactDelegate?.reactRootView
      val pixels = android.util.TypedValue.applyDimension(
        android.util.TypedValue.COMPLEX_UNIT_SP, 16f, resources.displayMetrics
      )
      val react = com.facebook.react.uimanager.PixelUtil.toPixelFromSP(16f)
      val editor = (surface?.findFocus() as? android.widget.EditText)?.textSize
      android.util.Log.i("SchoolGuestText", listOf(requestedScale, resources.configuration.fontScale,
        surface?.resources?.configuration?.fontScale ?: 0f, pixels, react, editor ?: 0f).joinToString(" "))
    }, 500L)`);
}

// The Android Gradle plugin must own debuggability. This checkout uses
// the template's debug key and a test-only package. Keep release bundling,
// the optimizer and the regular lint checks enabled for the preview.
function previewBuild(source) {
    const block = /^        release \{$/gm;
    assert.equal(source.match(block)?.length, 1);
    const release = source.slice(source.search(block)).split("\n        }")[0];
    assert.match(release, /signingConfig signingConfigs\.debug\b/);
    assert.doesNotMatch(release, /\bdebuggable\b/);
    return source.replace(block, "$&\n            debuggable true");
}

if (require.main === module) {
    const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
    requireRunner(process.env, git("rev-parse", "HEAD"));
    const type = process.argv[2];
    if (type === "android-manifest") {
        const target = require("../../app.json").expo.extra.captureTarget;
        assert.ok(target === "android" || target === "guest");
        if (target === "guest") {
            assert.equal(require("../../package.json").main, "expo-router/entry");
            assert.equal(process.env.EXPO_PUBLIC_API_URL, "https://school.invalid");
            const main = path.join(root, "android/app/src/main/java/com/xarber/schoolmanager/MainActivity.kt");
            fs.writeFileSync(main, guestTextMetrics(fs.readFileSync(main, "utf8")));
        }
        const filename = path.join(root, "android/app/src/main/AndroidManifest.xml");
        const manifest = testManifest(fs.readFileSync(filename, "utf8"));
        assert.match(manifest, /android:testOnly="true"/);
        const gradle = path.join(root, "android/app/build.gradle");
        // Only the screenshot harness needs run-as. Keep the normal app
        // non-debuggable and test-only on the isolated emulator.
        if (target === "android") fs.writeFileSync(gradle, previewBuild(fs.readFileSync(gradle, "utf8")));
        fs.writeFileSync(filename, manifest);
    } else {
        assert.equal(git("status", "--porcelain", "--", "package.json", "app.json"), "");
        const { pkg, config } = prepare(type, require("../../package.json"), require("../../app.json"));
        fs.writeFileSync(path.join(root, "package.json"), JSON.stringify(pkg, null, 2));
        fs.writeFileSync(path.join(root, "app.json"), JSON.stringify(config, null, 2));
    }
}

module.exports = { prepare, requireRunner, testManifest, previewBuild, guestTextMetrics };
