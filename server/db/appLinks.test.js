const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createApp } = require('../index');
const { trustedOrigin } = require('./webSession');
const { associations, androidReturn } = require('./appLinks');
const { api, callback } = require('../../app/constants/xcenter.json');
const { expo } = require('../../app/app.json');

test('only configured release fingerprints may claim the Android return path', async t => {
    const sample = Array(32).fill('a3').join(':');
    const debug = 'FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C';
    for (const invalid of ['', 'invalid', debug.toLowerCase(), sample + ',' + debug, sample.slice(0, -3)]) {
        assert.deepEqual(associations(invalid), []);
    }
    const server = createApp().listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    process.env.ANDROID_APP_SIGNING_SHA256 = sample + ', ' + sample;
    const response = await fetch(base + '/.well-known/assetlinks.json', { redirect: 'error' });
    assert.equal(response.status, 200);
    const [association] = await response.json();
    assert.deepEqual(association.target.sha256_cert_fingerprints, [sample.toUpperCase()]);
    assert.equal(association.target.package_name, expo.android.package);
    const filter = expo.android.intentFilters.find(entry => entry.autoVerify && entry.action === 'VIEW');
    assert.deepEqual(filter.data, [{ scheme: 'https', host: 'schoolmanager-api.xcenter.it', path: '/welcome/account/login' }]);
    const manual = await fetch(base + filter.data[0].path, { headers: { 'Accept-Language': 'it' } });
    assert.match(await manual.text(), /Torna a School Manager/);
    assert.equal(manual.headers.get('set-cookie'), null);
});

test('same-origin reads need browser fetch metadata and the allowlisted host if Origin is absent', () => {
    process.env.XCENTER_WEB_ORIGINS = 'https://app.example.test';
    const headers = { 'Sec-Fetch-Site': 'same-origin', Host: 'app.example.test' };
    const check = (method, values) => trustedOrigin({ method, get: name => values[name] });
    assert.equal(check('GET', headers), true);
    assert.equal(check('POST', headers), false);
    assert.equal(check('GET', { ...headers, Host: 'unknown.example.test' }), false);
    assert.equal(check('GET', { ...headers, Origin: 'null' }), false);
    assert.equal(check('GET', { ...headers, 'Sec-Fetch-Site': 'cross-site' }), false);
    assert.equal(check('POST', { Origin: 'https://app.example.test' }), true);
});

test('the Expo callback still returns Android to the API App Link and independent servers use their own host', t => {
    const saved = process.env.XCENTER_REDIRECT_URI;
    t.after(() => {
        if (saved === undefined) delete process.env.XCENTER_REDIRECT_URI;
        else process.env.XCENTER_REDIRECT_URI = saved;
    });
    for (const [uri, expected] of [
        [callback, api], ['https://campus.test/api/account/callback', 'https://campus.test'],
        ['https://elsewhere.test/xcenter-id/callback', null], [callback + '?next=elsewhere', null],
        ['http://campus.test/api/account/callback', null], ['https://name@campus.test/api/account/callback', null],
    ]) {
        process.env.XCENTER_REDIRECT_URI = uri;
        assert.equal(androidReturn(), expected && expected + '/welcome/account/login');
    }
});

test('staged startup checks both data sources and reports the deployed Render revision', async () => {
    const { checkRollout, sourceRevision } = require('./accountEndpoints');
    const school = require('../../app/constants/xcenter.json');
    const config = {
        LEGACY_ROLLOUT: 'parallel', MONGODB_URI: 'configured', BRANCH: 'sample',
        XCENTER_CLIENT_ID: school.clientId, XCENTER_REDIRECT_URI: school.callback,
        XCENTER_DATABASE_KEY: 'test-only', XCENTER_CLIENT_SECRET: 'test-only',
    };
    assert.equal(sourceRevision({ RENDER_GIT_COMMIT: 'b'.repeat(40), BUILD_COMMIT: 'c'.repeat(40) }), 'b'.repeat(40));
    assert.equal(sourceRevision({ BUILD_COMMIT: 'branch-name' }), null);
    await checkRollout({}, null);
    for (const key of Object.keys(config)) {
        await assert.rejects(checkRollout({ ...config, [key]: key === 'LEGACY_ROLLOUT' ? 'unknown' : '' }, null), /configuration/);
    }
    const calls = [];
    const storage = async () => ({ list: async name => calls.push(name) });
    await checkRollout(config, { serviceRecords: storage, oidc: async () => calls.push('issuer') });
    assert.deepEqual(calls, ['health', 'issuer']);
    await assert.rejects(checkRollout(config, { serviceRecords: async () => { throw new Error('unavailable'); } }), /unavailable/);
});

test('the managed web service accepts only the nearest forwarded address', () => {
    const previous = { ...process.env };
    try {
        process.env.RENDER = 'true';
        process.env.RENDER_SERVICE_TYPE = 'web';
        const trust = createApp().get('trust proxy fn');
        assert.equal(trust('127.0.0.1', 0), true);
        assert.equal(trust('192.0.2.3', 1), false);
        process.env.RENDER = 'false';
        delete process.env.TRUST_LOCAL_PROXY;
        assert.equal(createApp().get('trust proxy'), false);
    } finally {
        for (const key of ['RENDER', 'RENDER_SERVICE_TYPE', 'TRUST_LOCAL_PROXY']) {
            if (previous[key] === undefined) delete process.env[key];
            else process.env[key] = previous[key];
        }
    }
});
