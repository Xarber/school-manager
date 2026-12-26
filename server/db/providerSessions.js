const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const { getDeviceName, getAppVersion } = require('./session');
const { principalId } = require('./principals');
const { seal, unseal, userClient, oidc, serviceRecords } = require('./xcenter');
const { all, create, get, replace, RequestError, requireValue } = require('./records');

const idleMs = 14 * 24 * 60 * 60 * 1000;
const inFlight = new Map();
const collection = owner => 'sessions-' + owner;

async function issueSession(req, service, principal, identity, tokens, issuedAt = Date.now()) {
    const tokenId = crypto.randomUUID();
    requireValue(principal.id === principalId(identity.sub) && !principal.data.disabled && principal.data.ready, 403);
    const accessExpiry = issuedAt + Number(tokens.expires_in) * 1000;
    requireValue(tokens.access_token && Number.isFinite(accessExpiry) && accessExpiry > Date.now(), 401, 'Sign in again.');
    const expiry = tokens.refresh_token ? Date.now() + idleMs : accessExpiry;
    await create(service, collection(principal.id), tokenId, {
        credentials: seal({ subject: identity.sub, tokens, accessExpiry }),
        expiry, deviceName: getDeviceName(req), appVersion: getAppVersion(req) || '',
        createdAt: Date.now(), lastUsedAt: Date.now(),
    });
    // The authoritative expiration is the server record. JWTs contain no
    // profile data, roles or provider tokens. A revoked record cannot renew.
    const token = jwt.sign({ principal: principal.id, session_id: tokenId, xcenter: true },
        process.env.JWT_SECRET, { algorithm: 'HS256', issuer: 'school-manager', audience: 'school-manager-api' });
    return { token, tokenId, expiresAt: new Date(expiry) };
}

// Resolving a product session does not require the issuer to be online.
// This limited context is sufficient for sign-out and starting reauthorization.
async function productSession(decoded, services = {}) {
    const service = services.service || { records: await (services.serviceRecords || serviceRecords)() };
    const owner = decoded.principal;
    const bucket = collection(owner);
    const [principal, entry] = await Promise.all([
        get(service, 'principals', owner), get(service, bucket, decoded.session_id),
    ]);
    const person = principal.data;
    requireValue(person.ready && !person.disabled && entry.data.expiry > Date.now()
        && entry.data.createdAt > (person.sessionsRevokedAt || 0), 401, 'Invalid token');
    return { principal, entry, service };
}

function reauthorization() {
    return Object.assign(new RequestError(403, 'Reauthorize with an eligible email.'), { code: 'REAUTHORIZE' });
}

