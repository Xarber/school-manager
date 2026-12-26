const express = require('express');
const { accountFor, principalId } = require('../principals');
const { issueSession, productSession, revokeSession } = require('../providerSessions');
const { deliverToken, clearCookie, allowedOrigin } = require('../webSession');
const { androidReturn, returnPath } = require('../appLinks');
const { limit } = require('../middleware/limits');
const { RequestError } = require('../records');
const { Session } = require('../models/Session');
const authenticate = require('../middleware/auth');
const { canMove, transfer, parallel } = require('../legacyRollout');
const { readPrivate } = require('../privateData');
const { approvedPreview } = require('../previewAccess');
const { canStartLegacyLink, migrationWindow } = require('../legacyMigration');
const { seal, unseal, hash, validateIdentity } = require('../xcenter');

const router = express.Router();
const transactions = 'login-transactions';
const maxAge = migrationWindow;

function fail(res, status, error, code) {
    return res.status(status).json({ success: false, error, code });
}

function completePage(res, message, returnUrl) {
    // No provider codes or product tokens are sent to the browser.
    if (returnUrl) return res.redirect(303, returnUrl);
    return res.type('text/plain').send(message);
}

function appReturn(value, req) {
    if (!value) return undefined;
    if (value === androidReturn()) return value;
    const url = new URL(value);
    const local = approvedPreview(req) && url.origin === req.get('Origin');
    if ((!local && !allowedOrigin(url.origin)) || url.pathname !== returnPath || value !== url.origin + returnPath
        || url.search || url.hash || url.username || url.password) throw new Error('Invalid web return');
    return url.href;
}

router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    next();
});

router.post('/xcenter/start', limit(15), authenticate, async (req, res) => {
    try {
        const { challenge, returnUrl, migrate, reauthorize } = req.body;
        if (reauthorize && (!req.provider || migrate)) return fail(res, 403, 'Sign in again.');
        const prior = reauthorize ? { principal: req.provider.principal.id, session_id: req.session.tokenId } : null;
        let legacyLink;
        if (migrate === true) {
            if (!canStartLegacyLink(req.user, req.session)) {
                return fail(res, 403, 'Verify your legacy account with an email code or a passkey before linking.');
            }
            const roster = await canMove(req.user.account_id, { records: await req.app.locals.identity.serviceRecords() });
            legacyLink = { accountId: String(req.user.account_id), sessionId: req.session.tokenId, roster,
                verifiedAt: req.session.legacyProofAt.getTime() };
        }
        if (typeof challenge !== 'string' || !/^[a-f0-9]{64}$/.test(challenge)) {
            return fail(res, 400, 'Invalid sign-in proof.');
        }
        let redirect;
        try {
            redirect = appReturn(returnUrl, req);
        } catch {
            return fail(res, 400, 'Invalid sign-in destination.');
        }
        const login = await (await req.app.locals.identity.oidc()).begin();
        const record = await req.app.locals.identity.serviceRecords();
        await record.put(transactions, login.transaction.state, {
            public: false,
            data: {
                challenge, status: 'pending',
                expiresAt: Date.now() + maxAge,
                transaction: seal(login.transaction),
                ...(redirect ? { returnUrl: redirect } : {}),
                ...(legacyLink ? { legacyLink } : {}),
                ...(prior ? { prior } : {}),
            },
        }, { revision: 0 });
        res.json({ success: true, id: login.transaction.state, browserUrl: login.url.href });
    } catch (error) {
        if (error instanceof RequestError) return fail(res, error.status, error.message, error.code);
        console.error('X-Center start failed:', error.name);
        fail(res, 503, 'Sign-in is temporarily unavailable.');
    }
});

// Only keep fixed categories. SDK exceptions may contain a request URL,
// provider response or credential and must never reach logs or the browser.
function callbackFailure(stage, error) {
    if (stage !== 'exchange') return stage;
    const challenge = Array.isArray(error?.cause) && error.cause.find(item => item?.scheme === 'basic');
    const code = error?.error || challenge?.parameters?.error;
    return ['invalid_client', 'unauthorized_client'].includes(code) ? 'client' : 'exchange';
}

