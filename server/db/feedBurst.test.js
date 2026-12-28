// SPDX-License-Identifier: AGPL-3.0-only
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createRecordFetch, withMessageBudget } = require('./recordFetch');
const { simulateFeed } = require('../scripts/simulate-feed');

const school = 'a'.repeat(64);

async function openFeed(count, spread, latency) {
    const { read, drain, calls } = await simulateFeed(latency);
    const results = Promise.allSettled(Array.from({ length: count }, (_, i) =>
        read(i, true, Math.floor(spread * i / count))));
    await drain(60_000);
    const completed = [];
    for (const result of await results) {
        if (result.status === 'fulfilled') completed.push(result.value);
        else assert.ok([429, 503].includes(result.reason.status), result.reason);
    }
    return { calls, completed };
}

test('40 simultaneous opens keep every session and membership read within the app timeout', async () => {
    for (const [spread, latency] of [[0, 75], [2000, 300]]) {
        const { calls, completed } = await openFeed(40, spread, latency);
        assert.equal(completed.length, 40);
        assert.ok(Math.max(...completed) < 25_000);
        for (const path of ['/principals/', '/sessions-', '/school-people-']) {
            assert.equal(calls.filter(item => item.url.includes(path)).length, 40);
        }
        assert.ok(calls.length < 160);
        if (!spread) {
            for (let i = 16; i < calls.length; i++) assert.ok(calls[i].time - calls[i - 1].time >= 150);
        }
    }
});

test('sustained traffic retains bounded retries without starving later readers', async () => {
    const { completed } = await openFeed(64, 15_000, 75);
    assert.ok(completed.filter(time => time < 25_000).length >= 58);
    assert.ok(completed.every(time => time < 25_000));
    const steady = await openFeed(64, 22_000, 300);
    assert.equal(steady.completed.length, 64);
});

test('readers outside the time budget stop before fetching their profiles or sessions', async () => {
    const { completed, calls } = await openFeed(64, 0, 75);
    assert.equal(completed.length, 48);
    for (const path of ['/principals/', '/sessions-', '/school-people-']) {
        assert.equal(calls.filter(item => item.url.includes(path)).length, 48);
    }
    assert.ok(completed.every(time => time < 25_000));
});

test('only the timeline endpoint has an opening allowance, even before session lookup', async t => {
    const { createApp } = require('../index');
    const app = createApp({ authenticate: async (req, res) => {
        let clock = Date.now();
        const get = createRecordFetch({
            now: () => clock, wait: async delay => { clock += delay; },
            send: async () => new Response(null, { status: 204 }),
        });
        const reads = Array.from({ length: 80 }, (_, i) =>
            get('https://id.xcenter.it/v1/apps/sample/data/principals/' + i, { method: 'GET' }, 'service'));
        const replies = await Promise.allSettled(reads);
        res.json(replies.filter(result => result.status === 'fulfilled').length);
    } });
    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port + '/api/chat/';
    const read = async (path, method = 'POST') => (await fetch(url + path, { method })).json();
    assert.deepEqual(await Promise.all([read('messages'), read('publish'), read('messages', 'GET')]), [80, 69, 69]);
});

test('slow pages stop before the client timeout, while private records keep their own budget', async () => {
    let time = 0;
    let calls = 0;
    const now = () => time;
    const load = createRecordFetch({
        now, send: async () => { calls++; return Response.json({}); },
    });
    const url = 'https://id.xcenter.it/v1/apps/sample/data/events-' + school;
    await withMessageBudget(async () => {
        await load(url, { method: 'GET' }, 'service');
        time += 23_500;
        await assert.rejects(load(url, { method: 'GET' }, 'service'), { status: 429 });
        await load(url, { method: 'GET' });
    }, now);
    assert.equal(calls, 2);
});
