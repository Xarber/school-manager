// SPDX-License-Identifier: AGPL-3.0-only
// Never add localhost to the production origin list. A preview running on
// the operator's Mac can approve its own exact origin for a short time.
// Possession of this proof grants no account or access to anyone's records.
const { randomBytes } = require('node:crypto');
const { hash } = require('./xcenter');
const { readPrivate } = require('./privateData');

const origin = 'http://127.0.0.1:4173';
const collection = 'web-previews';
const lifetime = 10 * 60_000;
const approved = new WeakSet();

function fromPreview(req) {
    return process.env.SCHOOL_PAIRED_PREVIEW === 'true' && req.get('Origin') === origin;
}

async function approvePreview(req, res, next) {
    if (!fromPreview(req)) return next();
    const proof = req.get('X-School-Preview');
    const api = req.path.startsWith('/api/') && req.get('X-School-Client') === 'web';
    const connection = req.path === '/' && req.method === 'GET' && !req.get('Authorization') && !req.get('Cookie');
    if ((!api && !connection) || typeof proof !== 'string' || !/^[a-f0-9]{64}$/.test(proof)) return res.sendStatus(403);

    const records = await req.app.locals.identity.serviceRecords();
    const grant = await readPrivate({ records }, collection, hash(proof));
    const expires = grant?.data?.expiresAt;
    if (grant?.public === true || grant?.data?.origin !== origin || !Number.isSafeInteger(expires)
        || expires <= Date.now() || expires > Date.now() + lifetime) return res.sendStatus(403);
    approved.add(req);
    return next();
}

// The preview process is the only holder of the service key. Return a
// separate random value to this browser, never the key or a user session.
function previewAccess(records, now = Date.now) {
    let current, opening;
    async function issue() {
        const proof = randomBytes(32).toString('hex');
        const expiresAt = now() + lifetime;
        const { revision } = await records.put(collection, hash(proof), {
            public: false, data: { origin, expiresAt },
        }, { revision: 0 });
        current = { proof, revision, expiresAt };
        return proof;
    }
    return {
        async proof() {
            if (current && current.expiresAt > now() + 60_000) return current.proof;
            opening ??= issue().finally(() => { opening = null; });
            return opening;
        },
        async close() {
            if (opening) await opening;
            if (current) await records.delete(collection, hash(current.proof), { revision: current.revision });
            current = undefined;
        },
    };
}

module.exports = { origin, fromPreview, approvePreview, approvedPreview: req => approved.has(req), previewAccess };
