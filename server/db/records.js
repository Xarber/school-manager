const crypto = require('node:crypto');
const { readPrivate, updatePrivate } = require('./privateData');

class RequestError extends Error {
    constructor(status, message, code) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

function requireValue(condition, status = 400, message = 'Check the supplied information.', code) {
    if (!condition) throw new RequestError(status, message, code);
}

function identifier(value) {
    requireValue(typeof value === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(value));
    return value;
}

function objectId() {
    // Keep existing School Manager references and native clients compatible.
    return crypto.randomBytes(12).toString('hex');
}

function text(value, max, optional = false) {
    if (optional && value == null) return '';
    requireValue(typeof value === 'string' && value.trim().length <= max && (optional || value.trim()));
    return value.trim();
}

function versioned(record) {
    return { ...record.data, _revision: record.revision };
}

async function get(client, collection, id) {
    const record = await readPrivate(client, collection, identifier(id));
    requireValue(record, 404, 'This item is unavailable.');
    return record;
}

async function all(client, collection) {
    const records = [];
    const visited = new Set();
    let cursor;
    do {
        const page = await client.records.list(collection, { cursor });
        records.push(...page.records);
        cursor = page.nextCursor;
        if (cursor && visited.has(cursor)) throw new Error('Invalid continuation token.');
        visited.add(cursor);
    } while (cursor);
    return records;
}

async function create(client, collection, id, data) {
    requireValue(Buffer.byteLength(JSON.stringify(data)) <= 60_000, 413, 'This record is too large.');
    const receipt = await updatePrivate(client, collection, identifier(id), data, null);
    return { id, data, revision: receipt.revision };
}

async function ensure(client, collection, id, initial) {
    const existing = await readPrivate(client, collection, identifier(id));
    if (existing) return existing;
    try {
        return await create(client, collection, id, await initial());
    } catch (error) {
        if (![409, 412].includes(error.status)) throw error;
        return get(client, collection, id);
    }
}

// Use only for commutative operations, e.g. adding one membership to a set.
// Snapshot edits must carry the revision that was shown to the user.
async function amend(client, collection, id, edit, attempts = 4) {
    for (;;) {
        const previous = await get(client, collection, id);
        const data = await edit(previous.data);
        if (!data) return previous;
        try {
            return await replace(client, collection, previous, data);
        } catch (error) {
            if (![409, 412].includes(error.status) || --attempts < 1) throw error;
        }
    }
}

async function replace(client, collection, previous, data) {
    requireValue(Buffer.byteLength(JSON.stringify(data)) <= 60_000, 413, 'This record is too large.');
    const receipt = await updatePrivate(client, collection, previous.id, data, previous);
    return { id: previous.id, data, revision: receipt.revision };
}

function checkRevision(previous, payload, owner) {
    const mutation = payload._mutation;
    if (mutation !== undefined) requireValue(typeof mutation === 'string' && /^[a-f0-9-]{36}$/i.test(mutation));
    if (mutation && previous.data.lastEdit === owner + ':' + mutation) return false;
    requireValue(payload._revision === previous.revision, 409, 'This record was edited elsewhere. Review both copies.');
    return true;
}

function stamped(previous, payload, owner) {
    return {
        editedAt: Math.max(Date.now(), Number(previous.editedAt || 0) + 1),
        lastEdit: payload._mutation ? owner + ':' + payload._mutation : null,
    };
}

function endpoint(handler) {
    return async (req, res, next) => {
        try {
            const result = await handler(req, res);
            if (result?.data && req.rememberLegacyRead) req.rememberLegacyRead(result.data);
            if (!res.headersSent) res.json({ success: true, ...result });
        } catch (error) {
            if (res.headersSent) return next(error);
            if (error instanceof RequestError) return res.status(error.status).json({ error: error.message, code: error.code });
            if (error.name === 'ZodError' || error.name === 'ValidationError') {
                return res.status(400).json({ error: 'Check the supplied information.' });
            }
            if ([409, 412].includes(error.status)) {
                return res.status(409).json({ error: 'Another device updated this record. Reload and retry.' });
            }
            if (error.status === 401) return res.status(401).json({ code: 'SESSION_EXPIRED', error: 'Invalid token' });
            if (error.status === 403) return res.status(403).json({ error: 'Permission denied.' });
            if (error.status === 429) return res.status(429).json({ error: 'Please retry later.' });
            return next(error);
        }
    };
}

module.exports = {
    RequestError, requireValue, identifier, objectId, text, versioned,
    get, all, create, ensure, amend, replace, checkRevision, stamped, endpoint,
};
