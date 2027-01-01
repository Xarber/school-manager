const assert = require('node:assert/strict');
const test = require('node:test');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const { Types } = require('mongoose');
const { sourceRecords } = require('./testLegacy');
// The relying party is loaded when the router is created. Keep these
// choices in this isolated test process, separate from any local .env.
const origin = 'https://app.example.test';
Object.assign(process.env, {
    RP_ID: 'app.example.test', RP_ORIGINS: origin, APP_SCHEME: 'schoolmanager',
    PASSKEY_WEB_ORIGIN: origin, PASSKEY_API_ORIGIN: 'https://api.example.test',
});
const { createApp } = require('../index');
const { Passkey } = require('./models/Passkey');
const { UserInfo, UserData } = require('./models/User');
const { Account } = require('./models/Account');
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
const identity = { sub: 'synthetic', email: 'sample@example.test', email_verified: true,
    given_name: 'Sample', family_name: 'Student', preferred_username: 'learner' };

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
            return { tokens: { ...tokens(), scope: log.scope }, identity: log.identity || identity };
        },
        async refresh() {
            if (log.refreshError) throw log.refreshError;
            log.refreshes++;
            return { ...tokens(), expires_in: 3600, scope: log.refreshScope };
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
        identity: { serviceRecords: async () => service.records, serviceFiles: async () => service.files, userClient: async () => client, oidc: async () => issuer },
        sendMail: async message => log.mail.push(message),
    });
    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port + '/api/';
    const call = async (path, body = {}, status = 200, headers = {}) => {
        const form = body instanceof FormData;
        const response = await fetch(base + path, { method: body === null ? 'GET' : 'POST',
            body: body === null ? undefined : form ? body : JSON.stringify(body), redirect: 'manual',
            headers: form ? headers : { 'Content-Type': 'application/json', ...headers } });
        const text = await response.text();
        assert.equal(response.status, status, path + ' returned ' + response.status + ' ' + text.slice(0, 100));
        return { headers: response.headers, ...(text.startsWith('{') ? JSON.parse(text) : { text }) };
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
    // Exercise an explicitly approved administration app in this fixture
    // only. The School Manager registration requests no such permission.
    log.scope = 'openid profile account_overview';
    const browser = { Origin: origin, 'X-School-Client': 'web' };
    const returnUrl = origin + '/welcome/account/login';
    const cancelled = await begin(browser, false, returnUrl);
    const cancel = await call('account/callback?error=access_denied&state=' + cancelled.id, null, 303);
    assert.equal(cancel.headers.get('location'), returnUrl);
    assert.equal((await call('account/xcenter/pickup', cancelled, 400, browser)).code, 'CANCELLED');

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
    for (const setting of ['Secure', 'HttpOnly', 'SameSite=None', 'Partitioned', 'Expires=']) assert.ok(cookie.includes(setting));
    const headers = { ...browser, Cookie: cookie.split(';')[0], 'X-School-Session': session.token.slice(4) };
    await call('account/get', {}, 401, { ...browser, Cookie: headers.Cookie });
    const [info, avatar, friends] = await Promise.all(['profile', 'avatar', 'friends'].map(path =>
        call('account/xcenter/' + path, null, 200, headers)));
    assert.equal(log.refreshes, 1);
    assert.match(info.headers.get('set-cookie'), /Partitioned/);
    const old = '__Host-schoolmanager=old';
    for (const Cookie of [old + '; ' + headers.Cookie, headers.Cookie + '; ' + old]) {
        await call('account/get', {}, 200, { ...headers, Cookie });
        await call('account/get', {}, 401, { ...headers, Cookie, 'X-School-Session': '0'.repeat(64) });
    }
    assert.match(info.headers.get('set-cookie'), /HttpOnly/);
    assert.equal(info.headers.get('set-cookie').split(';')[0], headers.Cookie);
    assert.equal(info.profile.preferred_username, identity.preferred_username);
    assert.match(avatar.photo, /^data:image\/png;base64,/);
    assert.equal(friends.friends.length, 1);
    assert.equal((await call('account/xcenter/connection', null, 200, headers)).accountTotals, true);
    const summary = await call('account/overview', null, 200, headers);
    assert.equal(summary.data.storage.used, 120);
    const devices = await call('account/sessions', {}, 200, headers);
    assert.equal(devices.data.length, 1);
    assert.ok(devices.data[0].current);
    assert.ok(!JSON.stringify([...service.store]).includes('access_token'));
    const logout = await call('account/xcenter/logout', {}, 200, headers);
    const cleared = logout.headers.getSetCookie();
    assert.equal(cleared.length, 2);
    assert.ok(cleared.some(value => value.includes('Partitioned')));
    assert.ok(cleared.every(value => value.includes('Expires=Thu, 01 Jan 1970')));
    assert.equal(log.revoked, 1);
    await call('account/get', {}, 401, headers);
});

