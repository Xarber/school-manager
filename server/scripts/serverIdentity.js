const crypto = require('node:crypto');
const fs = require('node:fs');
const { configuredServer, serverIdentity } = require('../db/serverIdentity');

require('dotenv').config({ quiet: true });
try {
    const file = process.env.SCHOOL_SERVER_KEY_FILE;
    if (!file) throw new Error('Set SCHOOL_SERVER_KEY_FILE.');
    if (process.argv[2] === '--create') {
        const { privateKey } = crypto.generateKeyPairSync('ed25519');
        serverIdentity(process.env, privateKey);
        // Never rotate or overwrite an operator's current trust anchor.
        fs.writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
    }
    console.log(configuredServer().code);
} catch {
    console.error('Cannot open this server identity. Check the callback, registration, server name and protected key path.');
    process.exitCode = 1;
}