router.get('/callback', async (req, res) => {
    let record, entry;
    let stage = 'storage';
    try {
        if (typeof req.query.state !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(req.query.state)) {
            return res.status(400).send('Invalid sign-in transaction.');
        }
        record = await req.app.locals.identity.serviceRecords();
        entry = await record.get(transactions, req.query.state);
        const data = entry.data;
        if (data.status !== 'pending' || data.expiresAt < Date.now()) {
            return res.status(400).send('Sign-in expired or already completed.');
        }
        // CAS prevents two callback requests from redeeming the same code.
        const claimed = await record.put(transactions, entry.id, {
            public: false, data: { ...data, status: 'processing' },
        }, { revision: entry.revision });
        entry = { ...entry, claimed: true, revision: claimed.revision };
        if (req.query.error === 'access_denied' && req.query.code === undefined) {
            await record.put(transactions, entry.id, {
                public: false, data: { challenge: data.challenge, status: 'cancelled', expiresAt: data.expiresAt },
            }, { revision: claimed.revision });
            return completePage(res, 'Sign-in cancelled. Return to School Manager.', data.returnUrl);
        }
        stage = 'provider';
        if (req.query.error !== undefined || typeof req.query.code !== 'string' || !req.query.code) {
            throw new Error('Invalid authorization response');
        }
        const callback = new URL(process.env.XCENTER_REDIRECT_URI);
        callback.search = new URL(req.originalUrl, callback.origin).search;
        stage = 'exchange';
        const { tokens, identity } = await (await req.app.locals.identity.oidc()).complete(callback, unseal(data.transaction));
        stage = 'profile';
        validateIdentity(identity);
        stage = 'storage';
        await record.put(transactions, entry.id, {
            public: false,
            data: { challenge: data.challenge, status: 'ready', issuedAt: Date.now(), expiresAt: Math.min(data.expiresAt, Date.now() + 120_000),
                ...(data.legacyLink ? { legacyLink: data.legacyLink } : {}),
                ...(data.prior ? { prior: data.prior } : {}),
                result: seal({ tokens, identity }) },
        }, { revision: claimed.revision });
        return completePage(res, 'Sign-in complete. Return to School Manager.', data.returnUrl);
    } catch (error) {
        const failure = callbackFailure(stage, error);
        console.error('X-Center callback failed:', failure);
        if (record && entry && entry.data?.status === 'pending' && entry.claimed) {
            const { challenge, expiresAt, returnUrl } = entry.data;
            const saved = await record.put(transactions, entry.id, {
                public: false, data: { challenge, status: 'failed', failure, expiresAt },
            }, { revision: entry.revision }).catch(() => null);
            // Do not return to a client that would poll a stuck processing record.
            if (saved && returnUrl) return completePage(res, '', returnUrl);
        }
        return res.status(400).type('text/plain').send('Sign-in could not be completed. Return to School Manager and try again.');
    }
});

router.post('/xcenter/pickup', limit(1200), limit(55, 60_000, req => {
    const id = req.body?.id;
    return typeof id === 'string' && /^[A-Za-z0-9_-]{20,100}$/.test(id) ? req.ip + ':' + id : req.ip;
}), async (req, res) => {
    let resuming = false;
    let stage = 'pickup';
    try {
        const { id, verifier } = req.body;
        if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(id)
            || typeof verifier !== 'string' || !/^[a-f0-9]{64}$/.test(verifier)) {
            return fail(res, 400, 'Invalid sign-in proof.');
        }
        const record = await req.app.locals.identity.serviceRecords();
        const entry = await record.get(transactions, id);
        const data = entry.data;
        if (data.expiresAt < Date.now() || data.challenge !== hash(verifier)) {
            return fail(res, 403, 'Sign-in expired or proof rejected.');
        }
        if (data.status === 'failed') {
            if (data.failure === 'client') return fail(res, 503, 'Sign-in is unavailable.', 'SIGNIN_UNAVAILABLE');
            if (data.failure === 'profile') return fail(res, 400, 'A verified email and complete profile are required.', 'PROFILE_REQUIRED');
            return fail(res, 400, 'Sign-in could not be completed.', 'SIGNIN_FAILED');
        }
        // Closing a Custom Tab can mean cancellation or a completed sign-in
        // whose App Link was disabled. A probe must never consume the grant.
        if (req.body.checkOnly === true) return res.json({ success: true, ready: data.status === 'ready' });
        if (data.status === 'cancelled') return fail(res, 400, 'Sign-in was cancelled. You can try again.', 'CANCELLED');
        if (data.status === 'pending' || data.status === 'processing') {
            return res.status(202).json({ success: false, pending: true });
        }
        if (data.status !== 'ready') return fail(res, 409, 'Sign-in already used.');
        // Claim the transaction before returning or creating a product token.
        await record.delete(transactions, id, { revision: entry.revision });
        const { tokens, identity } = unseal(data.result);
        if (data.legacyLink) {
            const { accountId, sessionId, verifiedAt } = data.legacyLink;
            const stillAuthorized = await Session.exists({
                account_id: accountId, tokenId: sessionId, revokedAt: null, xcenter: false,
                legacyProofAt: new Date(verifiedAt),
                expiresAt: { $gt: new Date() },
            });
            if (!stillAuthorized || verifiedAt > Date.now() || Date.now() - verifiedAt >= migrationWindow) return fail(res, 403, 'Verify your legacy account again before linking.');
        }
        const service = { records: record };
        let prior;
        if (data.prior) {
            if (data.prior.principal !== principalId(identity.sub)) {
                return fail(res, 403, 'Choose the same X-Center ID to reauthorize this account.');
            }
            prior = await productSession(data.prior, { service });
        }
        const client = await req.app.locals.identity.userClient(tokens.access_token);
        const original = data.legacyLink?.accountId;
        const profile = validateIdentity(identity);
        // An interrupted import can resume with the same issuer subject. It
        // still needs the transfer lease, even without a new legacy token.
        const active = !original && parallel() ? await readPrivate(service, 'principals', principalId(profile.sub)) : null;
        const resume = active && !active.data.ready ? active.data.legacyId : null;
        resuming = Boolean(resume);
        stage = original || resume ? 'migration' : 'account';
        const account = await transfer(service, original || resume,
            () => accountFor(service, client, profile, original), data.legacyLink?.roster);
        stage = 'session';
        const session = await issueSession(req, service, account, identity, tokens, data.issuedAt);
        if (prior) {
            // Retire only the old product session. Revoking the entire
            // provider grant could revoke the user's newly authorized access.
            await record.delete('sessions-' + account.id, prior.entry.id, { revision: prior.entry.revision });
        }
        const token = deliverToken(req, res, session.token, session.expiresAt, Boolean(tokens.refresh_token));
        res.json({ success: true, token, userid: account.data.userid, persistent: Boolean(tokens.refresh_token) });
    } catch (error) {
        if (resuming && error.code === 'LEGACY_BUSY') {
            return fail(res, 409, 'Continue with the same X-Center ID once the transfer is available.', 'MIGRATION_PENDING');
        }
        if (error instanceof RequestError) return fail(res, error.status, error.message, error.code);
        if ([404, 409, 412].includes(error.status)) return fail(res, 409, 'Sign-in expired or already used.');
        // Neither the provider response nor the request URL is safe to log.
        const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : null;
        console.error('X-Center pickup failed:', stage, status || 'unavailable');
        if (status === 429 || status >= 500) {
            return fail(res, 503, 'Storage is busy. Sign in again shortly.', 'STORAGE_BUSY');
        }
        fail(res, 409, 'Sign-in could not be completed. If you already have an account, link it from your existing session.');
    }
});

