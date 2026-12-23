// SPDX-License-Identifier: AGPL-3.0-only
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { createHash } = require("node:crypto");

function apply(file, original, reviewed, change) {
    const path = join(__dirname, "../node_modules", file);
    const digest = source => createHash("sha256").update(source).digest("hex");
    const source = readFileSync(path, "utf8");
    if (digest(source) === reviewed) return;
    if (digest(source) !== original) throw new Error("Review native dependency changes in " + file);
    const next = change(source);
    if (digest(next) !== reviewed) throw new Error("Check native dependency replacements in " + file);
    if (process.argv.includes("--check")) throw new Error("Missing native dependency changes in " + file);
    writeFileSync(path, next);
}

module.exports = apply;