async function resolveSession(decoded, services, productOnly) {
    const { principal, entry, service } = await productSession(decoded, services);
    const bucket = collection(principal.id);
    const person = principal.data;
    const context = {
        session: { xcenter: true, tokenId: entry.id, expiresAt: new Date(entry.data.expiry) },
        provider: { principal, service },
        user: { userid: person.userid, account_id: person.accountId, userinfo_id: person.userInfoId,
            userdata_id: person.userDataId, debug_id: person.debugId, session_id: entry.id, parent: false },
    };
    if (productOnly) return context;
    if (entry.data.refreshing) {
        const stalled = Date.now() - entry.data.refreshing > 30_000;
        throw new RequestError(stalled ? 401 : 503, stalled ? 'Sign in again.' : 'Session refresh in progress.');
    }
    const { tokens, accessExpiry, subject } = unseal(entry.data.credentials);
    requireValue(principalId(subject) === principal.id, 401, 'Invalid token');
    let session = entry;
    let scope = typeof tokens.scope === 'string' ? tokens.scope : '';
    const sdk = await import('@xcenter-id/server');
    const issuer = services.issuer || await (services.oidc || oidc)();
    const source = sdk.createSessionTokenSource({
        // The process lock wraps the entire function. The conditional write
        // below is the cross-process lock before rotating any refresh token.
        withLock: operation => operation(),
        refreshWindowMs: 60_000,
        load: async () => ({ accessToken: tokens.access_token, refreshToken: tokens.refresh_token, expiresAt: accessExpiry }),
        refresh: async refreshToken => {
            session = await replace(service, bucket, entry, { ...entry.data, refreshing: Date.now() });
            try {
                const refreshed = await issuer.refresh(refreshToken);
                // An omitted scope keeps the original grant. A narrower
                // refresh must drop access before the next provider call.
                if (typeof refreshed.scope === 'string') scope = refreshed.scope;
                return refreshed;
            } catch (error) {
                if (sdk.getAccountIssue(error) === 'email_reauthorization_required') {
                    await replace(service, bucket, session, entry.data);
                    throw reauthorization();
                }
                if (error.error === 'invalid_grant' || error.status === 401) {
                    await service.records.delete(bucket, entry.id, { revision: session.revision });
                    throw new RequestError(401, 'Invalid token');
                }
                // A failed network response might already have consumed the
                // token. Do not retry it on another server.
                throw error;
            }
        },
        save: async next => {
            const nextTokens = { access_token: next.accessToken, refresh_token: next.refreshToken, scope };
            session = await replace(service, bucket, session, {
                ...entry.data, lastUsedAt: Date.now(), expiry: Date.now() + idleMs,
                credentials: seal({ subject, tokens: nextTokens, accessExpiry: next.expiresAt }),
            });
        },
    });
    const access = await source();
    // Service records can outlive a provider permission. Check eligibility
    // before granting access to either service or private data.
    try {
        const status = await issuer.connectionStatus(access, subject);
        if (status === 'email_reauthorization_required') throw reauthorization();
        requireValue(status === 'active', 503);
    } catch (error) {
        if (sdk.getAccountIssue(error)) throw reauthorization();
        if (error.status === 401 || error.response?.status === 401) throw new RequestError(401, 'Invalid token');
        throw error;
    }
    const client = await (services.userClient || userClient)(access);
    context.session.expiresAt = new Date(session.data.expiry);
    context.session.renewed = session.data.expiry > entry.data.expiry;
    const accountTotals = scope.split(' ').includes('account_overview');
    context.provider = { ...context.provider, client, subject, accountTotals };
    return context;
}

function authenticateProvider(decoded, services = {}, productOnly = false) {
    const key = (productOnly ? 'session:' : 'data:') + decoded.principal + ':' + decoded.session_id;
    if (inFlight.has(key)) return inFlight.get(key);
    const work = resolveSession(decoded, services, productOnly).finally(() => inFlight.delete(key));
    inFlight.set(key, work);
    return work;
}

async function sessionsFor(req) {
    const { service, principal } = req.provider;
    const items = await all(service, collection(principal.id));
    return items.filter(item => item.data.expiry > Date.now()
        && item.data.createdAt > (principal.data.sessionsRevokedAt || 0)).map(({ id, data }) => ({
        _id: id, tokenId: id, deviceName: data.deviceName, appVersion: data.appVersion,
        createdAt: new Date(data.createdAt), lastUsedAt: new Date(data.lastUsedAt),
        expiresAt: new Date(data.expiry), current: id === req.session.tokenId,
    })).sort((a, b) => b.lastUsedAt - a.lastUsedAt);
}

async function revokeSession(req, id, issuer) {
    const { service, principal } = req.provider;
    const bucket = collection(principal.id);
    const entry = await get(service, bucket, id);
    const { tokens } = unseal(entry.data.credentials);
    // Drop the product session first so remote revocation delays do not
    // leave the browser authenticated. Never return credentials to the app.
    await service.records.delete(bucket, id, { revision: entry.revision });
    try {
        await (issuer || await (req.app?.locals.identity.oidc || oidc)()).revoke(tokens.refresh_token || tokens.access_token,
            tokens.refresh_token ? 'refresh_token' : 'access_token');
        return true;
    } catch {
        return false;
    }
}

module.exports = { issueSession, productSession, authenticateProvider, sessionsFor, revokeSession };
