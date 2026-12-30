// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");
const sizing = load("utils/textMetrics.ts");

// An Android 15 runner measured 16 sp as 66.9375 px on a 2.625x display.
// The other fixture sizes deliberately use different rates of increase.
const large = {
    scale: 1.75,
    sizes: { 1: 1.75, 15: 24, 16: 25.5, 23: 31, 28: 36 },
    heights: { 15: 33, 16: 34.3, 28: 48 },
};

test("live text changes use each Android size and keep the original style reusable", () => {
    const body = Object.freeze({ fontSize: 16, lineHeight: 23, letterSpacing: -0.5 });
    const style = sizing.measuredStyle(large, body, false);
    assert.equal(style.fontSize, 25.5);
    assert.equal(style.lineHeight, 31);
    assert.equal(style.letterSpacing, -0.875);
    assert.equal(sizing.measuredStyle(large, { fontSize: 28 }, false).fontSize, 36);
    assert.equal(style.minHeight, undefined);
    for (const native of [undefined, null, {}, { fontSize: 99 }, { fontSize: 15, lineHeight: 120 }]) {
        assert.equal(sizing.measuredStyle(large, native, false), undefined);
    }
});

test("a filled field has room for a full line before the next keystroke", () => {
    const field = { fontSize: 16, minHeight: 48, paddingVertical: 10, borderWidth: 1 };
    const input = style => sizing.measuredStyle(large, style, true);
    assert.equal(input(field).minHeight, 57);
    assert.equal(input({ ...field, minHeight: 88 }).minHeight, 88);
    assert.equal(input({ ...field, paddingTop: 6, paddingBottom: 8, borderBottomWidth: 0 }).minHeight, 50);
    assert.equal(input({ fontSize: 16, minHeight: 44, padding: 8 }).minHeight, 51);
    assert.equal(input({ fontSize: 16, minHeight: 44, lineHeight: 28, padding: 8 }).minHeight, 52);
    assert.equal(input({ ...field, height: 128 }).minHeight, undefined);
    assert.equal(input({ fontSize: 16 }).minHeight, undefined);
    const smaller = { sizes: { 16: 13.6 }, heights: { 16: 19 } };
    assert.equal(sizing.measuredStyle(smaller, field, true).minHeight, 48);
});

test("one Android listener resizes the current editor without resetting its ref or selection", () => {
    let active, listener, cleanup;
    const api = load("components/Typography.android.tsx", new Map(), {
        react: {
            createContext: () => ({ Provider: "provider" }),
            useContext: () => active,
            useState: () => [active, value => { active = value; }],
            useEffect: subscribe => { cleanup = subscribe(); },
        },
        "react/jsx-runtime": require("react/jsx-runtime"),
        "@/utils/textMetrics": sizing,
        "react-native": {
            Text: "label", TextInput: "input", StyleSheet: { flatten: style => style },
            useWindowDimensions: () => ({ width: 380, height: 720, fontScale: 1 }),
            DeviceEventEmitter: {
                addListener(name, fn) {
                    assert.equal(name, "schoolManagerTextSize");
                    assert.equal(listener, undefined);
                    listener = fn;
                    return { remove() { listener = undefined; } };
                },
            },
        },
    });
    api.TextSizeProvider({ children: "page" });
    const form = {
        ref: { current: {} }, value: "Triangles", selection: { start: 2, end: 4 },
        style: { fontSize: 16, minHeight: 48, paddingVertical: 10, borderWidth: 1 },
    };
    const initial = api.TextInput(form);
    assert.equal(initial.props.style, form.style);
    assert.equal(api.useWindowDimensions().fontScale, 1);
    listener(large);
    const next = api.TextInput(form);
    assert.equal(next.type, initial.type);
    assert.equal(next.key, initial.key);
    for (const name of ["value", "selection", "ref"]) assert.equal(next.props[name], form[name]);
    assert.equal(next.props.style[1].minHeight, 57);
    assert.equal(next.props.allowFontScaling, false);
    assert.equal(api.Text({ style: { fontSize: 15 } }).props.style[1].fontSize, 24);
    assert.equal(api.Text({ style: form.style, allowFontScaling: false }).props.style, form.style);
    assert.equal(api.Text({ style: form.style, maxFontSizeMultiplier: 1.2 }).props.style, form.style);
    assert.equal(api.useWindowDimensions().fontScale, 1.75);
    assert.equal(api.useWindowDimensions().width, 380);
    listener({ scale: 1, sizes: { 16: 16 }, heights: { 16: 22 } });
    assert.equal(api.TextInput(form).props.style[1].minHeight, 48);
    cleanup();
    assert.equal(listener, undefined);
});
