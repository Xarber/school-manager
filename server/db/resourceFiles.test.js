const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { randomBytes, randomUUID, createHash } = require('node:crypto');
const { container } = require('./testContainer');
const { importFile } = require('./importClasses');
const { publishFile } = require('./resourceFiles');
const { RequestError, get } = require('./records');

const bytes = Buffer.from('%PDF-1.7 temporary fixture');
const fields = { title: 'Geometry', name: 'notes.pdf', mimetype: 'application/pdf' };
const collection = 'resources-sample';

// Keep the real SDK chunk transport, including its response and offset
// checks. Only the HTTP service is replaced. No credentials leave memory.
async function fixture() {
    const { createServiceClient } = await import('@xcenter-id/server');
    const id = randomUUID();
    const log = { starts: 0, deletes: 0, offsets: [], buffer: Buffer.alloc(0) };
    const { files } = createServiceClient({
        clientId: 'sample', databaseKey: 'xid-db-' + randomBytes(32).toString('base64url'),
        env: {}, file: false,
        fetch: async (target, init) => {
            const url = new URL(target);
            assert.equal(url.origin, 'https://id.xcenter.it');
            if (url.pathname.endsWith('/uploads')) {
                log.starts++;
                return Response.json({ id, chunkSize: 8 });
            }
            if (init.method === 'DELETE') {
                log.deletes++;
                return Response.json({ ok: true });
            }
            if (url.searchParams.has('metadata')) {
                return Response.json({ id, size: log.buffer.length,
                    sha256: log.corrupt ? 'wrong' : createHash('sha256').update(log.buffer).digest('hex') });
            }
            if (init.method === 'GET') return Response.json({
                id, size: bytes.length, received: log.buffer.length, chunkSize: 8, committed: !!log.done,
            });
            if (init.method === 'POST' && url.pathname.endsWith('/uploads/' + id)) {
                log.done = true;
                return Response.json({ id });
            }
            const chunk = JSON.parse(init.body);
            if (log.disconnect && chunk.position === 8) throw new Error('test interruption');
            assert.equal(chunk.position, log.buffer.length);
            log.offsets.push(chunk.position);
            log.buffer = Buffer.concat([log.buffer, Buffer.from(chunk.content, 'base64')]);
            return Response.json({ received: log.buffer.length });
        },
    });
    const service = { ...container(), files };
    return { log, service, id, publish: authorize => publishFile(service, collection, 'item', bytes, fields, authorize) };
}

test('interrupted SDK file publication resumes at the stored offset and never creates two resources', async () => {
    const { service, log, publish, id } = await fixture();
    log.disconnect = true;
    await assert.rejects(publish(), /test interruption/);
    await assert.rejects(get(service, collection, 'item'), { status: 404 });
    await assert.rejects(publishFile(service, collection, 'item', Buffer.from('different'), fields), { status: 409 });
    log.disconnect = false;
    assert.equal((await publish()).data.fileId, id);
    assert.deepEqual(log.buffer, bytes);
    assert.deepEqual(log.offsets, [0, 8, 16, 24]);
    assert.equal((await publish()).revision, 1);
    assert.equal(log.starts, 1);
    assert.equal(service.store.size, 1);
});

test('wrong metadata or lost staff access blocks publication and removes only newly staged bytes', async () => {
    for (const corrupt of [true, false]) {
        const { log, service, publish } = await fixture();
        log.corrupt = corrupt;
        await assert.rejects(publish(() => { throw new RequestError(403, 'Access removed'); }), { status: corrupt ? 409 : 403 });
        assert.equal(log.deletes, 1);
        assert.equal(service.store.size, 0);
    }
});

test('a legacy attachment imports once under its original ID, rejecting missing or changed source files', async t => {
    const { service, log } = await fixture();
    const cls = { _id: 'sample' };
    const file = { _id: randomBytes(12).toString('hex'), ...fields, size: bytes.length };
    // Keep the synthetic legacy file on the runner's temporary volume.
    const directory = tmpdir();
    const source = path.join(directory, file._id);
    await assert.rejects(importFile(service, cls, file, directory), { status: 409 });
    await fs.writeFile(source, bytes, { flag: 'wx', mode: 0o600 });
    t.after(() => fs.unlink(source));
    await assert.rejects(importFile(service, cls, { ...file, size: 1 }, directory), { status: 409 });
    await assert.rejects(importFile(service, cls, { ...file, mimetype: 'image/png' }, directory), { status: 409 });
    await importFile(service, cls, file, directory);
    await importFile(service, cls, file, directory);
    assert.ok((await get(service, collection, file._id)).data.migrated);
    assert.deepEqual(await fs.readFile(source), bytes);
    assert.equal(log.starts, 1);
});
