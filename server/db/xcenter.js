const crypto = require('node:crypto');

const scopes = ['openid', 'profile', 'email', 'app_data', 'friends', 'offline_access'];
let sdkPromise;
let oidcPromise;

function sdk() {
    return sdkPromise ??= import('@xcenter-id/server');
}

function oidc() {
    if (!oidcPromise) {
        oidcPromise = sdk().then(api => api.createXCenterOIDC({ scopes }))
            .catch(error => { oidcPromise = undefined; throw error; });
    }
    return oidcPromise;
}

async function serviceRecords() {
    return (await sdk()).createServiceClient().records;
}

async function userClient(accessToken) {
    return (await sdk()).createUserClient({ clientId: process.env.XCENTER_CLIENT_ID, getAccessToken: () => accessToken });
}

// Only authenticated service code can decode credentials stored in a private
// service record. Derive a separate encryption key from the server secret.
function encryptionKey() {
    if (!process.env.JWT_SECRET) throw new Error('Missing server secret');
    return Buffer.from(crypto.hkdfSync('sha256', process.env.JWT_SECRET, '', 'schoolmanager-xcenter-v1', 32));
}

function seal(value) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
    const body = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), body].map(part => part.toString('base64url')).join('.');
}

function unseal(value) {
    const [iv, tag, body] = value.split('.').map(part => Buffer.from(part, 'base64url'));
    const cipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), iv);
    cipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([cipher.update(body), cipher.final()]).toString('utf8'));
}

function hash(value) {
    return crypto.createHash('sha256').update(value).digest('hex');
}

// The backend never uses an email match to establish account ownership.
function validateIdentity(identity) {
    if (!identity?.sub || !identity.preferred_username || !identity.email_verified || !identity.email
        || !identity.given_name || !identity.family_name) {
        throw new Error('X-Center ID requires a verified email and a complete profile.');
    }
    return identity;
}

const sessions = 'issuer-sessions';
const providerRefreshes = new Map();

// Access tokens stay on the backend; refresh rotation is coordinated by
// the service record revision rather than stored on the client.
async function resolveProviderSession(req) {
    if (!req.session?.xcenter) throw new Error('Link X-Center ID first.');
    const record = await serviceRecords();
    const entry = await record.get(sessions, req.session.tokenId);
    const data = entry.data;
    if (data.expiry <= Date.now()) throw Object.assign(new Error('Session expired.'), { status: 401 });
    if (data.refreshing) throw Object.assign(new Error('Session refresh pending.'), { status: 503 });
    let { tokens, accessExpiry } = unseal(data.credentials);
    if (accessExpiry - Date.now() < 60_000) {
        if (!tokens.refresh_token) {
            if (accessExpiry <= Date.now()) throw Object.assign(new Error('Sign in again.'), { status: 401 });
            return { client: await userClient(tokens.access_token), subject: data.subject, tokens };
        }
        const claim = await record.put(sessions, entry.id, {
            public: false, data: { ...data, refreshing: true },
        }, { revision: entry.revision });
        // Never retry a consumed refresh token after an uncertain provider response.
        tokens = await (await oidc()).refresh(tokens.refresh_token);
        accessExpiry = Date.now() + Number(tokens.expires_in || 600) * 1000;
        await record.put(sessions, entry.id, {
            public: false, data: { subject: data.subject, expiry: data.expiry,
                credentials: seal({ tokens, accessExpiry }) },
        }, { revision: claim.revision });
    }
    return { client: await userClient(tokens.access_token), subject: data.subject, tokens };
}

function providerSession(req) {
    const id = req.session?.tokenId;
    if (!id) return Promise.reject(new Error('Missing product session.'));
    const current = providerRefreshes.get(id);
    if (current) return current;
    const next = resolveProviderSession(req).finally(() => providerRefreshes.delete(id));
    providerRefreshes.set(id, next);
    return next;
}

module.exports = { oidc, serviceRecords, userClient, seal, unseal, hash, validateIdentity, providerSession };