test('a failed browser return preserves neither the grant nor legacy proof and never reports cancellation', async t => {
    const { call, begin, log, service } = await start(t);
    const browser = { Origin: origin, 'X-School-Client': 'web' };
    const returnUrl = origin + '/welcome/account/login';
    const failures = t.mock.method(console, 'error', () => {});
    for (const [query, reason, code] of [
        ['error=server_error&error_description=private', 'provider', 'SIGNIN_FAILED'],
        ['code=sample&error=access_denied', 'provider', 'SIGNIN_FAILED'],
        ['code=sample', 'profile', 'PROFILE_REQUIRED'],
    ]) {
        log.identity = { ...identity, email_verified: false };
        const attempt = await begin(browser, false, returnUrl);
        const path = 'account/callback?' + query + '&state=' + attempt.id;
        const redirect = await call(path, null, 303);
        assert.equal(redirect.headers.get('location'), returnUrl);
        const entry = await service.records.get('login-transactions', attempt.id);
        assert.deepEqual(Object.keys(entry.data).sort(), ['challenge', 'expiresAt', 'failure', 'status']);
        assert.equal(entry.data.status, 'failed');
        assert.equal(entry.data.failure, reason);
        await call('account/xcenter/pickup', { ...attempt, verifier: opaque() }, 403, browser);
        const result = await call('account/xcenter/pickup', attempt, 400, browser);
        assert.equal(result.code, code);
        assert.equal(result.headers.has('set-cookie'), false);
        assert.ok(!result.token);
        await call(path, null, 400);
    }
    assert.equal(log.exchanged, 1);
    assert.deepEqual(failures.mock.calls.map(row => row.arguments[1]), ['provider', 'provider', 'profile']);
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
    client.userInfo = async () => { throw Object.assign(new Error('Consent required'), { status: 403, body: { error_description: required } }); };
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
    const { account, user, info, group, lesson } = await sourceRecords(t, identity.email);
    await UserData.updateOne({ _id: user.id }, { $set: { 'settings.language': 'it' } });
    const { call, begin, service, client, log } = await start(t);
    await assert.rejects(accountFor(service, client, identity), { status: 409 });
    const email = identity.email;
    const speakeasy = require('speakeasy');
    const seed = speakeasy.generateSecret({ length: 24 }).base32;
    await Account.updateOne({ _id: account.id }, { $set: { 'otpbackup.base32': seed } });
    const passcode = speakeasy.totp({ secret: seed, encoding: 'base32' });
    const restored = await call('auth/verify', { email, code: passcode });
    await call('auth/verify', { email, code: passcode }, 400);
    await call('account/xcenter/start', { challenge: hash(opaque()), migrate: true }, 403,
        { Authorization: 'Bearer ' + restored.token });

    await call('auth/send', { email });
    const code = log.mail[0].text.match(/\b\d{6}\b/)[0];
    assert.notEqual((await Verification.findOne({ email })).code, code);
    const legacy = await call('auth/verify', { email, code });
    await call('auth/verify', { email, code }, 400);
    const proof = { Authorization: 'Bearer ' + legacy.token };
    const roster = (await call('classes/get', { classid: group.id }, 200, proof)).data;
    assert.equal(roster.students[0]._id, info.id);
    assert.equal(roster.students[0].name, 'Previous');
    assert.equal(roster.students[0].email, undefined);
    const member = (await call('users/get', { classid: group.id, userid: info.id }, 200, proof)).data;
    assert.deepEqual(Object.keys(member).sort(), ['_id', 'name', 'role', 'surname']);
    await call('classes/get', { classid: 'not-an-object-id' }, 400, proof);
    await call('classes/get', { classid: [group.id] }, 400, proof);
    const fault = t.mock.method(Class, 'findOne', () => {
        throw Object.assign(new Error('Source unavailable'), { detail: 'private-value' });
    });
    const failure = await call('classes/get', { classid: group.id }, 500, proof);
    fault.mock.restore();
    assert.equal(failure.dbError, undefined);
    assert.doesNotMatch(JSON.stringify(failure), /Source unavailable|private-value|example\.test/);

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
    assert.equal(profile.settings.language, 'it');
    assert.deepEqual(profile.classes, [group.id]);
    assert.equal((await call('classes/lessons/get', { lessonid: lesson.id }, 200, headers)).data.title, 'Geometry');
    await call('account/get', {}, 401, proof);
    await assert.rejects(accountFor(service, container(), { ...identity, sub: 'another' }, account.id), { status: 409 });
    await amend(client, 'preferences', 'settings', data => ({ ...data, theme: 'light' }));
    const retry = await accountFor(service, client, identity);
    assert.equal(retry.data.accountId, account.id);
    assert.equal((await get(client, 'preferences', 'settings')).data.language, 'it');
    assert.equal((await get(client, 'preferences', 'settings')).data.theme, 'light');
    assert.equal((await UserData.findById(user.id)).settings.theme, 'dark');
    assert.equal((await get(service, 'legacy-owners', account.id)).data.principal, principalId(identity.sub));
    assert.ok(await Session.exists({ tokenId: jwt.decode(legacy.token).session_id }));
});

test('interrupted imports keep IDs, avoid unintended staff grants and publish complete classes on retry', async t => {
    const { Grade } = require('./models/Grade');
    const { Invitation } = require('./models/Invitation');
    const { ScheduledLesson } = require('./models/Scheduled');
    const { Material } = require('./models/Material');
    const { account, info, group, lesson, subject } = await sourceRecords(t, identity.email);
    const { service, client } = await start(t);
    const dates = { addedAt: new Date().toISOString(), editedAt: Date.now() };
    await UserInfo.updateOne({ _id: info.id }, { role: 'teacher' });
    const staff = await UserInfo.create({ ...dates, name: 'Another', surname: 'Teacher',
        email: 'other@example.test', userid: 'teacher', role: 'teacher' });
    const schedule = await ScheduledLesson.create({ ...dates, dates: [{
        ...dates, day: new Date('2027-01-08T09:00:00Z'), students: [info.id], availability: 2,
    }] });
    await Lesson.updateOne({ _id: lesson.id }, { teacher: staff.id, isExam: true, scheduled: true, schedule: schedule.id });
    await Class.updateOne({ _id: group.id }, { teachers: [staff.id] });
    const material = await Material.create({ ...dates, title: 'Assignment', type: 'link',
        url: 'https://example.test/reading', description: 'Read this before class.' });
    await Subject.updateOne({ _id: subject.id }, { material: [material.id], teacher: [staff.id] });
    const grade = await Grade.create({ ...dates, class: group.id, subject: subject.id, user: info.id, grade: 9, title: 'Geometry' });
    const invite = await Invitation.create({ targetid: group.id, author: staff.id, for: 'class', joinAs: 'student',
        code: 'FFFF-ABCD-EF01-2345', used: 2, maxUsage: 5 });

    const original = service.records.put;
    service.records.put = async (bucket, ...args) => {
        if (bucket === 'classes') throw new Error('test interruption');
        return original(bucket, ...args);
    };
    await assert.rejects(accountFor(service, client, identity, account.id), /test interruption/);
    const { inventory } = require('../scripts/legacyInventory');
    const partial = await inventory(service);
    assert.equal(partial.accounts.interrupted, 1);
    assert.equal(partial.groups.pending, 1);
    assert.equal(partial.needsReview, true);
    const principal = principalId(identity.sub);
    const pending = await get(service, 'principals', principal);
    assert.equal(pending.data.ready, false);
    assert.equal(pending.data.role, 'student');
    await assert.rejects(get(service, 'classes', group.id), { status: 404 });
    await assert.rejects(accountFor(service, container(), { ...identity, sub: 'second' }, account.id), { status: 409 });
    assert.equal((await service.records.list('principals')).records.length, 1);
    service.records.put = original;
    await amend(client, 'preferences', 'settings', data => ({ ...data, theme: 'light' }));
    const done = await accountFor(service, client, identity);
    assert.equal(done.data.accountId, account.id);
    assert.equal(done.data.ready, true);
    assert.deepEqual((await get(service, 'classes', group.id)).data.teachers, [staff.id]);
    assert.deepEqual((await get(service, 'schedules', lesson.id)).data.dates[0].students, [info.id]);
    assert.equal((await get(service, 'grades-' + group.id, grade.id)).data.maximum, 10);
    const { libraryMaterial } = require('./materialLinks');
    const req = { provider: { service }, user: { userinfo_id: info.id }, body: { classid: group.id } };
    const index = await get(service, 'resources-' + group.id, material.id);
    assert.deepEqual(index.data, { type: 'link', material: true });
    const reading = await libraryMaterial(req, index.id);
    assert.equal(reading.url, material.url);
    assert.equal(reading.subjectid, subject.id);
    assert.equal((await get(service, 'invitations', invite.code)).data.used, 2);
    assert.deepEqual((await get(client, 'account', 'personal')).data.classes, [group.id]);
    assert.equal((await get(client, 'preferences', 'settings')).data.theme, 'light');
    assert.equal((await UserInfo.findById(info.id)).role, 'teacher');
    assert.equal((await get(service, 'lessons', lesson.id)).revision, 1);
    const report = await inventory(service);
    assert.equal(report.needsReview, false);
    assert.equal(report.accounts.complete, 1);
    assert.equal(report.groups.complete, 1);
    assert.equal(report.counts.Grade, 1);
    assert.doesNotMatch(JSON.stringify(report), /example\.test|Teacher|Geometry|legacy-id/);
});

