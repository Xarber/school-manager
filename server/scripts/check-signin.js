// SPDX-License-Identifier: AGPL-3.0-only
// Operator-only smoke check for the registered School Manager deployment.
// Start a new sign-in, stop before a user interaction and decline our own
// request. No account, release, legacy database change or email is needed.
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { accountOrigin } = require('../db/accountEndpoints');
const { hash, serviceRecords } = require('../db/xcenter');
const school = require('../../app/constants/xcenter.json');
const { verifyAccountReturn } = require('../../app/scripts/ci/account-return');

const origin = new URL(school.callback).origin;
const returnUrl = origin + '/welcome/account/login';
const issuer = 'https://id.xcenter.it';
const bucket = 'login-transactions';
const scopes = ['openid', 'profile', 'email', 'app_data', 'friends', 'offline_access'];

function check(ok, label) {
    if (!ok) throw new Error(label);
}

function checkAuthorization(result) {
    const url = new URL(result.browserUrl);
    const exact = (key, value) => url.searchParams.getAll(key).length === 1 && url.searchParams.get(key) === value;
    check(url.origin === issuer && url.pathname === '/auth' && !url.username && !url.password && !url.hash &&
        typeof result.id === 'string' && /^[A-Za-z0-9_-]{20,100}$/.test(result.id) &&
        exact('client_id', school.clientId) && exact('redirect_uri', school.callback) &&
        exact('state', result.id) && exact('code_challenge_method', 'S256') && url.searchParams.has('nonce') &&
        url.searchParams.has('code_challenge') && scopes.every(scope => url.searchParams.get('scope')?.split(' ').includes(scope)),
    'Unexpected authorization URL');
    return url;
}

function request(url, init) {
    return fetch(url, { ...init, credentials: 'omit', redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(35000) });
}

async function probe(api, { revision, throughWebsite }) {
    const root = await request(api + '/');
    check(root.ok && (await root.json()).success, 'Legacy connection check');
    const live = await request(api + '/health/live');
    const status = await live.json();
    check(live.ok && status.ok && status.service === 'school-manager' &&
        (!revision || status.commit === revision), 'Service revision');
    const ready = await request(api + '/health/ready');
    check(ready.ok && (await ready.json()).ok, 'Required storage');
    console.log('Connection, liveness and readiness passed.');

    const verifier = randomBytes(32).toString('hex');
    const challenge = hash(verifier);
    const headers = { 'Content-Type': 'application/json', Origin: origin, 'X-School-Client': 'web' };
    const post = (action, body) => request(api + '/api/account/xcenter/' + action, {
        method: 'POST', headers, body: JSON.stringify(body),
    });
    const start = await post('start', { challenge, returnUrl });
    check(start.ok && start.headers.get('access-control-allow-origin') === origin &&
        start.headers.get('access-control-allow-credentials') === 'true', 'Web sign-in start');
    const login = await start.json();
    const browser = checkAuthorization(login);
    const records = await serviceRecords();
    const own = async () => {
        const entry = await records.get(bucket, login.id);
        check(entry.data.challenge === challenge && entry.public !== true, 'Isolated handoff record');
        return entry;
    };
    try {
        check((await own()).data.status === 'pending', 'Pending handoff');
        const signIn = await request(browser, { headers: { Accept: 'text/html' } });
        const interaction = new URL(signIn.headers.get('location') || '', issuer);
        await signIn.body?.cancel();
        check([302, 303].includes(signIn.status) && interaction.origin === issuer &&
            interaction.pathname.startsWith('/interaction/') && !interaction.searchParams.has('error'), 'Issuer acceptance');
        console.log('The issuer accepted the registration, return address and sign-in request.');

        const reply = new URL(school.callback);
        reply.search = new URLSearchParams({ error: 'access_denied', state: login.id }).toString();
        const target = new URL('/api/account/callback' + reply.search, api);
        // This probe has no browser. Compare the deployed return page with
        // the reviewed bytes before exercising the API cancellation directly.
        if (throughWebsite) await verifyAccountReturn(origin);
        const response = await request(target);
        await response.body?.cancel();
        check(response.status === 303 && response.headers.get('location') === returnUrl &&
            response.headers.get('cache-control') === 'no-store' &&
            response.headers.get('referrer-policy') === 'no-referrer', 'Declined login return');
        const pickup = await post('pickup', { id: login.id, verifier });
        const answer = await pickup.json();
        check(pickup.status === 400 && answer.success === false && !answer.token &&
            !pickup.headers.has('set-cookie') && (await own()).data.status === 'cancelled', 'Declined login pickup');
        console.log('Cancellation returned to the app. No account or session was issued.');
    } finally {
        const entry = await own();
        if (['pending', 'cancelled'].includes(entry.data.status)) {
            await records.delete(bucket, login.id, { revision: entry.revision });
            console.log('Removed this check’s temporary sign-in request.');
        }
    }
}

async function main(args) {
    require('dotenv').config({ quiet: true });
    check(accountOrigin(process.env.XCENTER_REDIRECT_URI) === school.api &&
        process.env.XCENTER_REDIRECT_URI === school.callback && process.env.XCENTER_CLIENT_ID === school.clientId &&
        process.env.XCENTER_CLIENT_SECRET && process.env.XCENTER_DATABASE_KEY, 'Protected account configuration');
    if (args.length === 2 && ['--api', '--live'].includes(args[0]) && /^[0-9a-f]{40}$/.test(args[1])) {
        return probe(school.api, { revision: args[1], throughWebsite: args[0] === '--live' });
    }
    check(!args.length, 'Use no arguments, --api REVISION or --live REVISION');
    // Do not open the original Mongo database or run background workers.
    delete process.env.MONGODB_URI;
    process.env.JWT_SECRET = randomBytes(64).toString('base64url');
    process.env.XCENTER_WEB_ORIGINS = origin;
    const server = require('../index').createApp({ hosting: null }).listen(0, '127.0.0.1');
    try {
        await once(server, 'listening');
        await probe('http://127.0.0.1:' + server.address().port, {});
    } finally {
        server.close();
    }
}

if (require.main === module) main(process.argv.slice(2)).catch(error => {
    // Network errors may include a URL with state. Output only our labels.
    const reason = error.stack?.includes('at check (') ? error.message : error.cause?.code || error.name;
    console.error('Sign-in check failed.', reason, Number.isInteger(error.status) ? error.status : '');
    process.exitCode = 1;
});

module.exports = { checkAuthorization };
