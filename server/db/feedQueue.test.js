// SPDX-License-Identifier: AGPL-3.0-only
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter, once } = require('node:events');
const { randomBytes } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { createFeedQueue, slowPolling } = require('./feedQueue');
const auth = require('./middleware/auth');
const { createApp } = require('../index');
const { fixture } = require('./testApi');

process.env.JWT_SECRET = randomBytes(32).toString('hex');

test('disconnected waiters leave in order and a response can only free one place', async () => {
    let time = 0;
    const enter = createFeedQueue({ now: () => time });
    const active = Array.from({ length: 16 }, () => new EventEmitter());
    for (const [i, response] of active.entries()) assert.equal(await enter(i, response), true);

    const waiting = Array.from({ length: 48 }, () => new EventEmitter());
    const started = [];
    const promises = waiting.map((response, i) => enter(i, response).then(ok => {
        if (ok) started.push(i);
        return ok;
    }));
    assert.equal(enter.recovering(), false);
    assert.equal(await enter(49, new EventEmitter()), false);
    assert.equal(enter.recovering(), true);
    assert.equal(slowPolling({ locals: { enterFeed: enter } }), true);
    assert.equal(slowPolling({ locals: {} }), undefined);
    waiting[0].emit('close');
    assert.equal(await promises[0], false);
    active[0].emit('finish');
    active[0].emit('close');
    assert.equal(await promises[1], true);
    assert.deepEqual(started, [1]);
    waiting[1].emit('close');
    assert.equal(await promises[2], true);
    assert.deepEqual(started, [1, 2]);
    for (const response of waiting.slice(3).reverse()) response.emit('close');
    assert.equal((await Promise.all(promises)).filter(Boolean).length, 2);
    for (const response of [...active, ...waiting]) {
        response.emit('finish');
        assert.equal(response.listenerCount('close') + response.listenerCount('finish'), 0);
    }
    // Let clients that were refused get their next turn. No timer or
    // per-student history should survive the recovery window.
    time += 119_999;
    assert.equal(enter.recovering(), true);
    time++;
    assert.equal(enter.recovering(), false);
    assert.equal(slowPolling({ locals: { enterFeed: enter } }), undefined);
});

test('one account cannot occupy the queue across several tabs or keep a slot after leaving', async () => {
    const enter = createFeedQueue();
    const tabs = Array.from({ length: 5 }, () => new EventEmitter());
    for (let i = 0; i < 4; i++) assert.equal(await enter('owner', tabs[i]), true);
    assert.equal(await enter('owner', tabs[4]), false);
    const other = new EventEmitter();
    assert.equal(await enter('other', other), true);
    tabs[0].emit('close');
    assert.equal(await enter('owner', tabs[4]), true);
    for (const response of [...tabs, other]) response.emit('finish');
    assert.equal(await enter('owner', { destroyed: true }), false);
    assert.equal(enter.recovering(), false);
});

test('only admitted shared pages carry the recovery hint, with roster checks on every read', async t => {
    let enter;
    const { classroom, add } = await fixture(t, { onFeed: queue => { enter = queue; } });
    const { classid, alice, bob } = await classroom();
    const outsider = await add('other');
    const page = { kind: 'classFeed', target: classid };
    const initial = await alice.request('chat/messages', page);
    assert.equal('slowPolling' in initial, false);

    // Fill the service queue without requesting any actual school data.
    const readers = Array.from({ length: 64 }, () => new EventEmitter());
    const admissions = readers.map((connection, i) => enter(i, connection));
    try {
        assert.equal(await enter('overflow', new EventEmitter()), false);
    } finally {
        for (const reader of readers.reverse()) reader.emit('close');
        await Promise.all(admissions);
    }

    const repeated = await alice.request('chat/messages', page);
    assert.deepEqual(repeated, { ...initial, slowPolling: true });
    const denied = await outsider.request('chat/messages', page, 403);
    assert.equal('slowPolling' in denied, false);
    alice.friends.add(bob.subject);
    const direct = await alice.request('chat/messages', { kind: 'direct', target: bob.subject });
    assert.equal('slowPolling' in direct, false);
});

function signed(expiresIn) {
    return jwt.sign({ xcenter: true, session_id: 'session', principal: 'student' }, process.env.JWT_SECRET, {
        issuer: 'school-manager', audience: 'school-manager-api', algorithm: 'HS256', expiresIn,
    });
}

test('expired credentials and closed connections never start storage work after a wait', async () => {
    for (const mode of ['expired', 'closed', 'cancelled']) {
        const token = signed(30);
        const original = Date.now;
        let calls = 0;
        const req = {
            get: key => key === 'Authorization' ? 'Bearer ' + token : undefined,
            app: { locals: { identity: { serviceRecords: async () => { calls++; } } } },
        };
        const res = { locals: { enterFeed: () => {
            if (mode === 'expired') Date.now = () => original() + 60_000;
            else res.destroyed = true;
            return mode !== 'cancelled';
        } } };
        let next = 0;
        try {
            await auth(req, res, () => next++);
        } finally {
            Date.now = original;
        }
        assert.equal(calls, 0);
        assert.equal(req.user, undefined);
        assert.equal(next, mode === 'expired' ? 1 : 0);
    }
});

test('only signed school and class requests queue, with session checks after admission', async t => {
    const entered = [];
    const lookups = [];
    let expired = false;
    const service = { records: { get: async collection => {
        lookups.push(collection);
        const data = collection === 'principals' ? { ready: true }
            : { expiry: expired ? 0 : Date.now() + 60_000, createdAt: Date.now() };
        return { data };
    } } };
    const app = createApp({ identity: { service }, authenticate(req, res, next) {
        const enter = res.locals.enterFeed;
        if (enter) {
            res.locals.enterFeed = (owner, connection) => {
                entered.push(owner);
                if (entered.length === 1) return false;
                expired = true;
                return enter(owner, connection);
            };
            res.locals.enterFeed.recovering = () => true;
        }
        return auth(req, res, next);
    } });
    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port + '/api/chat/';
    async function read(kind, token = signed(60), action = 'messages') {
        return fetch(url + action, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
            body: JSON.stringify({ kind }),
        });
    }
    assert.equal((await read('school', signed(-30))).status, 401);
    assert.equal((await read('class', 'invalid')).status, 401);
    assert.deepEqual(entered, []);
    const busy = await read('school');
    assert.equal(busy.status, 503);
    const refusal = await busy.json();
    assert.equal(refusal.code, 'STORAGE_BUSY');
    assert.equal(refusal.slowPolling, true);
    assert.deepEqual(lookups, []);
    assert.equal((await read('class')).status, 401);
    assert.deepEqual(lookups, ['principals', 'sessions-student']);
    assert.equal((await read('classFeed')).status, 401);
    assert.equal((await read('direct')).status, 401);
    assert.equal((await read('class', signed(60), 'publish')).status, 401);
    assert.deepEqual(entered, ['student', 'student', 'student']);
});