test('legacy passkeys require a recent proof for management and bind browser handoff to one app', async t => {
    const { account } = await sourceRecords(t, identity.email);
    const { call, log } = await start(t);
    const browser = { Origin: origin };
    assert.equal((await call('passkeys/get', {}, 200, browser)).data.available, true);
    assert.equal((await call('passkeys/get')).data.available, true);
    const callbackUrl = 'schoolmanager://passkeys/login';
    const startLogin = { action: 'login', codeChallenge: opaque(), callbackUrl };
    for (const suffix of ['?from=elsewhere', '#extra', '/']) {
        await call('passkeys/exchange/start', { ...startLogin, callbackUrl: callbackUrl + suffix }, 400);
    }
    const registration = { ...startLogin, action: 'add', callbackUrl: 'schoolmanager://passkeys/add' };
    await call('passkeys/exchange/start', registration, 401);
    const { browserUrl } = await call('passkeys/exchange/start', startLogin);
    const page = new URL(browserUrl);
    assert.equal(page.origin, origin);
    assert.equal(page.pathname, '/passkeys/login');
    assert.equal(page.search, '');
    const fragment = new URLSearchParams(page.hash.slice(1));
    assert.equal(fragment.get('exchangeApi'), 'https://api.example.test');
    const options = { mode: 'options', exchangeCode: fragment.get('exchangeCode') };
    await call('passkeys/update', options, 403);
    const reply = await call('passkeys/update', options, 200, browser);
    assert.equal(reply.data.rpId, 'app.example.test');
    assert.equal(reply.data.userVerification, 'required');
    await call('passkeys/update', options, 400, browser);

    const email = identity.email;
    await call('auth/send', { email });
    const code = log.mail[0].text.match(/\b\d{6}\b/)[0];
    const verified = await call('auth/verify', { email, code });
    const headers = { Authorization: 'Bearer ' + verified.token, Origin: origin };
    await call('passkeys/exchange/start', registration, 200, headers);
    const add = await call('passkeys/add', { mode: 'options' }, 200, headers);
    assert.equal(add.data.authenticatorSelection.userVerification, 'required');
    for (const path of ['passkeys/add', 'passkeys/update']) {
        await call(path, { mode: 'verify', challengeId: [], credential: {} }, 400, headers);
    }

    // Only the normal WebAuthn browser tests enroll actual virtual credentials.
    // These stand-ins let the API check the owner and expiry independently.
    const addFixture = (id, name) => Passkey.create({
        account_id: id, credentialId: opaque(), publicKey: randomBytes(32), webauthnUserId: id,
        name, deviceType: 'singleDevice', backedUp: false, aaguid: 'sample',
    });
    const own = await addFixture(account.id, 'Device');
    const other = await addFixture(new Types.ObjectId().toHexString(), 'Other');
    const keys = await call('passkeys/get', {}, 200, headers);
    assert.equal(keys.canManage, true);
    assert.deepEqual(keys.data.map(key => key.name), ['Device']);
    assert.equal(keys.data[0].publicKey, undefined);
    const changes = { passkeyId: own.id, name: ' Travel key ' };
    for (const path of ['passkeys/rename', 'passkeys/delete']) {
        await call(path, changes, 401);
        await call(path, { ...changes, passkeyId: 7 }, 400, headers);
        await call(path, { ...changes, passkeyId: other.id }, 404, headers);
    }
    await call('passkeys/rename', { ...changes, name: '   ' }, 400, headers);
    assert.equal((await call('passkeys/rename', changes, 200, headers)).name, 'Travel key');
    const spare = await addFixture(account.id, 'Unused');
    await call('passkeys/delete', { passkeyId: spare.id }, 200, headers);
    assert.equal(await Passkey.findById(spare.id), null);

    await Session.updateMany({ account_id: account.id }, { $set: { legacyProofAt: new Date(0) } });
    assert.equal((await call('passkeys/get', {}, 200, headers)).canManage, false);
    await call('passkeys/exchange/start', registration, 403, headers);
    await call('passkeys/add', { mode: 'options' }, 403, headers);
    await call('passkeys/delete', changes, 403, headers);
    await call('passkeys/rename', changes, 403, headers);
    assert.equal((await Passkey.findById(own.id)).name, 'Travel key');
});

test('parallel rollout preserves old edits and rejects a shared or changed class before taking ownership', async t => {
    process.env.LEGACY_ROLLOUT = 'parallel';
    t.after(() => { delete process.env.LEGACY_ROLLOUT; });
    const { account, info, group } = await sourceRecords(t, identity.email);
    const { call, begin, service, log } = await start(t);
    const email = identity.email;
    await call('auth/send', { email });
    const code = log.mail[0].text.match(/\b\d{6}\b/)[0];
    const login = await call('auth/verify', { email, code });
    const proof = { Authorization: 'Bearer ' + login.token };
    const update = { settings: { theme: 'light' } };
    await call('account/update', update, 200, proof);
    await call('auth/me/update', { name: 'Updated', surname: 'Name' }, 200, proof);
    assert.equal((await UserInfo.findById(info.id)).name, 'Updated');

    const pickup = await begin(proof, true);
    await call('account/callback?code=sample&state=' + pickup.id, null);
    const classmate = new Types.ObjectId();
    await Class.updateOne({ _id: group.id }, { $push: { students: classmate } });
    const changed = await call('account/xcenter/pickup', pickup, 409);
    assert.equal(changed.code, 'LEGACY_SHARED');
    const before = await call('account/xcenter/start', { challenge: hash(opaque()), migrate: true }, 409, proof);
    assert.equal(before.code, 'LEGACY_SHARED');
    await assert.rejects(get(service, 'legacy-owners', account.id), { status: 404 });
    await assert.rejects(get(service, 'principals', principalId(identity.sub)), { status: 404 });
    await call('account/update', update, 200, proof);

    await Class.updateOne({ _id: group.id }, { $pull: { students: classmate } });
    const { Invitation } = require('./models/Invitation');
    const invite = await Invitation.create({
        for: 'class', joinAs: 'student', code: 'SAMPLE-INVITE', targetid: group.id, author: info.id,
    });
    await call('account/xcenter/start', { challenge: hash(opaque()), migrate: true }, 409, proof);
    await invite.deleteOne();

    const next = await begin(proof, true);
    await call('account/callback?code=sample&state=' + next.id, null);
    const linked = await call('account/xcenter/pickup', next);
    const migrated = await call('account/get', {}, 200, { Authorization: 'Bearer ' + linked.token });
    assert.equal(migrated.data.settings.theme, 'light');
    assert.ok(migrated.data.classes.includes(group.id));
    await call('account/update', update, 401, proof);
    assert.ok(await Account.exists({ _id: account.id }));
});

