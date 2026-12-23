// SPDX-License-Identifier: AGPL-3.0-only
const { constants, openSync, fchmodSync, readFileSync, appendFileSync, closeSync } = require('node:fs');
const { randomBytes } = require('node:crypto');
const { join } = require('node:path');
const { parse } = require('dotenv');

// Preserve the old helper for existing scripts. --jwt initializes a new
// installation only. Neither mode replaces or prints a configured secret.
function initialize(file, key) {
    if (!['AUTH_SECRET', 'JWT_SECRET'].includes(key) || key in process.env) return false;
    const fd = openSync(file, constants.O_RDWR | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW, 0o600);
    try {
        const previous = readFileSync(fd, 'utf8');
        if (key in parse(previous)) return false;
        fchmodSync(fd, 0o600);
        const separator = !previous || previous.endsWith('\n') ? '' : '\n';
        appendFileSync(fd, separator + key + '=' + randomBytes(48).toString('hex') + '\n');
        return true;
    } finally {
        closeSync(fd);
    }
}

if (require.main === module) {
    try {
        const key = process.argv[2] === '--jwt' ? 'JWT_SECRET' : 'AUTH_SECRET';
        const created = initialize(join(__dirname, '..', '.env'), key);
        console.log(created ? 'Stored a new local secret.' : 'The configured secret was left unchanged.');
    } catch {
        console.error('Cannot initialize credentials. Check the local configuration file and its permissions.');
        process.exitCode = 1;
    }
}

module.exports = { initialize };
