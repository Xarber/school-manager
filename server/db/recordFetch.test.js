// SPDX-License-Identifier: AGPL-3.0-only
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRecordFetch } = require('./recordFetch');

const record = 'https://id.xcenter.it/v1/apps/sample/data/classes/example';
const busy = delay => new Response('Busy', { status: 429, headers: delay ? { 'Retry-After': delay } : {} });

function provider(replies) {
    let time = Date.UTC(2026, 8, 1);
    const calls = [];
    const send = createRecordFetch({
        now: () => time,
        wait: async delay => { time += delay; },
        send: async (url, options) => {
            calls.push({ time, url, options });
            const result = replies.shift();
            if (result instanceof Error) throw result;
            return result || Response.json({ revision: 1 });
        },
    });
    return { send, calls, start: time };
}

test('a bulk import shares one budget across users, including concurrent reads', async () => {
    const { send, calls, start } = provider([]);
    await Promise.all(Array.from({ length: 60 }, (_, i) => send(record + i)));
    assert.equal(calls.length, 60);
    assert.equal(calls[15].time, start);
    for (let i = 16; i < calls.length; i++) {
        assert.ok(calls[i].time - calls[i - 1].time >= 150);
    }
    const signal = AbortSignal.abort();
    await assert.rejects(send(record, { signal }), { name: 'AbortError' });
    assert.equal((await send(record)).status, 200);
    assert.equal(calls.length, 61);
});

test('a refused revision write keeps the original condition and honors both Retry-After formats', async () => {
    const after = new Date(Date.UTC(2026, 8, 1, 0, 0, 5)).toUTCString();
    const { send, calls, start } = provider([busy('2'), busy(after)]);
    const options = { method: 'PUT', headers: { 'If-Match': '"3"' }, body: '{}' };
    assert.equal((await send(record, options)).status, 200);
    assert.deepEqual(calls.map(c => c.time - start), [0, 2000, 5000]);
    assert.ok(calls.every(c => c.options === options));
});

test('never replay grants, unguarded writes, conflicts or lost receipts', async () => {
    const { send, calls } = provider([busy(), busy(), busy(), new Response(null, { status: 409 }), new TypeError('Lost')]);
    const put = { method: 'PUT', headers: { 'If-Match': '"0"' } };
    assert.equal((await send('https://id.xcenter.it/token', { method: 'POST' })).status, 429);
    assert.equal((await send(record, { method: 'PUT' })).status, 429);
    assert.equal((await send(record, { method: 'DELETE' })).status, 429);
    assert.equal((await send(record, put)).status, 409);
    await assert.rejects(send(record, put), /Lost/);
    assert.equal(calls.length, 5);
});

test('bounded retries return persistent limits to the SDK without hammering storage', async () => {
    const { send, calls, start } = provider([busy('60'), busy('later'), busy(), busy(), busy()]);
    assert.equal((await send(record)).status, 429);
    assert.equal(calls.length, 1);
    assert.equal((await send(record)).status, 429);
    assert.deepEqual(calls.map(c => c.time - start), [0, 0, 500, 1500, 3500]);
});
