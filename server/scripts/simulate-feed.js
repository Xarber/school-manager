// SPDX-License-Identifier: AGPL-3.0-only
// Test-only adapter shared by the API burst tests and the app's polling test.
const { EventEmitter } = require('node:events');
const assert = require('node:assert/strict');
const { createRecordFetch, withMessageBudget } = require('../db/recordFetch');
const { createFeedQueue } = require('../db/feedQueue');

const school = 'a'.repeat(64);

async function simulateFeed(latency) {
    const { createServiceClient } = await import('@xcenter-id/server');
    let time = 0;
    const timers = new Map();
    const calls = [];
    const now = () => time;
    const cancel = timer => timers.delete(timer);
    function schedule(resolve, delay) {
        const handle = {};
        timers.set(handle, { at: time + delay, resolve });
        return handle;
    }

    // Advance only after the SDK and client have handled every reply
    // due at this instant. No real accounts, network traffic or delays.
    async function drain(budget) {
        for (;;) {
            await new Promise(resolve => setImmediate(resolve));
            if (!timers.size) return;
            time = Math.min(...Array.from(timers.values(), timer => timer.at));
            assert.ok(time < budget, 'Simulation exceeded the run budget');
            for (const [handle, timer] of timers) {
                if (timer.at !== time) continue;
                timers.delete(handle);
                timer.resolve();
            }
        }
    }

    const wait = delay => new Promise(resolve => schedule(resolve, delay));
    const enter = createFeedQueue({ schedule, cancel, now });
    const load = createRecordFetch({
        now, wait, schedule, cancel,
        send: async url => {
            calls.push({ time, url });
            await wait(latency);
            return Response.json({ records: [], data: {}, revision: 1 });
        },
    });
    const { records } = createServiceClient({
        clientId: 'sample', databaseKey: 'xid-db-' + 'a'.repeat(43),
        fetch: (url, options) => load(url, options, 'service'),
    });

    async function read(index, events = true, delay = 0, kind = 'school') {
        const response = new EventEmitter();
        try {
            if (delay) await wait(delay);
            const user = 'student-' + index;
            const start = time;
            return await withMessageBudget(async () => {
                if (!await enter(user, response)) throw Object.assign(new Error('Busy'), { status: 503 });
                await Promise.all([records.get('principals', user), records.get('sessions-' + user, 'session')]);
                await wait(latency); // Separate issuer status check.
                if (kind === 'class' || kind === 'classFeed') {
                    const group = 'b'.repeat(24);
                    await records.get('classes', group);
                    await records.list((kind === 'class' ? 'class-chat-' : 'class-posts-') + group);
                    return time - start;
                }
                await records.get('schools', school);
                await records.get('school-people-' + school, user);
                await records.list('school-chat-' + school);
                if (events) await records.list('events-' + school);
                return time - start;
            }, now);
        } finally {
            response.emit('finish');
        }
    }

    async function homework(index, delay) {
        await wait(delay);
        const start = time;
        await records.get('tasks-' + index, 'today');
        return time - start;
    }

    return { schedule, cancel, now, read, homework, drain, calls, recovering: enter.recovering };
}

module.exports = { simulateFeed };
