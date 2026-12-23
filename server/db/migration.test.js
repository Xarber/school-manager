const assert = require('node:assert/strict');
const test = require('node:test');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { createApp } = require('../index');
const { UserInfo, UserData } = require('./models/User');
const { Account } = require('./models/Account');
const { Debug } = require('./models/Debug');
const { Class } = require('./models/Class');
const { Lesson } = require('./models/Lesson');
const { Subject } = require('./models/Subject');
const { Session } = require('./models/Session');
const { Verification } = require('./models/Verification');
const { hash } = require('./xcenter');
const { container } = require('./testContainer');
const { accountFor, principalId } = require('./principals');
const { amend, get } = require('./records');

const opaque = () => randomBytes(32).toString('hex');
const origin = 'https://app.example.test';
const identity = { sub: 'synthetic', email: 'sample@example.test', email_verified: true,
    given_name: 'Sample', family_name: 'Student', preferred_username: 'learner' };

async function sourceRecords() {
    const dates = { addedAt: new Date().toISOString(), editedAt: Date.now() };
    const common = { ...dates, userid: 'legacy-id' };
    const account = await Account.create(common);
    const info = await UserInfo.create({ ...common, name: 'Previous', surname: 'Name', email: identity.email });
    const lesson = await Lesson.create({ ...dates, title: 'Geometry', description: 'Circles', teacher: info.id,
        date: '2027-01-08', time: '10:00' });
    const subject = await Subject.create({ ...dates, name: 'Mathematics', lessons: [lesson.id], maxgrade: 10 });
    const group = await Class.create({ ...dates, students: [info.id], subjects: [subject.id], name: 'Group 3' });
    const user = await UserData.create({ ...common, userInfo: info.id, settings: { theme: 'dark', activeClassId: group.id },
        classes: [group.id] });
    await Debug.create(common);
    return { account, info, lesson, subject, group, user };
}

async function start(t) {
    // Use an isolated loopback database and synthetic issuer. No .env file is read.
    process.env.JWT_SECRET = opaque();
    process.env.XCENTER_CLIENT_ID = 'test-application';
    process.env.XCENTER_DATABASE_KEY = opaque();
    process.env.XCENTER_REDIRECT_URI = 'https://api.example.test/api/account/callback';
    process.env.XCENTER_WEB_ORIGINS = origin;
    const service = container();
    const client = {
        ...container(), userInfo: async () => identity, friends: async () => ({ friends: [{ username: 'test' }] }),
        accountOverview: async () => ({ storage: { used: 120, capacity: 2048 }, connectedApps: 1 }),
        avatar: async () => new Response(Uint8Array.from([137, 80, 78, 71]), { headers: { 'Content-Type': 'image/png' } }),
    };
    const log = { refreshes: 0, revoked: 0, mail: [], exchanged: 0 };
    const tokens = () => ({ access_token: opaque(), refresh_token: opaque(), expires_in: 30 });
    const issuer = {
        async begin() {
            return { url: new URL('https://id.example.test/login'), transaction: { state: opaque(), verifier: opaque() } };
        },
        async complete(url, transaction) {
            assert.equal(url.searchParams.get('state'), transaction.state);
            assert.equal(url.searchParams.get('code'), 'sample');
            log.exchanged++;
            return { tokens: tokens(), identity: log.identity || identity };
        },
        async refresh() {
            if (log.refreshError) throw log.refreshError;
            log.refreshes++;
            return { ...tokens(), expires_in: 3600 };
        },
        async connectionStatus(access, subject) {
            assert.equal(subject, identity.sub);
            assert.ok(access);
            if (log.statusError) throw log.statusError;
            return log.status || 'active';
        },
        async revoke() { log.revoked++; },
    };
    const app = createApp({
        identity: { serviceRecords: async () => service.records, userClient: async () => client, oidc: async () => issuer },
        sendMail: async message => log.mail.push(message),
    });
    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port + '/api/';
    const call = async (path, body = {}, status = 200, headers = {}) => {
        const response = await fetch(base + path, { method: body === null ? 'GET' : 'POST',
            body: body === null ? undefined : JSON.stringify(body), redirect: 'manual',
            headers: { 'Content-Type': 'application/json', ...headers } });
        const text = await response.text();
        assert.equal(response.status, status, path + ' returned ' + response.status + ' ' + text.slice(0, 100));
        return { headers: response.headers, ...(text.startsWith('{') ? JSON.parse(text) : {}) };
    };
    const begin = async (headers = {}, migrate = false, returnUrl = undefined) => {
        const verifier = opaque();
        const { id } = await call('account/xcenter/start', { challenge: hash(verifier), migrate, returnUrl }, 200, headers);
        return { id, verifier };
    };
    return { service, client, call, log, begin };
}

