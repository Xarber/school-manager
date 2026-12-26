const crypto = require('node:crypto');
const fs = require('node:fs');

const { accountOrigin } = require('./accountEndpoints');

const environments = ['production', 'beta', 'staging', 'development'];

function serverIdentity(config, key) {
    const origin = accountOrigin(config.XCENTER_REDIRECT_URI);
    if (!origin) throw new Error('Invalid callback for server identity.');
    const clientId = config.XCENTER_CLIENT_ID;
    const environment = config.APP_ENV || 'production';
    const name = config.SCHOOL_SERVER_NAME?.trim() || new URL(origin).hostname;
    if (!/^xid-[\w-]{8,96}$/.test(clientId) || !environments.includes(environment)
        || name.length > 80 || /[\p{Cc}\p{Cf}]/u.test(name) || key.asymmetricKeyType !== 'ed25519' || key.type !== 'private') {
        throw new Error('Invalid server identity configuration.');
    }

    const jwk = crypto.createPublicKey(key).export({ format: 'jwk' });
    const publicKey = Buffer.from(jwk.x, 'base64url').toString('hex');
    const code = ['SM1', origin, clientId, publicKey].join(' ');
    const revision = /^[0-9a-f]{40}$/i.test(config.BUILD_COMMIT || '') ? config.BUILD_COMMIT : null;
    const identity = { origin, clientId, environment, name, revision, version: require('../package.json').version };

    return {
        code, identity,
        challenge(nonce, now = Date.now()) {
            if (typeof nonce !== 'string' || !/^[0-9a-f]{64}$/.test(nonce)) throw new Error('Invalid challenge.');
            const message = JSON.stringify({ protocol: 'school-manager/1', nonce, ...identity, issued: now, expires: now + 60_000 });
            return { message, signature: crypto.sign(null, Buffer.from(message), key).toString('hex') };
        },
    };
}

function configuredServer(config = process.env) {
    const file = config.SCHOOL_SERVER_KEY_FILE;
    if (!file) return null;
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 4096 || (process.platform !== 'win32' && (stat.mode & 0o077))) {
        throw new Error('Use an owner-only private server key.');
    }
    return serverIdentity(config, crypto.createPrivateKey(fs.readFileSync(file)));
}

module.exports = { serverIdentity, configuredServer };