test('ongoing legacy edits, concurrent handoffs and a class join cannot cross a transfer', async () => {
    const { reserve } = require('./legacyRollout');
    const service = container();
    const [first, second] = await Promise.all(['write', 'write'].map(kind => reserve(service, 'one', kind)));
    await assert.rejects(reserve(service, 'one', 'transfer'), { code: 'LEGACY_BUSY' });
    await first();
    await assert.rejects(reserve(service, 'one', 'transfer'), { code: 'LEGACY_BUSY' });
    await second();
    const joining = await reserve(service, 'two', 'join');
    await assert.rejects(reserve(service, 'one', 'transfer'), { code: 'LEGACY_BUSY' });
    await joining();
    const finish = await reserve(service, 'one', 'transfer');
    for (const kind of ['join', 'write', 'transfer']) {
        await assert.rejects(reserve(service, 'one', kind), { code: 'LEGACY_BUSY' });
    }
    const other = await reserve(service, 'two', 'write');
    await finish();
    await other();
    await reserve(service, 'one', 'write', 100);
    const retry = await reserve(service, 'one', 'transfer', 100 + 16 * 60_000);
    await retry();
    assert.deepEqual((await get(service, 'legacy-activity', 'requests')).data.active, []);
});

test('only the linked subject resumes an interrupted transfer after the previous lease expires', async t => {
    const { reserve } = require('./legacyRollout');
    const { group, account, lesson } = await sourceRecords(t, identity.email);
    const { service, call, log, begin } = await start(t);
    process.env.LEGACY_ROLLOUT = 'parallel';
    process.env.LEGACY_SHARED_CLASSES = 'bridge';
    t.after(() => {
        delete process.env.LEGACY_ROLLOUT;
        delete process.env.LEGACY_SHARED_CLASSES;
    });

    await call('auth/send', { email: identity.email });
    const code = log.mail[0].text.match(/\b\d{6}\b/)[0];
    const proof = await call('auth/verify', { email: identity.email, code });
    const original = await begin({ Authorization: 'Bearer ' + proof.token }, true);
    const complete = async (challenge, expected) => {
        await call('account/callback?code=sample&state=' + challenge.id, null);
        return call('account/xcenter/pickup', challenge, expected);
    };
    const put = service.records.put;
    let interrupted = false;
    const fault = t.mock.method(service.records, 'put', async (collection, ...args) => {
        if (collection === 'classes' || (interrupted && collection === 'legacy-activity')) {
            interrupted = true;
            throw Object.assign(new Error('Throttled'), { name: 'XCenterError', status: 429 });
        }
        return put(collection, ...args);
    });
    assert.equal((await complete(original, 503)).code, 'STORAGE_BUSY');
    fault.mock.restore();
    const owner = principalId(identity.sub);
    assert.equal((await get(service, 'principals', owner)).data.ready, false);
    assert.equal((await get(service, 'legacy-owners', account.id)).data.principal, owner);
    const staged = await get(service, 'lessons', lesson.id);
    assert.equal((await complete(await begin(), 409)).code, 'MIGRATION_PENDING');
    assert.equal((await service.records.list('sessions-' + owner)).records.length, 0);

    // Let only the fixture's dead process expire. A second subject with
    // identical profile details must still present separate legacy proof.
    await amend(service, 'legacy-activity', 'requests', row => ({
        active: row.active.map(lock => ({ ...lock, until: Date.now() - 1 })),
    }));
    log.identity = { ...identity, sub: 'different' };
    assert.equal((await complete(await begin(), 409)).code, 'LEGACY_REQUIRED');
    delete log.identity;
    const restored = await complete(await begin(), 200);
    const headers = { Authorization: 'Bearer ' + restored.token };
    assert.deepEqual((await call('account/get', {}, 200, headers)).data.classes, [group.id]);
    assert.deepEqual(await get(service, 'lessons', lesson.id), staged);
    assert.equal((await get(service, 'principals', owner)).data.ready, true);
    assert.equal((await service.records.list('principals')).records.length, 1);
    assert.equal(log.mail.length, 1);
    const release = await reserve(service, account.id, 'bridge');
    await release();
});

test('a lost release receipt never clears another writer or leaves a transfer blocked', async t => {
    const { reserve } = require('./legacyRollout');
    const service = container();
    const finish = await reserve(service, 'one', 'write');
    const other = await reserve(service, 'two', 'write');
    const put = service.records.put;
    let writes = 0;
    const fault = t.mock.method(service.records, 'put', async (...args) => {
        await put(...args);
        writes++;
        throw new TypeError('Lost receipt');
    });
    await finish();
    fault.mock.restore();
    assert.equal(writes, 1);
    const remaining = (await get(service, 'legacy-activity', 'requests')).data.active;
    assert.deepEqual(remaining.map(lock => lock.account), ['two']);
    await other();
});

test('a paired web preview can return to its own port without authorizing other local origins or sharing a session', async t => {
    const { previewAccess, origin: loopback } = require('./previewAccess');
    const { call, service, begin } = await start(t);
    const access = previewAccess(service.records);
    const [proof, second] = await Promise.all([access.proof(), access.proof()]);
    assert.equal(proof, second);
    assert.ok(!JSON.stringify([...service.store]).includes(proof));
    const local = { Origin: loopback, 'X-School-Client': 'web', 'X-School-Preview': proof };
    const returnUrl = loopback + '/welcome/account/login';
    const body = { returnUrl, challenge: hash(opaque()) };
    const action = 'account/xcenter/start';
    await call(action, body, 403, local);
    process.env.SCHOOL_PAIRED_PREVIEW = 'true';
    t.after(() => { delete process.env.SCHOOL_PAIRED_PREVIEW; });
    await call(action, body, 403, { ...local, 'X-School-Preview': opaque() });
    await call(action, body, 403, { ...local, Origin: 'http://localhost:4173' });
    await call(action, body, 403, { Origin: loopback, 'X-School-Preview': proof });
    await call(action, body, 400, { Origin: origin, 'X-School-Client': 'web' });
    await call(action, { ...body, returnUrl: returnUrl.replace('4173', '4174') }, 400, local);
    const pickup = await begin(local, false, returnUrl);
    const done = await call('account/callback?state=' + pickup.id + '&code=sample', null, 303);
    assert.equal(done.headers.get('location'), returnUrl);
    const result = await call('account/xcenter/pickup', pickup, 200, local);
    assert.match(result.token, /^web\.[a-f0-9]{64}$/);
    const cookie = result.headers.get('set-cookie').split(';')[0];
    const signed = { ...local, Cookie: cookie, 'X-School-Session': result.token.slice(4) };
    await call('account/xcenter/profile', null, 401, local);
    await call('account/xcenter/profile', null, 200, signed);

    await access.close();
    await call('account/xcenter/profile', null, 403, signed);
    let time = Date.now() - 700_000;
    const past = previewAccess(service.records, () => time);
    const old = await past.proof();
    await call(action, body, 403, { ...local, 'X-School-Preview': old });
    time = Date.now();
    const next = await past.proof();
    assert.notEqual(next, old);
    await call(action, body, 200, { ...local, 'X-School-Preview': next });
    await past.close();
});

