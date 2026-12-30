// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

class Key {
    preventDefault() { this.handled = true; }
}

class Choice {
    clicks = 0;
    focus() { this.focused = true; }
    click() { this.clicks++; }
    matches() { return this.disabled; }
    closest() { return this.group; }
    getAttribute(name) { return name === "role" ? this.role : String(!!this.checked); }
}

function keys(OS) {
    const native = { "react-native": { Platform: { OS } } };
    return load("utils/optionKeys.ts", new Map(), native, { KeyboardEvent: Key, HTMLElement: Choice }).optionKeys;
}

function press(row, key, props) {
    const nativeEvent = Object.assign(new Key(), { key, target: row }, props);
    keys("web").onKeyDown({ currentTarget: row, nativeEvent });
    return !!nativeEvent.handled;
}

test("Space changes a focused checkbox once without stealing native or modified keys", () => {
    const row = new Choice();
    assert.ok(press(row, " "));
    assert.ok(press(row, " ", { repeat: true }));
    for (const skip of ["defaultPrevented", "isComposing", "metaKey", "ctrlKey", "altKey", "shiftKey"]) {
        assert.ok(!press(row, " ", { [skip]: true }));
    }
    assert.ok(!press(row, " ", { target: new Choice() }));
    assert.ok(!press(row, "Enter"));
    assert.ok(!press(row, "ArrowDown"));
    row.disabled = true;
    assert.ok(!press(row, " "));
    assert.equal(row.clicks, 1);
    for (const os of ["ios", "android"]) assert.equal(keys(os).onKeyDown, undefined);
});

test("radio arrows wrap inside the active group without clicking an already selected choice", () => {
    const [first, nested, last] = [new Choice(), new Choice(), new Choice()];
    first.role = last.role = "radio";
    assert.ok(!press(first, "ArrowUp"));
    first.group = last.group = { querySelectorAll: () => [first, nested, last] };
    assert.ok(press(first, "ArrowLeft"));
    assert.ok(last.focused);
    assert.equal(last.clicks, 1);
    assert.ok(press(last, "ArrowDown"));
    assert.ok(first.focused);
    assert.equal(first.clicks, 1);
    last.checked = true;
    assert.ok(press(first, "ArrowRight"));
    assert.ok(press(first, "ArrowUp"));
    assert.equal(last.clicks, 1);
    assert.equal(nested.clicks, 0);
});
