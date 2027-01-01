// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const React = require("react");
const load = require("./load.cjs");
const mount = require("./render.cjs");
const en = require("../locales/en.json");

async function compose(t, initial) {
    const props = { value: "", onPost: t.mock.fn(), onChange: t.mock.fn(), ...initial };
    const screen = { width: 390, height: 844, fontScale: 1 };
    let pressKey;
    const native = {
        StyleSheet: { create: obj => obj }, Platform: { OS: "web" },
        View: ({ children }) => React.createElement("div", null, children),
        ScrollView: ({ children }) => React.createElement("div", { role: "region" }, children),
        Pressable: ({ onPress, accessibilityLabel, disabled, children }) =>
            React.createElement("button", { onClick: onPress, disabled, "aria-label": accessibilityLabel }, children),
    };
    const { default: Composer } = load("components/PostComposer.tsx", undefined, {
        react: React, "react/jsx-runtime": require("react/jsx-runtime"),
        "react-native": native, "react-native-reanimated": { useReducedMotion: () => true },
        "@expo/vector-icons": { Ionicons: () => null },
        "@/components/Typography": {
            useWindowDimensions: () => screen,
            Text: ({ children }) => React.createElement("span", null, children),
            TextInput: ({ placeholder, value, onKeyPress, editable }) => {
                pressKey = onKeyPress;
                return React.createElement("textarea", { placeholder, value, disabled: !editable, readOnly: true });
            },
        },
        "@/data/schoolPost": load("data/schoolPost.ts"),
        "@/constants/i18n": { t: key => key.split(".").reduce((o, name) => o[name], en) },
        "./ChatIdentity": {
            Avatar: () => null, useChatColors: () => ({ theme: {} }),
            draftLabel: placeholder => ({ placeholder }),
        },
        "./Loading": () => "Loading", "./Reveal": native.View,
    });
    const view = await mount(t, () => null, () => React.createElement(Composer, props));
    return {
        ...view, props, screen,
        key: options => view.act(() => pressKey({
            nativeEvent: { key: "Enter", ...options }, preventDefault() {},
        })),
        input: () => document.querySelector("textarea"),
        submit: () => document.querySelector('button[aria-label="Post"]'),
    };
}

test("class drafts have one stable editor and publish only when ready", async t => {
    const { input, submit, props, render, act, screen, key } = await compose(t, { classPost: true });
    const editor = input();
    assert.equal(editor.placeholder, en.schoolPost.classPlaceholder);
    assert.equal(submit(), null);
    props.value = "  \n";
    await render();
    assert.equal(submit(), null);
    props.value = "Bring a ruler";
    await render();
    assert.ok(document.body.textContent.includes(en.schoolPost.classAudience));
    assert.equal(submit().disabled, false);
    await act(() => submit().click());
    assert.equal(props.onPost.mock.callCount(), 1);
    props.availableHeight = 95;
    screen.fontScale = 1.75;
    await render();
    assert.equal(input(), editor);
    assert.equal(editor.value, props.value);
    await key({});
    await key({ isComposing: true, ctrlKey: true });
    assert.equal(props.onPost.mock.callCount(), 1);
    await key({ ctrlKey: true });
    assert.equal(props.onPost.mock.callCount(), 2);
    props.busy = true;
    await render();
    await key({ metaKey: true });
    assert.equal(props.onPost.mock.callCount(), 2);
    assert.equal(submit().disabled, true);
});

test("the audience and counter leave the writing row on narrow screens without replacing the input", async t => {
    const { input, submit, props, render, screen } = await compose(t, {
        value: "x".repeat(3955), availableHeight: 92, tools: React.createElement("button", null, "Photo"),
    });
    screen.width = 1024;
    const editor = input();
    const row = () => editor.parentElement.parentElement;
    const label = en.schoolPost.audience;
    for (const width of [320, 680, 375]) {
        props.availableWidth = width;
        await render();
        assert.equal(input(), editor);
        assert.equal(editor.value, props.value);
        assert.ok(row().contains(submit()));
        assert.ok(row().textContent.includes("Photo"));
        assert.ok(document.body.textContent.includes(label));
        assert.ok(document.body.textContent.includes("45"));
        assert.equal(row().textContent.includes(label), width === 680);
        assert.equal(row().textContent.includes("45"), width === 680);
    }
});

test("school photos can be posted without text and the sample preview cannot publish", async t => {
    const { input, submit, props, render } = await compose(t, { tray: React.createElement("div", null, "Media") });
    assert.equal(input().placeholder, en.schoolPost.placeholder);
    assert.equal(submit(), null);
    assert.ok(document.body.textContent.includes("Media"));
    assert.ok(input().compareDocumentPosition(document.querySelector('[role="region"]')) & 2);
    props.attached = true;
    props.disabled = true;
    await render();
    assert.equal(submit().disabled, true);
    assert.ok(document.body.textContent.includes(en.schoolPost.audience));
    props.disabled = false;
    await render();
    assert.equal(submit().disabled, false);
    props.readOnly = true;
    await render();
    assert.equal(input().disabled, true);
    assert.equal(submit(), null);
});