test('parallel rollout refuses a missing or disk-only legacy file and serves new uploads from X-Center ID', async t => {
    const { File } = require('./models/File');
    const { checkSourceFiles } = require('./legacyFiles');
    const { importFile } = require('./importClasses');
    const { createHash } = require('node:crypto');
    const { existsSync } = require('node:fs');
    const path = require('node:path');
    process.env.LEGACY_ROLLOUT = 'parallel';
    process.env.ALLOW_UPLOADS = 'true';
    t.after(() => {
        delete process.env.LEGACY_ROLLOUT;
        delete process.env.ALLOW_UPLOADS;
    });

    const email = 'attachments@example.test';
    const { info, group } = await sourceRecords(t, email);
    const { call, service, log } = await start(t);
    await checkSourceFiles();
    const previous = await File.create({
        name: 'Geometry.pdf', mimetype: 'application/pdf', size: 12, author: info._id,
        addedAt: new Date().toISOString(), editedAt: Date.now(),
    });
    await assert.rejects(checkSourceFiles(), /upload/);
    await previous.deleteOne();
    await Class.updateOne({ _id: group.id }, { $push: { files: previous.id } });
    await assert.rejects(checkSourceFiles(), /reference/);
    await Class.updateOne({ _id: group.id }, { $set: { files: [] } });
    await checkSourceFiles();

    await call('auth/send', { email });
    const code = log.mail[0].text.match(/\b\d{6}\b/)[0];
    const login = await call('auth/verify', { email, code });
    const proof = { Authorization: 'Bearer ' + login.token };
    const contents = '%PDF-1.7 practice';
    const upload = (bytes, status) => {
        const form = new FormData();
        form.set('classid', group.id);
        form.set('file', new Blob([bytes], { type: 'application/pdf' }), 'practice.pdf');
        return call('upload/add', form, status, proof);
    };
    let stored;
    service.files = {
        transfers: { start: async () => ({ id: 'temporary' }) },
        async uploadChunks({ size }, read) {
            stored = Buffer.from(read(0, size), 'base64');
            return { id: 'resource' };
        },
        async get(id) {
            return { id, size: stored.length, sha256: createHash('sha256').update(stored).digest('hex') };
        },
        async download(id) {
            assert.equal(id, 'resource');
            return new Response(stored);
        },
        async delete(id) {
            assert.equal(id, 'resource');
            stored = null;
        },
    };
    await upload(contents, 403);
    await Class.updateOne({ _id: group.id }, { $set: { teachers: [info.id], students: [] } });
    await upload('plain text', 400);
    assert.equal(stored, undefined);
    const { data: fileid } = await upload(contents, 200);
    const reference = { classid: group.id, fileid };
    const source = JSON.parse(JSON.stringify(await File.findById(fileid)));
    assert.equal(source.xcenter, true);
    assert.equal(existsSync(path.join(__dirname, 'files', fileid)), false);
    await checkSourceFiles();
    const file = await call('upload/get', reference, 200, proof);
    assert.equal(file.text, contents);
    assert.equal(file.headers.get('cache-control'), 'private, no-store');
    assert.match(file.headers.get('content-disposition'), /attachment/);
    const destination = { _id: group.id };
    await importFile(service, destination, source, null);
    await assert.rejects(importFile(service, destination, { ...source, sha256: 'changed' }, null), { status: 409 });
    await assert.rejects(importFile(service, destination, { ...source, size: 1 }, null), { status: 409 });
    await Class.updateOne({ _id: group.id }, { $set: { teachers: [] } });
    await call('upload/get', reference, 403, proof);
    await call('upload/delete', reference, 403, proof);
    await Class.updateOne({ _id: group.id }, { $set: { teachers: [info.id] } });
    await call('upload/delete', reference, 200, proof);
    assert.equal(stored, null);
    assert.equal(await File.findById(fileid), null);
    assert.deepEqual((await Class.findById(group.id)).files, []);
    await assert.rejects(importFile(service, destination, source, null), { status: 409 });

    // A migrated class must check the new roster, even while using the
    // old file routes. Keep all new metadata in X-Center after the switch.
    const { importClass } = require('./importClasses');
    const original = JSON.parse(JSON.stringify(await Class.findById(group.id)));
    await importClass(service, original);
    const after = await upload(contents, 200);
    const migrated = { classid: group.id, fileid: after.data };
    assert.equal(await File.findById(after.data), null);
    assert.deepEqual((await Class.findById(group.id)).files, []);
    assert.deepEqual((await get(service, 'classes', group.id)).data.files, [after.data]);
    assert.equal((await call('upload/get', migrated, 200, proof)).text, contents);
    await amend(service, 'classes', group.id, cls => ({ ...cls, teachers: [] }));
    await call('upload/get', migrated, 403, proof);
    await call('upload/delete', migrated, 403, proof);
    await upload(contents, 403);
    await amend(service, 'classes', group.id, cls => ({ ...cls, teachers: [info.id] }));
    await call('upload/delete', migrated, 200, proof);
    assert.equal(stored, null);
    assert.deepEqual((await get(service, 'classes', group.id)).data.files, []);
});

