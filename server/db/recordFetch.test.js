// SPDX-License-Identifier: AGPL-3.0-only
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRecordFetch, withMessageBudget } = require('./recordFetch');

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

test('a homework read can pass timeline reads but never a waiting write', async () => {
    const { send, calls, start } = provider([]);
    const lookup = id => send(record + id, { method: 'GET' }, 'service');
    const timeline = n => withMessageBudget(() => lookup(n), () => start);
    const pending = Array.from({ length: 12 }, (_, i) => timeline(i));
    pending.push(lookup('homework'), lookup('lessons'));
    pending.push(send(record, { method: 'PUT' }), lookup('after'));
    await Promise.all(pending);
    assert.deepEqual(calls.map(call => call.url.slice(record.length)),
        ['0', '1', '2', 'homework', '3', '4', '5', 'lessons', '6', '7', '8', '9', '10', '11', '', 'after']);
});

test('cancelling an ordinary read leaves the next lookup and the waiting timeline intact', async () => {
    const { send, calls, start } = provider([]);
    const pending = Array.from({ length: 8 }, (_, i) =>
        withMessageBudget(() => send(record + i, { method: 'GET' }, 'service'), () => start));
    const controller = new AbortController();
    const cancelled = send(record + 'cancelled', { signal: controller.signal });
    const lookup = send(record + 'homework');
    controller.abort();
    await Promise.all([...pending, assert.rejects(cancelled, { name: 'AbortError' }), lookup]);
    assert.deepEqual(calls.map(call => call.url.slice(record.length)),
        ['0', '1', '2', 'homework', '3', '4', '5', '6', '7']);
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

const root = 'https://id.xcenter.it/v1/apps/sample/data/';
const school = 'a'.repeat(64);
const group = 'b'.repeat(24);
const feed = root + 'school-chat-' + school;
const read = { method: 'GET', headers: { Authorization: 'Bearer sample' }, credentials: 'omit', redirect: 'error' };

test('a late joiner keeps its own deadline without cancelling another reader or cloning a discarded body', async () => {
    const time = 30_000;
    const timers = new Map();
    const reply = Promise.withResolvers();
    const response = Response.json({ revision: 3 });
    const clone = response.clone.bind(response);
    let clones = 0;
    response.clone = () => { clones++; return clone(); };
    let calls = 0;
    const fetchRecord = createRecordFetch({
        now: () => time,
        schedule(fn, ms) { timers.set(fn, ms); return fn; },
        cancel: fn => timers.delete(fn),
        send: () => { calls++; return reply.promise; },
    });
    const page = age => withMessageBudget(() => fetchRecord(feed, read, 'service'), () => time - age);
    const fresh = page(0);
    const lastSecond = page(22_000);
    const waiting = page(20_000);
    const tooLate = page(24_000);
    assert.deepEqual([...timers.values()], [1000, 3000]);
    timers.keys().next().value();
    await Promise.all([assert.rejects(lastSecond, { status: 429 }), assert.rejects(tooLate, { status: 429 })]);
    reply.resolve(response);
    const replies = await Promise.all([fresh, waiting]);
    assert.equal(calls, 1);
    assert.equal(clones, 1);
    assert.equal(timers.size, 0);
    assert.deepEqual(await Promise.all(replies.map(item => item.json())), [{ revision: 3 }, { revision: 3 }]);
});

test('a concurrent class reads one copy per waiting group through the service SDK', async () => {
    const { createServiceClient } = await import('@xcenter-id/server');
    const { send, calls } = provider([]);
    const { records } = createServiceClient({
        clientId: 'sample', databaseKey: 'xid-db-' + 'a'.repeat(43),
        fetch: (url, options) => send(url, options, 'service'),
    });
    const students = Array.from({ length: 32 }, (_, index) => String(index));
    const results = await Promise.all(students.map(async id => {
        await records.get('schools', school);
        await records.get('school-people-' + school, id);
        await records.list('school-chat-' + school);
        return records.list('events-' + school);
    }));
    assert.equal(new Set(results).size, students.length);
    assert.ok(results.every(item => item.revision === 1));
    assert.equal(calls.filter(item => item.url.includes('school-people-')).length, students.length);
    assert.equal(calls.filter(item => item.url === root + 'schools/' + school).length, 2);
    assert.ok(calls.length < 60, calls.length + ' requests for 32 students');
});

test('share exact service pages only, preserving distinct cursors, headers and private reads', async () => {
    const { send, calls } = provider([]);
    const together = (url, options = read, scope = 'service') => [send(url, options, scope), send(url, options, scope)];
    const posts = root + 'class-posts-' + group;
    const urls = [feed, feed + '?cursor=one', feed + '?cursor=two', root + 'classes/' + group,
        root + 'class-chat-' + group, posts, posts + '?cursor=one'];
    const others = [
        posts + '/single', posts + '?mode=history',
        root + 'school-people-' + school + '/student', root + 'sessions/' + group, root + 'invites/' + group,
        root + 'direct-chat-' + school, feed + '/message', feed + '?other=yes', root + 'schools', root + 'classes/' + school,
    ];
    const responses = await Promise.all([
        ...urls.flatMap(url => together(url)),
        ...others.flatMap(url => together(url)),
        ...together(feed, read, 'user'),
        ...together(feed, { ...read, signal: new AbortController().signal }),
        ...together(feed, { ...read, headers: {} }),
        ...together(feed, { ...read, headers: { ...read.headers, 'If-Match': '"1"' } }),
        ...together(feed, { ...read, headers: { Authorization: 'Bearer other' } }),
    ]);
    assert.equal(new Set(responses).size, responses.length);
    assert.equal(calls.length, urls.length + others.length * 2 + 9);
    for (const url of others) assert.equal(calls.filter(item => item.url === url).length, 2);
    for (const url of urls.slice(1)) assert.equal(calls.filter(item => item.url === url).length, 1);
});

test('new reads never join an earlier write boundary or a request that has already started', async () => {
    const { send, calls } = provider([Response.json({ value: 1 }), new Response(null, { status: 204 }), Response.json({ value: 2 })]);
    const current = async () => (await send(feed, read, 'service')).json();
    const before = current();
    const write = send(feed + '/message', { method: 'DELETE', headers: { 'If-Match': '"1"' } }, 'service');
    const after = Promise.all([current(), current()]);
    assert.deepEqual(await before, { value: 1 });
    assert.equal((await write).status, 204);
    assert.deepEqual(await after, [{ value: 2 }, { value: 2 }]);
    assert.equal(calls.length, 3);

    const started = Promise.withResolvers();
    const reply = Promise.withResolvers();
    let count = 0;
    const load = createRecordFetch({ send: async () => {
        if (++count > 1) return Response.json({ value: 4 });
        started.resolve();
        return reply.promise;
    } });
    const pending = load(feed, read, 'service');
    await started.promise;
    assert.deepEqual(await (await load(feed, read, 'service')).json(), { value: 4 });
    reply.resolve(Response.json({ value: 3 }));
    assert.deepEqual(await (await pending).json(), { value: 3 });
});

test('waiting readers share bounded retries, failures and independent response bodies', async () => {
    const { send, calls } = provider([new Error('Offline'), busy('1'), Response.json({ posts: ['hello'] })]);
    const current = async () => (await send(feed, read, 'service')).json();
    const failed = await Promise.allSettled([current(), current()]);
    assert.ok(failed.every(item => item.status === 'rejected' && item.reason.message === 'Offline'));
    const [first, second] = await Promise.all([current(), current()]);
    first.posts.pop();
    assert.deepEqual(second, { posts: ['hello'] });
    assert.equal(calls.length, 3);
    assert.deepEqual(await current(), { revision: 1 });
});

test('a group rejected by the queue frees its place for a fresh read', async () => {
    const { send, calls } = provider([]);
    const current = () => send(feed, read, 'service');
    const imports = Array.from({ length: 70 }, (_, i) => send(record + i));
    const results = await Promise.allSettled([...imports, current(), current()]);
    for (const result of results.slice(-2)) {
        assert.equal(result.status, 'rejected');
        assert.equal(result.reason.status, 429);
    }
    assert.equal(calls.filter(item => item.url === feed).length, 0);
    assert.deepEqual(await (await current()).json(), { revision: 1 });
    assert.equal(calls.filter(item => item.url === feed).length, 1);
});

test('concurrent members, teachers and suspended accounts retain their own access decisions', async () => {
    const { schoolAccess } = require('./schoolAccess');
    const { membership } = require('./classAccess');
    const { createServiceClient } = await import('@xcenter-id/server');
    let archived = false;
    const calls = [];
    const load = createRecordFetch({ send: async url => {
        const path = url.slice(root.length);
        calls.push(path);
        if (path === 'schools/' + school) return Response.json({ data: { archived, administrators: ['teacher', 'suspended'] } });
        if (path === 'classes/' + group) return Response.json({ data: { archived, teachers: ['teacher'], students: ['student'] } });
        assert.ok(path.startsWith('school-people-' + school + '/'));
        if (path.endsWith('/stranger')) return new Response(null, { status: 404 });
        return Response.json({ data: { disabled: path.endsWith('/suspended') } });
    } });
    const service = createServiceClient({
        clientId: 'sample', databaseKey: 'xid-db-' + 'a'.repeat(43),
        fetch: (url, options) => load(url, options, 'service'),
    });
    const participants = ['student', 'teacher', 'suspended', 'stranger'].map(id => ({
        user: { userinfo_id: id }, provider: { principal: { id, data: {} }, subject: id, service },
    }));
    const outcomes = async check => (await Promise.allSettled(participants.map(check)))
        .map(row => row.status === 'fulfilled' ? row.value : row.reason.status);
    const schoolRoles = () => outcomes(async req => (await schoolAccess(req, school)).staff);
    const classRoles = () => outcomes(async req => (await membership(req, group)).teacher);
    assert.deepEqual(await schoolRoles(), [false, true, 403, 403]);
    assert.deepEqual(await classRoles(), [false, true, 403, 403]);
    assert.equal(calls.length, 6);
    archived = true;
    assert.deepEqual(await schoolRoles(), [404, 404, 404, 404]);
    assert.deepEqual(await classRoles(), [403, 403, 403, 403]);
    assert.equal(calls.length, 8);
});
