const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { serverIdentity, configuredServer } = require('./serverIdentity');
const { fixture } = require('./testApi');

const key = crypto.generateKeyPairSync('ed25519');
const config = {
    XCENTER_REDIRECT_URI: 'https://campus.test/api/account/callback',
    XCENTER_CLIENT_ID: 'xid-campus-host',
    SCHOOL_SERVER_NAME: 'Campus',
    APP_ENV: 'staging',
};

test('a host advertises its registration only with an operator key and a fresh challenge', async t => {
    const { app, base } = await fixture(t);
    const challenge = nonce => fetch(base + '/.well-known/school-manager?nonce=' + nonce);
    const nonce = crypto.randomBytes(32).toString('hex');
    app.locals.hosting = configuredServer({});
    assert.equal((await challenge(nonce)).status, 404);
    assert.throws(() => serverIdentity({ ...config, XCENTER_REDIRECT_URI: 'http://campus.test/api/account/callback' }, key.privateKey));
    assert.throws(() => serverIdentity({ ...config, XCENTER_REDIRECT_URI: 'https://campus.test/logout' }, key.privateKey));
    assert.throws(() => serverIdentity(config, key.publicKey));
    app.locals.hosting = serverIdentity(config, key.privateKey);
    assert.equal((await challenge('invalid')).status, 400);
    const proof = await challenge(nonce);
    assert.equal(proof.status, 200);
    assert.match(proof.headers.get('cache-control'), /no-store/);
    const { message, signature } = await proof.json();
    assert.ok(crypto.verify(null, Buffer.from(message), key.publicKey, Buffer.from(signature, 'hex')));
    const details = JSON.parse(message);
    assert.equal(details.nonce, nonce);
    assert.equal(details.environment, 'staging');
    assert.equal(details.expires - details.issued, 60_000);
    assert.equal(details.name, 'Campus');
});

test('operator rights require the explicit subject and administrator role, with revision guarded maintenance', async t => {
    const { app, add, classroom } = await fixture(t);
    const { teacher, classid } = await classroom();
    const admin = await add('other', 'admin');
    const operator = await add('manager', 'admin');
    const previous = process.env.SCHOOL_OPERATOR_SUBJECTS;
    process.env.SCHOOL_OPERATOR_SUBJECTS = 'manager,instructor';
    t.after(() => {
        if (previous === undefined) delete process.env.SCHOOL_OPERATOR_SUBJECTS;
        else process.env.SCHOOL_OPERATOR_SUBJECTS = previous;
    });
    app.locals.hosting = null;
    await operator.request('hosting/status', null, 404);
    app.locals.hosting = serverIdentity(config, key.privateKey);
    await teacher.request('hosting/status', null, 403);
    await admin.request('hosting/status', null, 403);
    assert.equal((await admin.request('management/teacher', null)).operator, undefined);
    assert.equal((await operator.request('management/teacher', null)).operator, true);
    const status = await operator.request('hosting/status', null);
    assert.equal(status.code, app.locals.hosting.code);
    assert.equal(status.revision, 0);
    assert.equal(status.metrics.active, 1);
    assert.ok(status.metrics.sampled > 0);
    assert.deepEqual(Object.keys(status.metrics).sort(),
        ['active', 'failed', 'interrupted', 'memoryBytes', 'p95Ms', 'sampled']);
    const policy = { pausePublishing: true, pauseEnrollment: false, pauseUploads: true };
    const update = { revision: status.revision, policy };
    await admin.request('hosting/policy', update, 403);
    await operator.request('hosting/policy', { ...update, policy: { ...policy, unknown: true } }, 400);
    const first = await operator.request('hosting/policy', update);
    await teacher.request('classes/add', { name: 'Group 2' }, 503);
    await teacher.request('classes/get', { classid });
    await teacher.request('resources/file', { classid }, 503);
    const invitation = { targetid: classid, for: 'class', joinAs: 'student', maxUsage: 2 };
    await teacher.request('invitation/add', invitation);
    await operator.request('hosting/policy', update, 409);
    const next = await operator.request('hosting/policy', {
        revision: first.revision, policy: { ...policy, pausePublishing: false, pauseEnrollment: true },
    });
    await teacher.request('invitation/add', invitation, 503);
    await teacher.request('schools/email', {}, 503);
    await teacher.request('classes/add', { name: 'Group 2' });
    await operator.request('hosting/policy', { revision: next.revision, policy: status.policy });
    await teacher.request('invitation/add', invitation);
});

test('desktop accepts a bearer session without authorizing cookie transport', async t => {
    const { add } = await fixture(t);
    const user = await add('tester');
    for (const origin of ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost']) {
        await user.request('management/teacher', null, 200, { Origin: origin });
        await user.request('management/teacher', null, 403, { Origin: origin, 'X-School-Client': 'web' });
    }
    await user.request('management/teacher', null, 403, { Origin: 'https://tauri.localhost.other.test' });
});
