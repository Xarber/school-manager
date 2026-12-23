const test = require("node:test");
const assert = require("node:assert/strict");
const { installMethod } = require("./load.cjs")("data/installation.ts");

test("no installation action in standalone mode and real prompts take priority", () => {
    assert.equal(installMethod("Android Chrome/128", 5, true, true), "installed");
    assert.equal(installMethod("Macintosh Version/18.0 Safari", 1, false, true), "prompt");
});

test("show manual instructions for iPadOS desktop mode, Safari, Android and Chromium", () => {
    assert.equal(installMethod("Macintosh Version/17.0 Safari", 5, false, false), "ios");
    assert.equal(installMethod("iPhone CriOS/121", 5, false, false), "ios");
    assert.equal(installMethod("Macintosh Version/17.1 Safari", 1, false, false), "safari");
    assert.equal(installMethod("Android Chrome/128", 5, false, false), "menu");
    assert.equal(installMethod("Windows Edg/130", 0, false, false), "menu");
    assert.equal(installMethod("Windows Firefox/112", 0, false, false), "none");
});
