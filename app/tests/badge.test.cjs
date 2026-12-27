// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const load = require("./load.cjs");
const { verifyBadgeReader, publicAsset } = require("../scripts/ci/web-shell");

const filename = "assets/node_modules/zxing-wasm/dist/reader/zxing_reader." + "a".repeat(32) + ".wasm";
const path = "zxing-wasm/reader/zxing_reader.wasm";

test("the web shell includes the exact QR reader matched to Expo Camera", () => {
    const bytes = fs.readFileSync(require.resolve(path));
    const files = new Map();
    assert.throws(() => verifyBadgeReader(files), /Missing/);
    files.set(filename, bytes);
    assert.ok(publicAsset(filename));
    verifyBadgeReader(files);
    files.set(filename, bytes.subarray(0, -1));
    assert.throws(() => verifyBadgeReader(files), /differs/);
    files.set(filename.replace("node_modules", "other"), bytes);
    assert.throws(() => verifyBadgeReader(files), /ambiguous/);
});

function browser(uri, detector, prepareZXingModule, purgeZXingModule = assert.fail) {
    const location = new URL("https://school.test/profile/schools");
    return load("utils/prepareBadgeReader.web.ts", new Map(), {
        "expo-asset": { Asset: { fromModule: value => ({ uri: value }) } },
        "barcode-detector/ponyfill": { prepareZXingModule, purgeZXingModule }, [path]: uri,
    }, { window: { location }, BarcodeDetector: detector }).prepareBadgeReader;
}

test("native and built-in web readers do not fetch a fallback", async () => {
    await load("utils/prepareBadgeReader.ts").prepareBadgeReader();
    await browser("invalid", class {}, assert.fail)();
});

test("only the local fallback can start, and an interrupted load remains retryable", async () => {
    for (const uri of ["https://other.example/" + filename, "/index.html"]) {
        await assert.rejects(browser(uri, undefined, assert.fail)(), /local badge/);
    }
    let attempts = 0;
    let purges = 0;
    const prepare = browser("/" + filename, undefined, async options => {
        assert.equal(options.overrides.locateFile(), "https://school.test/" + filename);
        assert.equal(options.fireImmediately, true);
        if (!attempts++) throw new Error("offline");
    }, () => purges++);
    await assert.rejects(prepare(), /offline/);
    await Promise.all([prepare(), prepare()]);
    await prepare();
    assert.equal(attempts, 2);
    assert.equal(purges, 1);
});