test('Android returns to a fixed HTTPS App Link, never supplying a token in the URL', async t => {
    const { call, begin } = await start(t);
    const returnUrl = 'https://api.example.test/welcome/account/login';
    for (const invalid of [returnUrl + '?token=sample', 'schoolmanager://welcome/account/login', 'other://welcome/account/login', 'https://other.invalid']) {
        await call('account/xcenter/start', { challenge: hash(opaque()), returnUrl: invalid }, 400);
    }
    await call('account/xcenter/start', { challenge: hash(opaque()) }, 403, { 'X-School-Client': 'web' });
    const pickup = await begin({}, false, returnUrl);
    const probe = () => call('account/xcenter/pickup', { ...pickup, checkOnly: true });
    assert.equal((await probe()).ready, false);
    const callback = await call('account/callback?code=sample&state=' + pickup.id, null, 303);
    assert.equal(callback.headers.get('location'), returnUrl);
    assert.equal((await probe()).ready, true);
    const session = await call('account/xcenter/pickup', pickup);
    assert.ok(jwt.decode(session.token).xcenter);
    assert.equal(session.headers.has('set-cookie'), false);
});

test('browser callback is single-use, session rotation is serialized and sign-out revokes access', async t => {
    const { call, begin, log, service } = await start(t);
    const browser = { Origin: origin, 'X-School-Client': 'web' };
    const returnUrl = origin + '/welcome/account/login';
    const cancelled = await begin(browser, false, returnUrl);
    const cancel = await call('account/callback?error=access_denied&state=' + cancelled.id, null, 303);
    assert.equal(cancel.headers.get('location'), returnUrl);
    await call('account/xcenter/pickup', cancelled, 400, browser);

    const pickup = await begin(browser, false, returnUrl);
    await call('account/xcenter/pickup', pickup, 202, browser);
    const callback = 'account/callback?code=sample&state=' + pickup.id;
    const result = await call(callback, null, 303);
    assert.equal(result.headers.get('location'), returnUrl);
    await call(callback, null, 400);
    assert.equal(log.exchanged, 1);
    await call('account/xcenter/pickup', { ...pickup, verifier: opaque() }, 403, browser);
    const session = await call('account/xcenter/pickup', pickup, 200, browser);
    await call('account/xcenter/pickup', pickup, 409, browser);
    assert.match(session.token, /^web\.[0-9a-f]{64}$/);
    const cookie = session.headers.get('set-cookie');
    for (const setting of ['Secure', 'HttpOnly', 'SameSite=None', 'Expires=']) assert.ok(cookie.includes(setting));
    const headers = { ...browser, Cookie: cookie.split(';')[0], 'X-School-Session': session.token.slice(4) };
    await call('account/get', {}, 401, { ...browser, Cookie: headers.Cookie });
    const [info, avatar, friends] = await Promise.all(['profile', 'avatar', 'friends'].map(path =>
        call('account/xcenter/' + path, null, 200, headers)));
    assert.equal(log.refreshes, 1);
    assert.match(info.headers.get('set-cookie'), /HttpOnly/);
    assert.equal(info.headers.get('set-cookie').split(';')[0], headers.Cookie);
    assert.equal(info.profile.preferred_username, identity.preferred_username);
    assert.match(avatar.photo, /^data:image\/png;base64,/);
    assert.equal(friends.friends.length, 1);
    const summary = await call('account/overview', null, 200, headers);
    assert.equal(summary.data.storage.used, 120);
    const devices = await call('account/sessions', {}, 200, headers);
    assert.equal(devices.data.length, 1);
    assert.ok(devices.data[0].current);
    assert.ok(!JSON.stringify([...service.store]).includes('access_token'));
    await call('account/xcenter/logout', {}, 200, headers);
    assert.equal(log.revoked, 1);
    await call('account/get', {}, 401, headers);
});

