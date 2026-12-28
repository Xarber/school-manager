// SPDX-License-Identifier: AGPL-3.0-only
// This check needs both workspaces. Run with the isolated browser tests.
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../app/tests/load.cjs');
const { simulateFeed } = require('./simulate-feed');

async function observe(count) {
    const { read, calls, now, schedule, cancel, drain } = await simulateFeed(75);
    let seed = 12;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const { chatRefresh } = load('data/chatRefresh.ts', new Map(), {}, {
        Date: { now }, Math: { min: Math.min, floor: Math.floor, random }, AbortController,
        setTimeout: schedule, clearTimeout: cancel,
    });
    const completed = Array(count).fill(0);
    const errors = [];
    let busy = 0;
    let longest = 0;
    for (let i = 0; i < count; i++) {
        let calendarRead = -Infinity;
        let pending = false;
        const reader = chatRefresh(async explicit => {
            if (pending) errors.push('Overlapping requests');
            pending = true;
            const events = explicit || now() - calendarRead >= 60_000;
            try {
                const duration = await read(i, events);
                if (events) calendarRead = now();
                longest = Math.max(longest, duration);
                completed[i]++;
            } catch (error) {
                if (![429, 503].includes(error.status)) errors.push(error);
                busy++;
                return 'busy';
            } finally {
                pending = false;
            }
        });
        reader.setActive(true);
        // Let the last group finish after the five-minute observation.
        schedule(() => reader.setActive(false), 300_000);
    }
    await drain(330_000);
    assert.deepEqual(errors, []);
    assert.ok(longest < 25_000);
    const successes = completed.reduce((total, current) => total + current, 0);
    assert.equal(calls.filter(item => item.url.includes('/school-people-')).length, successes);
    return { successes, busy, minimum: Math.min(...completed), longest };
}

test('40 students keep receiving updates without overlapping reads or starving one another', async t => {
    const result = await observe(40);
    t.diagnostic(JSON.stringify(result));
    assert.equal(result.busy, 0);
    assert.ok(result.minimum >= 12);
});

test('64 simultaneous readers each recover from temporary admission pressure', async t => {
    const result = await observe(64);
    t.diagnostic(JSON.stringify(result));
    assert.ok(result.minimum >= 5);
    assert.ok(result.successes >= 600);
});
