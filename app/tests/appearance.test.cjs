const assert = require("node:assert/strict");
const test = require("node:test");
const load = require("./load.cjs");
const { schemeFor, accentColor, accents, palette, contrast } = load("constants/appearance.ts");

test("unsupported themes follow the system and all existing schemes remain selectable", () => {
    for (const scheme of ["light", "dark", "schoolmanager", "rainbow", "exams", "redgradient"]) {
        assert.equal(schemeFor(scheme, "dark"), scheme);
    }
    for (const broken of ["system", "blue", undefined, null, {}, "__proto__", "LIGHT"]) {
        assert.equal(schemeFor(broken, "light"), "light");
        assert.equal(schemeFor(broken, "dark"), "dark");
    }
});

test("custom colors normalize safely and preserve contrast for text and filled actions", () => {
    assert.equal(accentColor(" fF00BB "), "#ff00bb");
    for (const color of ["#fff", "ffffffaa", "rgb(0,0,0)", "__proto__", 0, "red", "#hg3456", null]) {
        assert.equal(accentColor(color), undefined);
    }
    const colors = [...Object.values(accents), "#000000", "#FFFFFF", "#fff000", "#eeeeef", "#003333", "#11ff22", "invalid"];
    for (const type of ["light", "dark"]) {
        const base = Object.freeze({ type, appThemeGradient: { colors: ["#000000", "#000000"] } });
        for (const accent of colors) {
            const changed = palette(base, { theme: "system", accent, tintBackground: true });
            assert.ok(contrast(changed.primary, "#ffffff") >= 4.5);
            assert.ok(contrast(changed.link, type === "dark" ? "#384e68" : "#dce1ea") >= 4.5);
            const [start, end] = changed.appThemeGradient.colors;
            for (const background of [start, end]) {
                assert.ok(contrast(changed.link, background) >= 4.5);
                assert.ok(contrast(type === "dark" ? "#ffffff" : "#000000", background) >= 4.5);
            }
            assert.equal(palette(base, { theme: "exams", accent, tintBackground: true }).appThemeGradient, base.appThemeGradient);
        }
    }
});

test("all launcher choices refer to configured native resources", () => {
    const { expo } = require("../app.json");
    const [, options] = expo.plugins.find(plugin => Array.isArray(plugin) && plugin[0] === "expo-alternate-app-icons");
    assert.deepEqual(options.map(row => row.name).sort(), ["IconDefault", "IconExams", "IconRainbow", "IconRedgradient"]);
    for (const icon of options) {
        for (const file of [icon.ios.light, icon.ios.dark, icon.ios.tinted, icon.iosNew, icon.android.foregroundImage,
            icon.android.backgroundImage, icon.android.monochromeImage]) {
            assert.ok(require("node:fs").existsSync(require("node:path").resolve(__dirname, "..", file)), file);
        }
    }
});