test('a linked student and a legacy teacher keep one live class without sharing private account access', async t => {
    const { Debug } = require('./models/Debug');
    const { reserve } = require('./legacyRollout');
    process.env.LEGACY_ROLLOUT = 'parallel';
    process.env.LEGACY_SHARED_CLASSES = 'bridge';
    t.after(() => {
        delete process.env.LEGACY_ROLLOUT;
        delete process.env.LEGACY_SHARED_CLASSES;
    });
    const email = 'pupil@example.test';
    const { info, group, subject, lesson } = await sourceRecords(t, email);
    const { service, call, log, begin } = await start(t);
    const dates = { addedAt: new Date().toISOString(), editedAt: Date.now() };
    async function teammate(userid, role) {
        const common = { userid, ...dates };
        const teacher = role === 'teacher';
        await Account.create(common);
        const person = await UserInfo.create({
            ...common, name: 'Sample', surname: role, email: userid + '@example.test', role,
        });
        await UserData.create({ ...common, userInfo: person.id, settings: {}, classes: teacher ? [group.id] : [] });
        await Debug.create(common);
        return person;
    }
    const instructor = await teammate('colleague', 'teacher');
    const other = await teammate('newcomer', 'student');
    await Class.updateOne({ _id: group.id }, { $push: { teachers: instructor.id } });
    await Subject.updateOne({ _id: subject.id }, { $push: { teacher: instructor.id } });
    async function signIn(email) {
        await call('auth/send', { email });
        const code = log.mail.at(-1).text.match(/\b\d{6}\b/)[0];
        const login = await call('auth/verify', { email, code });
        return { Authorization: 'Bearer ' + login.token };
    }
    const old = await signIn(email);
    const teacher = await signIn(instructor.email);
    const outsider = await signIn(other.email);
    const body = { classid: group.id };
    const learn = { lessonid: lesson.id };
    const blocked = await reserve(service, 'another', 'write');
    const pending = await begin(old, true);
    await call('account/callback?code=sample&state=' + pending.id, null);
    assert.equal((await call('account/xcenter/pickup', pending, 409)).code, 'LEGACY_BUSY');
    await blocked();
    const changed = await begin(old, true);
    await Class.updateOne({ _id: group.id }, { $push: { students: other.id } });
    await call('account/callback?code=sample&state=' + changed.id, null);
    assert.equal((await call('account/xcenter/pickup', changed, 409)).code, 'LEGACY_SHARED');
    await Class.updateOne({ _id: group.id }, { $pull: { students: other.id } });
    const pickup = await begin(old, true);
    await call('account/callback?code=sample&state=' + pickup.id, null);
    const linked = await call('account/xcenter/pickup', pickup);
    const student = { Authorization: 'Bearer ' + linked.token };
    await call('classes/get', body, 401, old);
    assert.equal((await call('classes/get', body, 200, student)).data.students[0]._id, info.id);
    await call('classes/get', body, 403, outsider);
    await call('classes/lessons/get', learn, 403, outsider);
    await call('classes/lessons/update', { ...learn, title: 'Denied' }, 403, outsider);
    await call('classes/lessons/update', { ...learn, title: 'Reload first' }, 409, teacher);
    const first = (await call('classes/lessons/get', learn, 200, teacher)).data;
    assert.equal(first.title, 'Geometry');
    await call('classes/lessons/update', { ...learn, title: 'Geometry and proofs' }, 200, teacher);
    const updated = (await call('classes/lessons/get', learn, 200, student)).data;
    assert.equal(updated.title, 'Geometry and proofs');
    assert.equal((await Lesson.findById(lesson.id)).title, 'Geometry');
    await call('classes/lessons/update', { ...learn, title: 'Old draft', _revision: first._revision }, 409, teacher);
    await call('classes/lessons/update', { ...learn, classid: other.id, title: 'Wrong class' }, 403, teacher);
    const added = await call('classes/homework/add', {
        ...body, subjectid: subject.id, title: 'Read page three', dueDate: '2027-01-03T10:00:00Z',
    }, 200, teacher);
    const homework = { homeworkid: added.data };
    await call('classes/homework/get', homework, 200, student);
    await call('classes/homework/get', homework, 200, teacher);
    await call('classes/homework/delete', homework, 200, teacher);
    await call('classes/homework/get', homework, 404, student);
    const invitation = await call('invitation/add', {
        targetid: group.id, for: 'class', joinAs: 'student', maxUsage: 1,
    }, 200, teacher);
    const invite = { code: invitation.data };
    await call('invitation/get', invite, 200, outsider);
    await call('invitation/update', invite, 200, outsider);
    const roster = (await call('classes/get', body, 200, student)).data;
    assert.equal(roster.students.length, 2);
    assert.ok(roster.students.some(member => member._id === other.id && !member.email));
    assert.deepEqual((await call('account/get', {}, 200, outsider)).data.classes, [group.id]);
    assert.equal((await Class.findById(group.id)).students.length, 1);
    await call('classes/lessons/get', learn, 200, outsider);
    await call('classes/lessons/update', { ...learn, title: 'Student edit' }, 403, outsider);
    const issued = await call('classes/grades/add', {
        ...body, subjectid: subject.id, userid: other.id, title: 'Maths', grade: 9,
    }, 200, teacher);
    const marks = (await call('classes/grades/get', { userid: other.id }, 200, outsider)).data;
    assert.equal(marks[0]._id, issued.data);
    await call('classes/grades/get', { ...body, userid: info.id }, 403, outsider);
    await call('classes/grades/get', { subjectid: subject.id, userid: other.id }, 200, teacher);
    await call('classes/grades/update', { gradeid: issued.data, grade: 8 }, 200, teacher);
    assert.equal((await call('classes/grades/get', { userid: other.id }, 200, outsider)).data[0].grade, 8);
    await call('classes/grades/delete', { gradeid: issued.data }, 200, teacher);
    assert.deepEqual((await call('classes/grades/get', { userid: other.id }, 200, outsider)).data, []);
    await call('invitation/delete', invite, 200, teacher);
    await call('invitation/get', invite, 404, outsider);
    await call('classes/priority/get', body, 404, teacher);
    await call('schools/list', {}, 404, teacher);
    const oldAccount = await call('account/get', {}, 200, teacher);
    assert.equal(oldAccount.data.userInfo.email, instructor.email);
    await amend(service, 'classes', group.id, cls => ({ ...cls, teachers: [] }));
    await call('classes/get', body, 403, teacher);
    await call('classes/lessons/get', learn, 403, teacher);
    await call('classes/lessons/update', { ...learn, title: 'No access' }, 403, teacher);

    // Both apps keep their bookmarks. Removed members and archived
    // classrooms must disappear from the account response on either app.
    const account = async headers => (await call('account/get', {}, 200, headers)).data;
    assert.deepEqual((await account(teacher)).classes, []);
    assert.deepEqual((await account(outsider)).classes, [group.id]);
    await amend(service, 'classes', group.id, cls => ({ ...cls, archived: true }));
    for (const session of [student, outsider]) {
        const hidden = await account(session);
        assert.deepEqual(hidden.classes, []);
        assert.equal(hidden.settings.activeClassId, '');
    }
    await amend(service, 'classes', group.id, cls => ({ ...cls, archived: false }));
    assert.deepEqual((await account(outsider)).classes, [group.id]);
    await amend(service, 'classes', group.id, () => ({ archived: true, erased: true, teachers: [], students: [] }));
    await call('classes/lessons/get', learn, 403, outsider);
    await require('./importClasses').importClass(service, { _id: group.id });
    assert.equal((await get(service, 'classes', group.id)).data.erased, true);
    assert.deepEqual((await account(outsider)).classes, []);
    assert.deepEqual((await UserData.findOne({ userInfo: other.id })).classes.map(String), [group.id]);
});

