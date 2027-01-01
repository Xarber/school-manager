// SPDX-License-Identifier: AGPL-3.0-only
// This check needs both workspaces. Run with the isolated browser tests.
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../app/tests/load.cjs');
const { simulateFeed } = require('./simulate-feed');
const { percentile } = require('../db/metrics');

function randomSource(seed) {
    return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

async function observe(count, { latency = 75, traffic = 'school', homeworkChecks = 0, random = randomSource(12) } = {}) {
    const { read, calls, now, schedule, cancel, drain, recovering, homework } = await simulateFeed(latency);
    const { chatRefresh } = load('data/chatRefresh.ts', new Map(), {}, {
        Date: { now }, Math: { min: Math.min, floor: Math.floor, random }, AbortController,
        setTimeout: schedule, clearTimeout: cancel,
    });
    const completed = Array(count).fill(0);
    const errors = [];
    let busy = 0;
    let longest = 0;
    let lastOpening = 0;
    let membershipReads = 0;
    const homeworkResults = Promise.allSettled(Array.from({ length: homeworkChecks }, (_, i) =>
        homework(i, 1 + 2000 * i)));
    for (let i = 0; i < count; i++) {
        const kind = traffic === 'mixed' ? ['class', 'classFeed', 'school'][i % 3] : traffic;
        let calendarRead = -Infinity;
        let pending = false;
        const reader = chatRefresh(async explicit => {
            if (pending) errors.push('Overlapping requests');
            pending = true;
            const events = kind === 'school' && (explicit || now() - calendarRead >= 60_000);
            try {
                const duration = await read(i, events, 0, kind);
                if (events) calendarRead = now();
                longest = Math.max(longest, duration);
                if (!completed[i]) lastOpening = now();
                completed[i]++;
                if (kind === 'school') membershipReads++;
                if (recovering()) return 'slow';
            } catch (error) {
                if (![429, 503].includes(error.status)) errors.push(error);
                busy++;
                if (error.status === 503 && recovering()) return 'capacity';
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
    const membership = calls.filter(item => item.url.includes('/school-people-')).length;
    if (!homeworkChecks) assert.equal(membership, successes);
    // A refused timeline may already have checked membership before
    // reaching its deadline. No successful school read may skip it.
    assert.ok(membership >= membershipReads);
    const tasks = await homeworkResults;
    assert.equal(tasks.filter(result => result.status === 'fulfilled').length, homeworkChecks);
    const homeworkP95 = homeworkChecks ? percentile(tasks.map(result => result.value), 0.95) : undefined;
    return { successes, busy, minimum: Math.min(...completed), longest, lastOpening, homeworkP95, reads: calls.length };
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

for (const traffic of ['mixed', 'school']) {
    test('128 readers can open ' + traffic + ' feeds while classmates check homework', async t => {
        const result = await observe(128, { traffic, latency: 300, homeworkChecks: 150 });
        t.diagnostic(JSON.stringify(result));
        assert.ok(result.busy > 0);
        assert.ok(result.minimum >= 1);
        assert.ok(result.lastOpening < 150_000);
        assert.ok(result.homeworkP95 < 750);
    });
}

test('opening a feed under pressure recovers across different group sizes and retry times', async t => {
    const groups = [
        [64, 75, 'school'], [65, 125, 'mixed'], [80, 75, 'school'], [96, 125, 'classFeed'],
        [96, 300, 'mixed'], [112, 250, 'school'], [128, 125, 'mixed'], [128, 300, 'school'],
        [128, 300, 'mixed'], [128, 125, 'classFeed'],
    ];
    let readers = 0;
    let last = 0;
    let reads = 0;
    let refused = 0;
    for (const seed of [12, 301, 24591, 45031]) {
        const random = randomSource(seed);
        for (const [count, latency, traffic] of groups) {
            const result = await observe(count, { latency, traffic, homeworkChecks: 150, random });
            const scenario = [seed, count, latency, traffic].join(' / ');
            assert.ok(result.minimum >= 1, scenario);
            assert.ok(result.lastOpening < 150_000, scenario);
            assert.ok(result.homeworkP95 < 750, scenario);
            readers += count;
            last = Math.max(last, result.lastOpening);
            reads += result.reads;
            refused += result.busy;
        }
    }
    t.diagnostic(JSON.stringify({ readers, last, reads, refused }));
});
