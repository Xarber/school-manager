// SPDX-License-Identifier: AGPL-3.0-only
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash, generateKeyPairSync, randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const { container } = require('./testContainer');
const { hash } = require('./xcenter');

const issuer = 'https://id.xcenter.it';
const { callback } = require('../../app/constants/xcenter.json');
const clientId = 'school-test';
const fresh = () => randomBytes(32).toString('base64url');

const profile = {
    sub: 'student', given_name: 'Sample', family_name: 'Learner', preferred_username: 'learner',
    email: 'learner@example.test', email_verified: true, picture: issuer + '/v1/profile/avatar',
};

// Preserve the complete SDK request boundary, including the distinction
// between an application's database and a person's private records.
async function recordResponse(request, url, records) {
    const [, version, apps, client, data, collection, id] = url.pathname.split('/');
    assert.deepEqual([version, apps, client, data], ['v1', 'apps', clientId, 'data']);
    assert.equal(request.redirect, 'error');
    assert.equal(request.credentials, 'omit');
    try {
        if (request.method === 'GET') {
            const result = id ? await records.get(collection, id)
                : await records.list(collection, { cursor: url.searchParams.get('cursor') });
            return Response.json(result);
        }
        const match = /^"(\d+)"$/.exec(request.headers.get('if-match'));
        assert.ok(match, 'Each write requires a revision');
        const options = { revision: Number(match[1]) };
        if (request.method === 'DELETE') {
            await records.delete(collection, id, options);
            return new Response(null, { status: 204 });
        }
        assert.equal(request.method, 'PUT');
        return Response.json(await records.put(collection, id, await request.json(), options));
    } catch (error) {
        if (![404, 412].includes(error.status)) throw error;
        return Response.json({ error: 'Record unavailable' }, { status: error.status });
    }
}

// Only synthetic issuer responses are provided. No SDK, transaction,
// session, credential adapter or application route is substituted.
function testIssuer(t) {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const key = { ...publicKey.export({ format: 'jwk' }), kid: 'sample', use: 'sig', alg: 'RS256' };
    const service = container();
    const user = container();
    const initial = fresh();
    const renewed = fresh();
    const refresh = fresh();
    const rotated = fresh();
    let access = initial;
    let refreshes = 0;
    const grants = new Map();
    const seen = new Set();
    const avatar = readFileSync(resolve(__dirname, '../../app/public/icons/school-192.png'));
    const secret = fresh();
    const databaseKey = 'xid-db-' + fresh();
    Object.assign(process.env, {
        NODE_ENV: 'test', JWT_SECRET: fresh(), XCENTER_CLIENT_ID: clientId, XCENTER_CLIENT_SECRET: secret,
        XCENTER_REDIRECT_URI: callback, XCENTER_DATABASE_KEY: databaseKey, MONGODB_URI: '',
        SCHOOL_ADMIN_SUBJECTS: '', XCENTER_WEB_ORIGINS: 'https://school.example.test',
    });

    t.mock.method(globalThis, 'fetch', async (input, init) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        assert.equal(url.origin, issuer);
        const path = url.pathname;
        seen.add(path);
        if (path === '/.well-known/openid-configuration') return Response.json({
            issuer, authorization_endpoint: issuer + '/auth', token_endpoint: issuer + '/token',
            jwks_uri: issuer + '/jwks', userinfo_endpoint: issuer + '/me',
            response_types_supported: ['code'], subject_types_supported: ['public'],
            id_token_signing_alg_values_supported: ['RS256'], code_challenge_methods_supported: ['S256'],
        });
        if (path === '/jwks') return Response.json({ keys: [key] });
        const auth = request.headers.get('authorization');
        if (path === '/token') {
            const params = new URLSearchParams(await request.text());
            assert.equal(request.method, 'POST');
            // The SDK form-encodes each client field before Basic auth.
            assert.ok(auth?.startsWith('Basic '));
            const [client, credential] = Buffer.from(auth.slice(6), 'base64').toString().split(':');
            assert.ok(decodeURIComponent(client) === clientId && decodeURIComponent(credential) === secret);
            if (params.get('grant_type') === 'refresh_token') {
                assert.ok(params.get('refresh_token') === refresh);
                assert.equal(++refreshes, 1);
                access = renewed;
                return Response.json({ access_token: renewed, refresh_token: rotated, expires_in: 3600, token_type: 'Bearer' });
            }
            assert.equal(params.get('grant_type'), 'authorization_code');
            assert.equal(params.get('redirect_uri'), callback);
            const grant = grants.get(params.get('code'));
            assert.ok(grant && grants.delete(params.get('code')));
            if (grant.rejectClient) {
                return Response.json({ error: 'invalid_client' }, {
                    status: 401, headers: { 'WWW-Authenticate': 'Basic realm="token", error="invalid_client"' },
                });
            }
            const challenge = createHash('sha256').update(params.get('code_verifier')).digest('base64url');
            assert.equal(challenge, grant.challenge);
            const id = jwt.sign({ nonce: grant.nonce }, privateKey, {
                algorithm: 'RS256', keyid: key.kid, issuer, subject: profile.sub, audience: clientId, expiresIn: 300,
            });
            return Response.json({ id_token: id, access_token: access, token_type: 'Bearer', expires_in: grant.persistent ? 45 : 3600,
                ...(grant.persistent && { refresh_token: refresh }) });
        }
        if (auth === 'Bearer ' + databaseKey) return recordResponse(request, url, service.records);
        assert.ok(auth === 'Bearer ' + access);
        if (path === '/me') return Response.json(profile);
        if (path === '/v1/profile/avatar') return new Response(avatar, { headers: { 'Content-Type': 'image/png' } });
        if (path === '/v1/profile/friends') return Response.json({ friends: [{ sub: 'peer', username: 'peer' }] });
        if (path === '/v1/account/overview') return Response.json({ storage: { used: 250, capacity: 1000 }, connectedApps: 2 });
        return recordResponse(request, url, user.records);
    });

    function consent(browserUrl, { persistent, wrongNonce, rejectClient }) {
        const url = new URL(browserUrl);
        const params = url.searchParams;
        assert.equal(url.origin + url.pathname, issuer + '/auth');
        assert.equal(params.get('redirect_uri'), callback);
        assert.equal(params.get('client_id'), clientId);
        assert.equal(params.get('code_challenge_method'), 'S256');
        assert.equal(params.get('prompt'), 'consent');
        assert.equal(params.get('response_type'), 'code');
        assert.deepEqual(new Set(params.get('scope').split(' ')),
            new Set(['openid', 'email', 'profile', 'friends', 'app_data', 'offline_access']));
        const code = fresh();
        grants.set(code, { persistent, rejectClient, nonce: wrongNonce ? fresh() : params.get('nonce'), challenge: params.get('code_challenge') });
        return new URLSearchParams({ code, state: params.get('state') }).toString();
    }

    return {
        consent, seen, service, user, avatar,
        get refreshes() { return refreshes; },
        checkRedaction(text) {
            for (const value of [initial, renewed, refresh, rotated, secret, databaseKey]) assert.ok(!text.includes(value));
        },
    };
}