test('email reauthorization pauses protected reads and can recover only for the original subject', async t => {
    const { call, begin, log, service, client } = await start(t);
    const pickup = await begin();
    const complete = async id => call('account/callback?code=sample&state=' + id, null);
    await complete(pickup.id);
    const session = await call('account/xcenter/pickup', pickup);
    const headers = { Authorization: 'Bearer ' + session.token };
    const status = async () => (await call('account/xcenter/connection', null, 200, headers)).status;
    const required = 'email_reauthorization_required';
    log.refreshError = { error_description: required };
    assert.equal(await status(), required);
    delete log.refreshError;
    assert.equal(await status(), 'active');

    const original = client.userInfo;
    client.userInfo = async () => { throw { status: 403, body: { error_description: required } }; };
    assert.equal((await call('account/xcenter/profile', null, 403, headers)).code, 'REAUTHORIZE');
    client.userInfo = original;
    log.statusError = new Error('Temporary service failure');
    await call('account/xcenter/connection', null, 503, headers);
    delete log.statusError;
    log.status = required;
    assert.equal(await status(), required);
    for (const [path, body] of [['account/get', {}], ['account/xcenter/avatar', null], ['account/overview', null]]) {
        assert.equal((await call(path, body, 403, headers)).code, 'REAUTHORIZE');
    }

    async function authorize(next, expected) {
        log.identity = next;
        const verifier = opaque();
        const { id } = await call('account/xcenter/start', { challenge: hash(verifier), reauthorize: true }, 200, headers);
        await complete(id);
        return call('account/xcenter/pickup', { id, verifier }, expected);
    }
    await authorize({ ...identity, sub: 'other' }, 403);
    assert.equal((await service.records.list('principals')).records.length, 1);
    const renewed = await authorize({ ...identity, email: 'new@example.test' }, 200);
    assert.equal(renewed.userid, session.userid);
    assert.notEqual(renewed.token, session.token);
    await call('account/get', {}, 401, headers);
    const next = { Authorization: 'Bearer ' + renewed.token };
    log.status = 'active';
    assert.equal((await call('account/xcenter/connection', null, 200, next)).status, 'active');
    log.status = required;
    await call('account/xcenter/logout', {}, 200, next);
    await call('account/get', {}, 401, next);
});

test('legacy OTP proves ownership, migrates once and keeps class, member and assignment IDs', async t => {
    const mongo = await MongoMemoryServer.create({ binary: { version: process.env.MONGOMS_VERSION || '8.2.1' } });
    t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
    await mongoose.connect(mongo.getUri(), { dbName: 'migration-test' });
    const { account, user, info, group, lesson } = await sourceRecords();
    const { call, begin, service, client, log } = await start(t);
    await assert.rejects(accountFor(service, client, identity), { status: 409 });
    const email = identity.email;
    await call('auth/send', { email });
    const code = log.mail[0].text.match(/\b\d{6}\b/)[0];
    assert.notEqual((await Verification.findOne({ email })).code, code);
    const legacy = await call('auth/verify', { email, code });
    await call('auth/verify', { email, code }, 400);
    const proof = { Authorization: 'Bearer ' + legacy.token };
    const pickup = await begin(proof, true);
    await call('account/callback?code=sample&state=' + pickup.id, null);
    const session = await call('account/xcenter/pickup', pickup);
    assert.equal(session.userid, account.userid);
    const headers = { Authorization: 'Bearer ' + session.token };
    const profile = (await call('account/get', {}, 200, headers)).data;
    assert.equal(profile._id, user.id);
    assert.equal(profile.userInfo._id, info.id);
    assert.equal(profile.userInfo.name, identity.given_name);
    assert.equal(profile.settings.theme, 'dark');
    assert.deepEqual(profile.classes, [group.id]);
    assert.equal((await call('classes/lessons/get', { lessonid: lesson.id }, 200, headers)).data.title, 'Geometry');
    await call('account/get', {}, 401, proof);
    await assert.rejects(accountFor(service, container(), { ...identity, sub: 'another' }, account.id), { status: 409 });
    await amend(client, 'preferences', 'settings', data => ({ ...data, theme: 'light' }));
    const retry = await accountFor(service, client, identity);
    assert.equal(retry.data.accountId, account.id);
    assert.equal((await get(client, 'preferences', 'settings')).data.theme, 'light');
    assert.equal((await UserData.findById(user.id)).settings.theme, 'dark');
    assert.equal((await get(service, 'legacy-owners', account.id)).data.principal, principalId(identity.sub));
    assert.ok(await Session.exists({ tokenId: jwt.decode(legacy.token).session_id }));
});