router.get('/xcenter/connection', authenticate, (req, res) => {
    if (!req.provider) return res.status(401).json({ code: 'SESSION_EXPIRED', error: 'Invalid token' });
    res.json({ success: true, status: 'active', accountTotals: req.provider.accountTotals === true });
});

async function providerError(res, error) {
    const { getAccountIssue } = await import('@xcenter-id/server');
    if (getAccountIssue(error)) return res.status(403).json({ code: 'REAUTHORIZE', error: 'Check account access.' });
    if (error.status === 401) return res.status(401).json({ code: 'SESSION_EXPIRED', error: 'Invalid token' });
    if (error.status === 403) return fail(res, 403, 'Permission unavailable.');
    return fail(res, 503, 'X-Center ID connection unavailable.');
}

router.get('/xcenter/profile', authenticate, async (req, res) => {
    try {
        if (!req.provider) return res.status(401).json({ code: 'SESSION_EXPIRED', error: 'Invalid token' });
        const { client, subject } = req.provider;
        const profile = validateIdentity(await client.userInfo());
        if (profile.sub !== subject) return fail(res, 403, 'Invalid account identity.');
        const { sub, email, email_verified, given_name, family_name, preferred_username,
            name, picture, xcenter_verified, xcenter_admin } = profile;
        res.json({ success: true, profile: { sub, email, email_verified, given_name, family_name,
            preferred_username, name, picture, xcenter_verified, xcenter_admin } });
    } catch (error) {
        return providerError(res, error);
    }
});

router.get('/xcenter/avatar', authenticate, async (req, res) => {
    try {
        if (!req.provider) return res.status(401).json({ code: 'SESSION_EXPIRED', error: 'Invalid token' });
        const { client } = req.provider;
        const avatar = await client.avatar();
        const type = avatar.headers.get('content-type');
        if (!/^image\/(jpeg|png|webp)(;|$)/i.test(type) || !avatar.ok) return fail(res, 404, 'No profile photo.');
        const bytes = Buffer.from(await avatar.arrayBuffer());
        if (bytes.length > 5 * 1024 * 1024) return fail(res, 413, 'Profile photo too large.');
        res.json({ success: true, photo: 'data:' + type.split(';')[0] + ';base64,' + bytes.toString('base64') });
    } catch (error) {
        if (error.status === 404) return fail(res, 404, 'No profile photo.');
        return providerError(res, error);
    }
});

router.get('/xcenter/friends', authenticate, async (req, res) => {
    try {
        if (!req.provider) return res.status(401).json({ code: 'SESSION_EXPIRED', error: 'Invalid token' });
        const { client } = req.provider;
        const { friends } = await client.friends();
        res.json({ success: true, friends });
    } catch (error) {
        return providerError(res, error);
    }
});

router.post('/xcenter/logout', authenticate, async (req, res) => {
    if (!req.session) return fail(res, 401, 'Invalid token');
    try {
        let revoked = true;
        if (req.provider) revoked = await revokeSession(req, req.session.tokenId);
        else await Session.updateOne({ _id: req.session._id }, { $set: { revokedAt: new Date() } });
        clearCookie(req, res);
        res.json({ success: true, revoked });
    } catch {
        fail(res, 503, 'Remote sign-out could not finish. Try again.');
    }
});

module.exports = { router };