test('a stopped class import resumes once and a lost live class never reverts to the stale source', async t => {
    const { movedClass } = require('./legacyClassroom');
    const { importClass } = require('./importClasses');
    const { info, group, lesson } = await sourceRecords(t, 'resume@example.test');
    const { service } = await start(t);
    process.env.LEGACY_ROLLOUT = 'parallel';
    t.after(() => { delete process.env.LEGACY_ROLLOUT; });
    const data = JSON.parse(JSON.stringify(group));
    const put = service.records.put;
    service.records.put = async (collection, ...args) => {
        if (collection === 'classes') throw new Error('test interruption');
        return put(collection, ...args);
    };
    await assert.rejects(importClass(service, data), /test interruption/);
    service.records.put = put;
    const before = await get(service, 'lessons', lesson.id);
    await assert.rejects(movedClass(service, group.id, new Types.ObjectId().toString()), { status: 403 });
    assert.equal((await movedClass(service, group.id, info.id)).id, group.id);
    assert.deepEqual(await get(service, 'lessons', lesson.id), before);
    const root = await get(service, 'classes', group.id);
    await service.records.delete('classes', group.id, { revision: root.revision });
    await assert.rejects(movedClass(service, group.id, info.id), { status: 503 });
    await assert.rejects(importClass(service, data), { status: 503 });
});

test('a reduced grant disables administrative totals on refresh and after restoring the session', async t => {
    const { call, begin, log, client } = await start(t);
    log.scope = 'openid profile account_overview';
    log.refreshScope = 'openid profile';
    const pending = await begin();
    await call('account/callback?code=sample&state=' + pending.id, null);
    const { token } = await call('account/xcenter/pickup', pending);
    const headers = { Authorization: 'Bearer ' + token };
    const summary = t.mock.method(client, 'accountOverview');
    for (let i = 0; i < 2; i++) {
        const status = await call('account/xcenter/connection', null, 200, headers);
        assert.equal(status.accountTotals, false);
        await call('account/overview', null, 403, headers);
    }
    assert.equal(summary.mock.callCount(), 0);
    assert.equal(log.refreshes, 1);
    assert.equal((await call('account/xcenter/profile', null, 200, headers)).profile.sub, identity.sub);
});

test('legacy lists and detail views keep the old shapes without loading other pupils’ replies', async t => {
    const { addInstructor } = require('./testLegacy');
    const { Comunication } = require('./models/Comunication');
    const { ComunicationResponse } = require('./models/ComunicationResponse');
    const { Homework } = require('./models/Homework');
    const { ScheduledLesson } = require('./models/Scheduled');
    process.env.LEGACY_ROLLOUT = 'parallel';
    t.after(() => { delete process.env.LEGACY_ROLLOUT; });
    const { info, group, subject, lesson } = await sourceRecords(t, 'pupil@example.test');
    const staff = await addInstructor(group, subject, lesson);
    const dates = { addedAt: new Date().toISOString(), editedAt: Date.now() };
    const peer = await UserInfo.create({
        ...dates, name: 'Another', surname: 'Pupil', userid: 'peer', email: 'peer@example.test',
        parentemail: ['family@example.test'],
    });
    const work = await Homework.create({ ...dates, title: 'Area', description: 'Squares', dueDate: dates.addedAt });
    await Subject.updateOne({ _id: subject.id }, { $push: { homework: work.id } });
    const schedule = await ScheduledLesson.create({ ...dates, exclude: [peer.id],
        dates: [{ ...dates, day: new Date(), students: [peer.id], availability: 2 }] });
    await Lesson.updateOne({ _id: lesson.id }, { $set: { scheduled: true, schedule: schedule.id } });
    const reply = await ComunicationResponse.create({ ...dates, user: peer.id, message: 'Another answer' });
    const post = await Comunication.create({ ...dates, title: 'Trip', content: 'Send a note', sender: staff.id,
        requiresConfirmation: true, confirmationType: 'message', responses: [reply.id] });
    await Class.updateOne({ _id: group.id }, { $push: { students: peer.id, comunications: post.id } });
    const { call, log } = await start(t);
    const signIn = async email => {
        await call('auth/send', { email });
        const code = log.mail.at(-1).text.match(/\b\d{6}\b/)[0];
        const { token } = await call('auth/verify', { email, code });
        return { Authorization: 'Bearer ' + token };
    };
    const teacher = await signIn(staff.email);
    const pupil = await signIn(info.email);
    const body = { classid: group.id };
    const postKey = { comunicationid: post.id };
    const directory = (await call('classes/get', body, 200, pupil)).data;
    assert.deepEqual(directory.students.map(student => student._id), [info.id, peer.id]);
    assert.ok(!JSON.stringify(directory).includes('@'));
    assert.equal((await call('account/get', {}, 200, pupil)).data.userInfo.email, info.email);
    assert.equal((await call('classes/lessons/get', body, 200, pupil)).data[0].data[0]._id, lesson.id);
    assert.equal((await call('classes/homework/get', body, 200, pupil)).data[0].data[0]._id, work.id);
    const booking = (await call('classes/scheduled/get', { lessonid: lesson.id }, 200, pupil)).data;
    assert.deepEqual(booking.exclude, []);
    assert.deepEqual(booking.dates[0].students, [1]);
    const invitation = await call('invitation/add', { targetid: group.id, for: 'class', joinAs: 'student', maxUsage: 2 }, 200, teacher);
    const preview = (await call('invitation/get', { code: invitation.data }, 200, pupil)).data;
    assert.equal(preview.author.surname, staff.surname);
    assert.equal(preview.teachers[0]._id, staff.id);
    assert.ok(!JSON.stringify(preview).includes('@'));
    await call('invitation/get', { code: [invitation.data] }, 400, pupil);
    await call('classes/homework/get', { homeworkid: post.id }, 404, pupil);
    // The bridge rejects a contradictory parent before the legacy read.
    await call('classes/comunications/get', { ...postKey, classid: subject.id }, 403, pupil);

    // Older releases stored subject links twice or only on the subject.
    // A reply attachment must never appear in either public list.
    const { Material } = require('./models/Material');
    const material = { ...dates, title: 'Geometry', description: 'Figures', type: 'link' };
    const [both, onlySubject, privateNote, invalid] = await Material.create([
        'https://example.test/one', 'https://example.test/two', 'https://example.test/private', 'javascript:void(0)',
    ].map(url => ({ ...material, url })));
    await Subject.updateOne({ _id: subject.id }, { material: [both.id, onlySubject.id] });
    await Class.updateOne({ _id: group.id }, { material: [both.id, invalid.id] });
    await ComunicationResponse.updateOne({ _id: reply.id }, { material: [privateNote.id] });
    const materials = async (input, status = 200) => (await call('classes/materials/get', input, status, pupil)).data;
    assert.deepEqual((await materials(body)).map(item => item._id), [both.id, onlySubject.id]);
    assert.deepEqual((await materials({ subjectid: subject.id })).map(item => item._id), [both.id, onlySubject.id]);
    assert.equal((await materials({ materialid: onlySubject.id })).url, onlySubject.url);
    await materials({ ...body, materialid: privateNote.id }, 404);
    await materials({ materialid: invalid.id }, 404);
    await materials({ materialid: [both.id] }, 400);
    await call('classes/materials/add', { ...body, ...material, url: 'https://user@example.test/' }, 400, teacher);
    await call('classes/materials/update', { materialid: both.id, url: 'javascript:void(0)' }, 400, teacher);
    await Class.updateOne({ _id: group.id }, { $pull: { students: info.id } });
    await materials({ materialid: both.id }, 403);
    await Class.updateOne({ _id: group.id }, { $push: { students: info.id } });

    const responseReads = t.mock.method(ComunicationResponse, 'find');
    const read = async (viewer, params) => (await call('classes/comunications/get', params, 200, viewer)).data;
    assert.deepEqual((await read(teacher, { ...body, summary: true }))[0].responses, []);
    assert.equal(responseReads.mock.callCount(), 0);
    assert.deepEqual((await read(pupil, { ...postKey, populate: ['responses'] })).responses, []);
    assert.equal(String(responseReads.mock.calls[0].arguments[0].user), info.id);
    const answer = (message, status, viewer = pupil) =>
        call('classes/comunications/responses/add', { ...postKey, message }, status, viewer);
    await answer('No staff replies', 403, teacher);
    await answer('  ', 400);
    await answer('a'.repeat(301), 400);

    const conflict = t.mock.method(Comunication, 'updateOne', async () => ({ matchedCount: 0 }));
    await answer('Try again', 409);
    conflict.mock.restore();
    assert.equal(await ComunicationResponse.countDocuments({ user: info.id }), 0);
    await answer('My answer', 200);
    const [mine] = await read(pupil, body);
    assert.equal(mine.responses.length, 1);
    assert.equal(mine.responses[0].message, 'My answer');
    const staffCopy = await read(teacher, postKey);
    assert.deepEqual(staffCopy.responses.map(row => row.user._id), [peer.id, info.id]);
    assert.ok(!JSON.stringify(staffCopy).includes('@'));
    await answer('Second answer', 400);
    await Comunication.updateOne({ _id: post.id }, { $set: { requiresConfirmation: false } });
    await answer('No replies', 400);
    await Class.updateOne({ _id: group.id }, { $pull: { students: info.id } });
    await call('classes/comunications/get', postKey, 403, pupil);
});

