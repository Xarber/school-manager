// SPDX-License-Identifier: AGPL-3.0-only
const { createHash } = require('node:crypto');
const { ensure, get, replace, requireValue } = require('./records');
const { readPrivate } = require('./privateData');
const { publishFile, removeResource, sendFile } = require('./resourceFiles');
const { hash } = require('./xcenter');

const bucket = 'chat-attachments';
const cleanup = 'chat-upload-cleanup';
const day = 24 * 60 * 60_000;
const slot = (collection, id, index) => hash(JSON.stringify([collection, id, index]));

async function schedule(service, collection, entry, count, delay) {
    return ensure(service, cleanup, slot(collection, entry.id, 'cleanup'), () => ({
        collection, id: entry.id, count, expiresAt: Date.now() + delay,
    }));
}

async function clear(service, job) {
    await service.records.delete(cleanup, job.id, { revision: job.revision });
}

// A single, invisible reservation owns the entire album. A failed transfer
// can resume each verified part without displaying an incomplete message.
async function publish(service, collection, id, fields, files, authorize) {
    const digests = files.map(file => createHash('sha256').update(file.buffer).digest('hex'));
    const signature = hash(JSON.stringify([fields, digests]));
    const media = fields.media.map((file, index) => ({ ...file, sha256: digests[index] }));
    if (!files.length) await authorize();
    const entry = await ensure(service, collection, id, () => ({
        ...(files.length ? { preparing: true } : fields), signature, createdAt: Date.now(),
    }));
    requireValue(!entry.data.archived && !entry.data.removed && entry.data.signature === signature,
        409, 'Message identifier already used.');
    if (!entry.data.preparing) return entry;
    const job = await schedule(service, collection, entry, files.length, day);
    requireValue(job.data.expiresAt > Date.now(), 409, 'This upload expired. Select the files again.');

    for (const [index, file] of files.entries()) {
        await publishFile(service, bucket, slot(collection, id, index), file.buffer, fields.media[index]);
    }
    // A student can lose access while the SDK is transferring a video.
    await authorize();
    let saved;
    try {
        saved = await replace(service, collection, entry, { ...fields, media, signature, createdAt: entry.data.createdAt });
    } catch (error) {
        const current = await readPrivate(service, collection, id);
        if (!current || current.data.preparing || current.data.archived || current.data.removed
            || current.data.signature !== signature) throw error;
        saved = current;
    }
    await clear(service, job).catch(() => {});
    return saved;
}

async function download(service, collection, record, index, res) {
    const { data } = record;
    const item = data.media?.[index];
    requireValue(!data.archived && !data.preparing && !data.removed && item, 404);
    const file = await get(service, bucket, slot(collection, record.id, index));
    requireValue(file.data.name === item.name && file.data.mimetype === item.mimetype && file.data.size === item.size
        && file.data.sha256 === item.sha256, 404);
    res.set('X-Content-Type-Options', 'nosniff');
    await sendFile(service, file, res);
}

// Never infer ownership from a filename or accept a provider file ID from
// the client. A stale cleanup job cannot delete a visible post's files.
async function collect(service, job) {
    const { collection, id, count } = job.data;
    const current = await readPrivate(service, collection, id);
    if (current?.data.preparing) {
        // Compete with publication using the same revision. The winner
        // determines whether these files can be removed.
        await replace(service, collection, current, { abandoned: true, removed: true, archived: true });
    } else if (current && !current.data.removed && !current.data.archived) {
        return clear(service, job);
    }
    for (let index = 0; index < count; index++) {
        const file = await readPrivate(service, bucket, slot(collection, id, index));
        if (file) await removeResource(service, bucket, file, file.data.previousRevision ?? file.revision);
    }
    await clear(service, job);
}

async function removeWithMedia(service, collection, entry, replacement) {
    const count = entry.data.media?.length;
    const job = count && await schedule(service, collection, entry, count, day);
    const saved = await replace(service, collection, entry, replacement);
    // The tombstone takes effect before storage cleanup. If the file
    // service is offline the next sweep can finish without exposing it.
    if (job) await collect(service, job).catch(() => {});
    return saved;
}

// An archive cleanup must keep its place when the file provider is
// unavailable. Drain the existing reservation before deleting the row.
async function erasePublication(service, collection, entry) {
    let job = await readPrivate(service, cleanup, slot(collection, entry.id, 'cleanup'));
    if (!job && entry.data.media?.length) job = await schedule(service, collection, entry, entry.data.media.length, day);
    if (job) {
        requireValue(job.data.collection === collection && job.data.id === entry.id, 409);
        if (!entry.data.removed) entry = await replace(service, collection, entry, { removed: true, archived: true });
        await collect(service, job);
    }
    await service.records.delete(collection, entry.id, { revision: entry.revision });
}

async function sweepMedia(service, cursor, now) {
    const page = await service.records.list(cleanup, { cursor });
    for (const job of page.records) {
        if (Number.isSafeInteger(job.data.expiresAt) && job.data.expiresAt <= now) await collect(service, job);
    }
    return page.nextCursor || undefined;
}

module.exports = { publish, download, removeWithMedia, erasePublication, sweepMedia };
