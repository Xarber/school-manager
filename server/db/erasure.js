// SPDX-License-Identifier: AGPL-3.0-only
const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const { administrator } = require('./schoolAccess');
const { create, get, identifier, replace, requireValue } = require('./records');
const { readPrivate } = require('./privateData');
const { erasePublication } = require('./chatMedia');
const { removeResource } = require('./resourceFiles');
const { hash } = require('./xcenter');

const approvals = 'erase-approvals';
const batchSize = 12;

// The client names a directory entry, never a collection of children.
// Search shared tables by their authoritative owner. A stale parent list
// must neither hide an orphan nor select a different class's records.
function sources(kind, id) {
    const scoped = (prefix, type) => ({ bucket: prefix + id, type });
    if (kind === 'schools') return [
        scoped('school-chat-', 'post'), scoped('events-', 'post'),
        scoped('documents-', 'resource'), scoped('school-people-'),
        { bucket: 'school-verifications', belongs: data => data.school === id },
        { bucket: 'school-badges', belongs: data => data.school === id },
        { bucket: 'school-transfers', belongs: data => data.schoolId === id },
        { bucket: 'school-memberships', belongs: data => data.schoolId === id },
        { bucket: 'school-challenges', belongs: data => data.schoolId === id },
    ];

    return [
        scoped('class-chat-', 'post'), scoped('class-posts-', 'post'),
        scoped('resources-', 'resource'), scoped('grades-'), scoped('attendance-'),
        { bucket: 'invitations', belongs: data => data.for === 'class' && data.targetid === id },
        { bucket: 'family-links', type: 'unlink', belongs: data => Array.isArray(data.classes) && data.classes.includes(id) },
        ...['schedules', 'comunications', 'lessons', 'homework', 'materials', 'subjects']
            .map(bucket => ({ bucket, belongs: data => data.classid === id })),
        { bucket: 'legacy-classes', belongs: (_, key) => key === id },
    ];
}

async function* entries(service, bucket) {
    const seen = new Set();
    let cursor;
    do {
        const page = await service.records.list(bucket, { cursor });
        yield* page.records;
        cursor = page.nextCursor;
        requireValue(!cursor || !seen.has(cursor), 503);
        seen.add(cursor);
    } while (cursor);
}

async function* inventory(service, kind, id, start = 0) {
    for (const [stage, source] of sources(kind, id).entries()) {
        if (stage < start) continue;
        const { bucket, type, belongs } = source;
        for await (const item of entries(service, bucket)) {
            if (belongs && !belongs(item.data, item.id)) continue;
            // Delete responses first. A retry can still find the parent.
            if (bucket === 'comunications') {
                const replies = 'responses-' + identifier(item.id);
                for await (const reply of entries(service, replies)) yield { stage, bucket: replies, item: reply };
            }
            yield { stage, bucket, item, type };
        }
    }
}

async function target(req) {
    administrator(req);
    const { principal, service } = req.provider;
    const kind = z.enum(['classes', 'schools']).parse(req.body.kind);
    const id = identifier(req.body.id);
    requireValue(kind === 'classes' ? /^[a-f0-9]{24}$/.test(id) : /^[a-f0-9]{64}$/.test(id));
    const record = await get(service, kind, id);
    requireValue(record.data.archived === true && !record.data.erased && record.revision === req.body.revision, 409);
    return { kind, id, service, record, actor: principal.id };
}

async function review(req) {
    const { service, record, kind, id, actor } = await target(req);
    requireValue(!record.data.erasure && record.data.name, 409);
    let records = 0;
    let files = 0;
    for await (const { item, type } of inventory(service, kind, id)) {
        records++;
        if (type === 'resource' && item.data.type === 'file') files++;
        if (type === 'post') files += item.data.media?.length || 0;
    }
    const token = randomUUID();
    await create(service, approvals, hash(token), {
        kind, id, actor, revision: record.revision, expiresAt: Date.now() + 5 * 60_000,
    });
    return { records, files, token };
}

async function begin(req) {
    const { service, record, kind, id, actor } = await target(req);
    requireValue(!record.data.erasure && record.data.name && req.body.name === record.data.name, 409);
    const token = z.uuid().parse(req.body.token);
    const intent = await readPrivate(service, approvals, hash(token));
    const check = intent?.data;
    requireValue(check && check.expiresAt > Date.now() && check.kind === kind && check.id === id &&
        check.actor === actor && check.revision === record.revision, 409);
    const erasure = { startedAt: Date.now(), actor, stage: 0, processed: 0 };
    // Compete with restore using the same revision. Nothing is deleted
    // before this write. A lost receipt leaves a visible resumable job.
    const locked = await replace(service, kind, record, { ...record.data, erasure });
    return { revision: locked.revision, processed: 0, complete: false };
}

async function eraseItem(service, id, { bucket, type, item }) {
    if (type === 'post') return erasePublication(service, bucket, item);
    if (type === 'resource') {
        return removeResource(service, bucket, item, item.data.previousRevision ?? item.revision);
    }
    if (type === 'unlink') {
        return replace(service, bucket, item, { ...item.data, classes: item.data.classes.filter(value => value !== id) });
    }
    await service.records.delete(bucket, item.id, { revision: item.revision });
}

async function advance(req) {
    const { service, kind, record, id } = await target(req);
    const job = record.data.erasure;
    requireValue(job, 409);

    // Never use a page cursor after deleting from that page. Start the
    // next batch at the same table and finish with an independent sweep.
    const batch = [];
    for await (const task of inventory(service, kind, id, job.stage)) {
        batch.push(task);
        if (batch.length === batchSize) break;
    }
    if (batch.length) {
        for (const task of batch) await eraseItem(service, id, task);
        const stage = batch.length === batchSize ? batch.at(-1).stage : 0;
        const erasure = { ...job, stage, processed: job.processed + batch.length };
        const next = await replace(service, kind, record, { ...record.data, erasure });
        return { revision: next.revision, processed: erasure.processed, complete: false };
    }
    if (job.stage) {
        const next = await replace(service, kind, record, { ...record.data, erasure: { ...job, stage: 0 } });
        return { revision: next.revision, processed: job.processed, complete: false };
    }

    // Retire the stable ID. A replayed creation or old Mongo import
    // must not silently bring an erased class back to life.
    const retired = kind === 'classes' ? { students: [], teachers: [] } : { administrators: [] };
    await replace(service, kind, record, {
        ...retired, archived: true, erased: true,
        administration: { actor: job.actor, action: 'erase', at: Date.now() },
    });
    return { complete: true, processed: job.processed };
}

module.exports = { review, begin, advance };