test('official SDK exchanges a signed grant and keeps profile, private data and service records separate', async t => {
    // Capture only the local transport before isolating the SDK in this test process.
    const loopback = globalThis.fetch;
    const mock = testIssuer(t);
    const { createApp } = require('../index');
    const server = createApp().listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port + '/api/account/';
    async function call(path, body, token, status = 200) {
        const response = await loopback(base + path, {
            method: body === null ? 'GET' : 'POST', redirect: 'manual',
            headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
            body: body === null ? undefined : JSON.stringify(body),
        });
        const text = await response.text();
        mock.checkRedaction(text);
        assert.equal(response.status, status, path.split('?')[0] + ' returned ' + response.status);
        return text.startsWith('{') ? JSON.parse(text) : null;
    }
    const signIn = async (options = {}) => {
        const verifier = randomBytes(32).toString('hex');
        const { id, browserUrl } = await call('xcenter/start', { challenge: hash(verifier) });
        const query = mock.consent(browserUrl, options);
        assert.equal(id, new URLSearchParams(query).get('state'));
        await call('callback?' + query, null, null, options.wrongNonce || options.rejectClient ? 400 : 200);
        return call('xcenter/pickup', { id, verifier }, null, options.rejectClient ? 503 : options.wrongNonce ? 400 : 200);
    };

    const { token, persistent } = await signIn({ persistent: true });
    assert.equal(persistent, true);
    assert.ok(mock.seen.has('/jwks'));
    const { data } = await call('get', {}, token);
    assert.equal(mock.refreshes, 1);
    assert.equal(data.name, 'Sample Learner');
    assert.equal(data.userInfo.name, profile.given_name);
    assert.equal(data.userInfo.surname, profile.family_name);
    assert.equal(data.userInfo.username, profile.preferred_username);
    assert.equal(data.userInfo.role, 'student');
    assert.equal((await call('xcenter/profile', null, token)).profile.sub, profile.sub);
    assert.equal((await call('xcenter/avatar', null, token)).photo, 'data:image/png;base64,' + mock.avatar.toString('base64'));
    assert.equal((await call('xcenter/friends', null, token)).friends[0].username, 'peer');
    assert.equal((await call('xcenter/connection', null, token)).accountTotals, false);
    await call('overview', null, token, 403);
    assert.ok(!mock.seen.has('/v1/account/overview'));
    assert.ok(mock.user.store.has('preferences/settings') && mock.user.store.has('account/personal'));
    assert.ok(!mock.service.store.has('preferences/settings') && !mock.service.store.has('account/personal'));
    assert.ok([...mock.service.store.keys()].some(path => path.startsWith('sessions-')));
    assert.ok(![...mock.user.store.keys()].some(path => path.startsWith('sessions-')));
    mock.checkRedaction(JSON.stringify([...mock.service.store.values()]));

    // The discovery document has no remote token revocation endpoint.
    assert.equal((await call('xcenter/logout', {}, token)).revoked, false);
    await call('get', {}, token, 401);
    const temporary = await signIn({ persistent: false });
    assert.equal(temporary.persistent, false);
    assert.equal((await call('get', {}, temporary.token)).data._id, data._id);
    const errors = t.mock.method(console, 'error', () => {});
    assert.equal((await signIn({ wrongNonce: true })).code, 'SIGNIN_FAILED');
    const rejected = await signIn({ rejectClient: true });
    assert.equal(rejected.code, 'SIGNIN_UNAVAILABLE');
    assert.equal(rejected.success, false);
    assert.ok(!rejected.token);
    assert.deepEqual(errors.mock.calls.map(call => call.arguments), [
        ['X-Center callback failed:', 'exchange'], ['X-Center callback failed:', 'client'],
    ]);
});
