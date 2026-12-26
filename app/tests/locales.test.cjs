// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const { readdirSync, readFileSync } = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const en = require("../locales/en.json");
const it = require("../locales/it.json");

function messages(object) {
    if (typeof object === "string") {
        return Array.from(object.matchAll(/%{(\w+)}|{{(\w+)}}/g), match => match[1] || match[2]).sort();
    }
    return Object.fromEntries(Object.entries(object).map(([name, value]) => [name, messages(value)]));
}

test("Italian and English provide the same messages and interpolation fields", () => {
    assert.deepEqual(messages(it), messages(en));
});

test("literal translation keys in app code exist in both catalogues", () => {
    const missing = new Set();

    function check(node) {
        if (ts.isConditionalExpression(node)) {
            check(node.whenTrue);
            check(node.whenFalse);
        } else if (ts.isStringLiteralLike(node)) {
            for (const data of [en, it]) {
                if (node.text.split(".").reduce((o, key) => o?.[key], data) === undefined) missing.add(node.text);
            }
        }
    }

    function inspect(node) {
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) &&
            node.expression.name.text === "t" && ts.isIdentifier(node.expression.expression) &&
            node.expression.expression.text === "i18n" && node.arguments.length) check(node.arguments[0]);
        ts.forEachChild(node, inspect);
    }

    for (const folder of ["app", "components", "constants", "data", "utils"]) {
        const directory = path.resolve(__dirname, "..", folder);
        for (const file of readdirSync(directory, { recursive: true })) {
            if (!/\.tsx?$/.test(file)) continue;
            const source = readFileSync(path.join(directory, file), "utf8");
            inspect(ts.createSourceFile(file, source, ts.ScriptTarget.Latest));
        }
    }
    assert.deepEqual([...missing].sort(), []);
});
