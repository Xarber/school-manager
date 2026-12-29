// SPDX-License-Identifier: AGPL-3.0-only
// Expo SDK 58 gives the Swift scanner five seconds even on a cold CI
// machine. Give the same scanner longer. Missing modules must still fail
// the build. Revisit this workaround when updating Expo Autolinking.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const packageFile = require.resolve("expo-modules-autolinking/package.json");
const file = path.join(path.dirname(packageFile), "build/platforms/apple/moduleScanner.js");
const original = "scanner.scanModules(roots, {\n            timeout: 5000\n        })";
const extended = original.replace("5000", "60000");

function extendScan(source, version) {
    assert.equal(version, "58.1.1", "Check whether this Expo version still needs a scanner adjustment.");
    const clean = source.replace(extended, original);
    assert.equal(createHash("sha256").update(clean).digest("hex"),
        "ac35e5e80341ea3706d61ad268ece259b40a09e9d5d61676ed142838a632757a",
        "Unexpected Apple scanner. Check the installed version before building.");
    assert.ok(clean.includes(original));
    return clean.replace(original, extended);
}

if (require.main === module) {
    assert.ok(process.platform === "darwin" && process.env.GITHUB_ACTIONS === "true");
    const source = fs.readFileSync(file, "utf8");
    const result = extendScan(source, require(packageFile).version);
    if (source !== result) fs.writeFileSync(file, result);
    console.log("Expo Apple module discovery has a 60-second timeout.");
}

module.exports = { extendScan, file };
