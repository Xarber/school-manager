// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const { JSDOM } = require("jsdom");
const load = require("./load.cjs");

function fixture(t, platform) {
    const { window } = new JSDOM("<main><textarea></textarea><input><button>Send</button></main><input>");
    t.after(() => window.close());
    const { document, HTMLElement, HTMLInputElement, HTMLTextAreaElement } = window;
    const frame = document.querySelector("main");
    const editor = frame.querySelector("textarea");
    const board = { getNativeScrollRef: () => frame };
    frame.getBoundingClientRect = () => ({ top: 47, bottom: 117, height: 70 });
    frame.scrollTo = t.mock.fn();
    editor.focus();
    const State = { currentlyFocusedInput: () => document.activeElement === document.body ? undefined : document.activeElement };
    const { revealEditor } = load("utils/revealEditor.ts", new Map(), {
        "react-native": { Platform: { OS: platform }, TextInput: { State } },
    }, { window, document, HTMLElement, HTMLInputElement, HTMLTextAreaElement });
    return { board, frame, editor, window, revealEditor };
}

for (const platform of ["web", "ios", "android"]) {
    test(platform + " adjusts the board only for the covered part of a focused answer", t => {
        const { board, frame, editor, window, revealEditor } = fixture(t, platform);
        const reveal = (top, height = 52) => {
            editor.getBoundingClientRect = () => ({ top, bottom: top + height, height });
            revealEditor(board);
        };
        frame.scrollTop = 90;
        reveal(53);
        reveal(80, 0);
        reveal(180);
        reveal(19);
        reveal(-80);
        reveal(59, 96);
        assert.deepEqual(frame.scrollTo.mock.calls.map(call => ({ ...call.arguments[0] })), [
            { y: 205, animated: false },
            { y: 62, animated: false },
            { y: 0, animated: false },
            { y: 102, animated: false },
        ]);

        editor.blur();
        reveal(165);
        window.document.querySelector("body > input").focus();
        reveal(211);
        revealEditor(null);
        assert.equal(frame.scrollTo.mock.callCount(), 4);
    });
}

test("a notice search follows a keyboard resize without disturbing browser zoom or button focus", t => {
    const { board, frame, window, revealEditor } = fixture(t, "web");
    const search = frame.querySelector("input");
    search.getBoundingClientRect = () => ({ top: 100, bottom: 144, height: 44 });
    search.focus();
    window.visualViewport = { scale: 2 };
    revealEditor(board);
    window.visualViewport.scale = 1;
    revealEditor(board);
    frame.querySelector("button").focus();
    revealEditor(board);
    assert.deepEqual(frame.scrollTo.mock.calls.map(call => ({ ...call.arguments[0] })), [{ y: 27, animated: false }]);
});