test('only an unowned student reference can be held outside an otherwise complete class', async t => {
    const { addInstructor } = require('./testLegacy');
    const { canMove } = require('./legacyRollout');
    const { ScheduledLesson } = require('./models/Scheduled');
    process.env.LEGACY_ROLLOUT = 'parallel';
    process.env.LEGACY_SHARED_CLASSES = 'bridge';
    t.after(() => {
        delete process.env.LEGACY_ROLLOUT;
        delete process.env.LEGACY_SHARED_CLASSES;
    });

    const { group, info, lesson, subject, account } = await sourceRecords(t, identity.email);
    const instructor = await addInstructor(group, subject, lesson);
    const absent = new Types.ObjectId();
    const dates = { addedAt: new Date().toISOString(), editedAt: Date.now() };
    const { service, call, log, begin } = await start(t);
    await Class.updateOne({ _id: group.id }, { $push: { students: absent } });
    const check = () => canMove(account.id);
    // Exact roster with a confirmed teacher and a dangling student.
    const fingerprint = await check();
    assert.match(fingerprint, /^[a-f0-9]{64}$/);
    const mustReview = () => assert.rejects(check(), { status: 409, code: 'LEGACY_REVIEW' });
    await Class.updateOne({ _id: group.id }, { $set: { teachers: [absent] } });
    await mustReview();
    await Class.updateOne({ _id: group.id }, { $set: { teachers: [instructor.id] } });
    const owner = await UserData.create({ ...dates, userid: 'recoverable', userInfo: absent, settings: {} });
    await mustReview();
    await UserData.deleteOne({ _id: owner.id });
    const booking = await ScheduledLesson.create({ ...dates,
        dates: [{ ...dates, day: new Date(), students: [absent], availability: 1 }] });
    await mustReview();
    await ScheduledLesson.deleteOne({ _id: booking.id });
    assert.equal(await check(), fingerprint);

    await call('auth/send', { email: info.email });
    const code = log.mail.at(-1).text.match(/\b\d{6}\b/)[0];
    const old = await call('auth/verify', { email: info.email, code });
    const headers = { Authorization: 'Bearer ' + old.token };
    // Fixtures start independent app instances. Each must still enforce
    // all three delivery attempts and refuse a fourth in this instance.
    await call('auth/send', { email: info.email });
    await call('auth/send', { email: info.email });
    await call('auth/send', { email: info.email }, 429);
    assert.equal(log.mail.length, 3);
    const changed = await begin(headers, true);
    // A profile reappearing during consent changes eligibility, even if
    // the two membership arrays contain exactly the same references.
    await UserInfo.create({ ...dates, _id: absent, userid: 'found', name: 'Recovered', surname: 'Pupil', email: 'found@example.test' });
    await call('account/callback?code=sample&state=' + changed.id, null);
    assert.equal((await call('account/xcenter/pickup', changed, 409)).code, 'LEGACY_SHARED');
    await assert.rejects(get(service, 'classes', group.id), { status: 404 });
    await UserInfo.deleteOne({ _id: absent });

    const pending = await begin(headers, true);
    await call('account/callback?code=sample&state=' + pending.id, null);
    const linked = await call('account/xcenter/pickup', pending);
    const live = { Authorization: 'Bearer ' + linked.token };
    const { data } = await call('classes/get', { classid: group.id }, 200, live);
    assert.deepEqual(data.students.map(member => member._id), [info.id]);
    assert.deepEqual(data.teachers.map(member => member._id), [instructor.id]);
    assert.ok(!JSON.stringify(data).includes(String(absent)));
    assert.equal((await call('classes/lessons/get', { lessonid: lesson.id }, 200, live)).data.title, 'Geometry');
    await call('users/get', { classid: group.id, userid: String(absent) }, 404, live);
    const marker = await get(service, 'legacy-classes', group.id);
    assert.equal(marker.data.published, true);
    assert.deepEqual(marker.data.unresolvedStudents, [String(absent)]);
    const report = await require('../scripts/legacyInventory').inventory(service);
    assert.equal(report.groups.unresolvedStudents, 1);
    assert.equal(report.needsReview, true);
    assert.ok(!JSON.stringify(report).includes(String(absent)));
    assert.ok((await Class.findById(group.id)).students.some(id => id.equals(absent)));
    await assert.rejects(get(service, 'members', String(absent)), { status: 404 });
});
