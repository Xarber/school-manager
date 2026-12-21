// Test-only storage. All reads and writes cross a JSON boundary like the SDK.
const assert = require('node:assert/strict');
const clone = data => JSON.parse(JSON.stringify(data));
const failure = status => Object.assign(new Error('Record operation failed'), { status });

function container() {
    const store = new Map();
    const records = {
        async get(collection, id) {
            const record = store.get(collection + '/' + id);
            if (!record) throw failure(404);
            return clone(record);
        },
        async put(collection, id, body, { revision }) {
            assert.equal(body.public, false);
            assert.match(collection, /^[a-zA-Z0-9_-]{1,80}$/);
            assert.match(id, /^[a-zA-Z0-9_-]{1,120}$/);
            assert.ok(Buffer.byteLength(JSON.stringify(body.data)) < 61440);
            const key = collection + '/' + id;
            if ((store.get(key)?.revision ?? 0) !== revision) throw failure(412);
            store.set(key, clone({ id, data: body.data, revision: revision + 1 }));
            return { id, revision: revision + 1 };
        },
        async delete(collection, id, { revision }) {
            const key = collection + '/' + id;
            if (store.get(key)?.revision !== revision) throw failure(412);
            store.delete(key);
        },
        async list(collection, { cursor } = {}) {
            const entries = [...store].filter(([key]) => key.startsWith(collection + '/')).map(([, record]) => clone(record));
            const offset = Number(cursor || 0);
            return { records: entries.slice(offset, offset + 2), nextCursor: entries.length > offset + 2 ? String(offset + 2) : null };
        },
    };
    return { records, store };
}

module.exports = { container };
