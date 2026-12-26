// SPDX-License-Identifier: AGPL-3.0-only
const { z } = require('zod');
const { hash } = require('./xcenter');
const { create, ensure, objectId, requireValue } = require('./records');

// A single submission can require writes to several X-Center collections.
// Keep the original creation fingerprint through later edits, so a response
// lost in transit never reverts newer work. Older clients still get fresh IDs.
async function createOnce(req, kind, fields, initial, booking) {
    const { principal, service } = req.provider;
    const mutation = z.uuid().optional().parse(req.body._mutation);
    const start = () => ({ ...fields, ...initial, addedAt: new Date().toISOString(), editedAt: Date.now() });
    if (!mutation) {
        const _id = objectId();
        return create(service, kind, _id, { _id, ...start() });
    }

    // Keep 24-character IDs compatible with existing class links. Hash
    // validated fields only. Generated times and IDs change between calls.
    const scope = [principal.id, kind, mutation];
    const _id = hash(JSON.stringify(scope)).slice(0, 24);
    const createdWith = hash(JSON.stringify([scope, fields, booking]));
    const record = await ensure(service, kind, _id, () => ({ _id, createdWith, ...start() }));
    requireValue(!record.data.archived && record.data.createdWith === createdWith, 409,
        'This submission has changed. Check the original before saving again.');
    return record;
}

module.exports = { createOnce };
