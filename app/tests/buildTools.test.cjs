const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const { createRequire } = require("node:module");

test("Expo and React Native Web still recognize mobile browsers after the parser updates", () => {
    const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
    const pixel = "Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36";
    for (const consumer of ["expo-device", "fbjs/lib/UserAgentData"]) {
        const Parser = createRequire(require.resolve(consumer))("ua-parser-js");
        const phone = new Parser(iphone);
        assert.equal(phone.getOS().name, "iOS");
        assert.equal(phone.getDevice().type, "mobile");
        phone.setUA(pixel);
        assert.equal(phone.getOS().name, "Android");
        assert.equal(phone.getDevice().type, "mobile");
    }
});

test("the Xcode project writer preserves localized property lists and permission settings", () => {
    const useXcode = createRequire(require.resolve("xcode"));
    const plist = useXcode("simple-plist");
    const info = {
        CFBundleDisplayName: "Scuola · Matematica & Fisica",
        CFBundleURLTypes: [{ CFBundleURLSchemes: ["school-manager"] }],
        NSAppTransportSecurity: { NSAllowsArbitraryLoads: false },
        UIApplicationSupportsIndirectInputEvents: true,
        MinimumOSVersion: "16.0",
    };
    const source = plist.stringify(info);
    assert.deepEqual(plist.parse(source), info);
    assert.deepEqual(plist.parse(Buffer.from(source)), info);
});

test("Expo fingerprinting still distinguishes ignored directories and changed native sources", () => {
    const root = path.dirname(require.resolve("@expo/fingerprint/package.json"));
    const { isIgnoredPath } = require(path.join(root, "build/utils/Path.js"));
    assert.equal(isIgnoredPath("assets/icons/logo.png", ["assets/**/*.png"]), true);
    assert.equal(isIgnoredPath("app.config.js", ["assets/**/*.png"]), false);
    assert.equal(isIgnoredPath(".expo/generated.ts", ["**/.expo/**"]), true);
    assert.equal(isIgnoredPath("plugins/update.ts", ["**/.expo/**"]), false);
});
