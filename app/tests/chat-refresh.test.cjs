// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load.cjs");

const settle = () => new Promise(resolve => setImmediate(resolve));

function room(replies = []) {
    let now = 0;
    const pending = new Map();
    const calls = [];
    const { chatRefresh } = load("data/chatRefresh.ts", new Map(), {}, {
        Date: { now: () => now }, Math: { ...Math, min: Math.min, floor: Math.floor, random: () => 0.5 },
        AbortController,
        setTimeout(callback, delay) {
            assert.equal(pending.size, 0, "Only one timer should be active");
            pending.set(callback, now + delay);
            return callback;
        },
        clearTimeout(callback) { pending.delete(callback); },
    });
    const reader = chatRefresh(async (explicit, signal) => {
        calls.push({ explicit, signal });
        const next = replies.shift();
        if (next instanceof Error) throw next;
        return next;
    });

    async function advance(ms) {
        const end = now + ms;
        while (pending.size) {
            const [[fn, at]] = pending;
            if (at > end) break;
            pending.delete(fn);
            now = at;
            fn();
            await settle();
        }
        now = end;
    }
    return { reader, calls, pending, advance };
}

test("a slow read never overlaps a poll and a normal tick reads one page", async () => {
    const slow = Promise.withResolvers();
    const { reader, calls, advance, pending } = room([slow.promise]);
    reader.refresh();
    assert.equal(calls.length, 0);
    reader.setActive(true);
    reader.setActive(true);
    reader.refresh();
    await advance(60_000);
    assert.equal(calls.length, 1);
    slow.resolve();
    await settle();
    await advance(14_999);
    assert.equal(calls.length, 1);
    await advance(1);
    assert.deepEqual(calls.map(c => c.explicit), [true, false]);
    reader.setActive(false);
    assert.equal(pending.size, 0);
});

test("busy reads back off across suspension, cap delays and restore normal timing after success", async () => {
    const { reader, calls, advance, pending } = room(["busy", "busy", "busy"]);
    reader.setActive(true);
    await settle();
    await advance(30_000);
    reader.setActive(false);
    assert.equal(pending.size, 0);
    await advance(20_000);
    reader.setActive(true);
    await advance(12_499);
    assert.equal(calls.length, 1);
    await advance(1);
    assert.equal(calls.length, 2);
    await advance(245_000);
    assert.equal(calls.length, 4);
    await advance(15_000);
    assert.deepEqual(calls.map(c => c.explicit), [true, true, true, true, false]);
});

test("a failed page resumes from the cursor and manual refresh replaces a scheduled retry", async () => {
    const { reader, calls, advance } = room([undefined, new Error("offline"), "retry", undefined]);
    reader.setActive(true);
    await settle();
    await advance(47_500);
    assert.deepEqual(calls.map(c => c.explicit), [true, false, false]);
    reader.refresh();
    await settle();
    await advance(62_500);
    assert.deepEqual(calls.map(c => c.explicit), [true, false, false, true, false, false, false, false]);
});

test("full queues spread first attempts and leave room for classmates after a successful read", async () => {
    const { reader, calls, advance } = room(["capacity", "slow", "capacity", undefined]);
    reader.setActive(true);
    await settle();
    await advance(84_999);
    assert.equal(calls.length, 1);
    await advance(1);
    assert.equal(calls.length, 2);
    await advance(119_999);
    assert.equal(calls.length, 2);
    await advance(1);
    // The room already has a page. An ordinary retry is enough.
    await advance(62_499);
    assert.equal(calls.length, 3);
    await advance(1);
    await advance(15_000);
    assert.deepEqual(calls.map(c => c.explicit), [true, true, false, false, false]);
});

test("a slower automatic refresh does not block a deliberate read or survive closing the room", async () => {
    const { reader, calls, pending } = room(["slow", "slow"]);
    reader.setActive(true);
    await settle();
    reader.refresh();
    await settle();
    assert.deepEqual(calls.map(c => c.explicit), [true, true]);
    reader.setActive(false);
    assert.equal(pending.size, 0);
});

test("late replies cannot restart a hidden or revoked room", async () => {
    const old = Promise.withResolvers();
    const fresh = Promise.withResolvers();
    const { reader, calls, advance, pending } = room([old.promise, fresh.promise]);
    reader.setActive(true);
    reader.setActive(false);
    assert.equal(calls[0].signal.aborted, true);
    reader.setActive(true);
    old.resolve("busy");
    await settle();
    assert.equal(pending.size, 0);
    reader.deny();
    assert.equal(calls[1].signal.aborted, true);
    fresh.resolve();
    reader.setActive(false);
    reader.setActive(true);
    await settle();
    await advance(300_000);
    assert.equal(calls.length, 2);
    reader.refresh();
    assert.equal(calls.length, 3);
    await settle();
    reader.deny();
    assert.equal(pending.size, 0);
});
