const crypto = require('node:crypto');
const { createRecordFetch } = require('./recordFetch');

const scopes = ['openid', 'profile', 'email', 'app_data', 'friends', 'offline_access'];
const recordFetch = createRecordFetch();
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
    return (await sdk()).createServiceClient({
        fetch: (url, options) => recordFetch(url, options, 'service'),
    }).records;
}

async function userClient(accessToken) {
    return (await sdk()).createUserClient({
        clientId: process.env.XCENTER_CLIENT_ID, getAccessToken: () => accessToken, fetch: recordFetch,
    });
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
    const fields = ['sub', 'preferred_username', 'email', 'given_name', 'family_name'];
    if (identity?.email_verified !== true || fields.some(key =>
        typeof identity[key] !== 'string' || !identity[key].trim() || identity[key].length > 254)) {
        throw new Error('X-Center ID requires a verified email and a complete profile.');
    }
    return identity;
}

module.exports = { oidc, serviceRecords, userClient, seal, unseal, hash, validateIdentity };
