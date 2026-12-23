const express = require('express');
const { z } = require('zod');
const { limit } = require('../middleware/limits');
const { endpoint, requireValue, all, get, replace } = require('../records');
const { readPrivate } = require('../privateData');

const router = express.Router();
const collection = 'developer-ideas';
const state = {
    status: z.enum(['pending', 'approved', 'deferred', 'progress', 'implemented', 'rejected']),
    reference: z.string().max(180),
    version: z.string().max(48),
};
const timestamp = z.iso.datetime({ precision: 3 });
const transition = z.object({ ...state, at: timestamp }).strict();
const schema = z.object({
    id: z.uuid(), title: z.string().trim().min(1).max(160), description: z.string().max(6000),
    steps: z.string().max(4000), category: z.enum(['feature', 'improvement', 'bug', 'design', 'performance', 'other']),
    priority: z.enum(['none', 'low', 'normal', 'high']),
    ...state, created: timestamp, updated: timestamp, history: z.array(transition).min(1).max(200),
}).strict().refine(idea => {
    let at = idea.created;
    for (const step of idea.history) {
        if (at > step.at || step.at > idea.updated || (step.status === 'implemented'
            && (!step.reference.trim() || !step.version.trim()))) return false;
        at = step.at;
    }
    const last = idea.history.at(-1);
    return last.status === idea.status && last.reference === idea.reference && last.version === idea.version;
});

// The developer gesture grants no remote permissions. Ideas are private
// records scoped by the current provider grant, never the shared service key.
router.use(limit(150, 60_000, req => req.provider.principal.id));
router.get('/', endpoint(async req => {
    const rows = await all(req.provider.client, collection);
    return { data: rows.map(row => ({ idea: schema.parse(row.data), revision: row.revision })) };
}));

router.post('/save', endpoint(async req => {
    const { client } = req.provider;
    const idea = schema.parse(req.body.idea);
    const current = await readPrivate(client, collection, idea.id) || { id: idea.id, revision: 0 };
    requireValue(current.revision === req.body.revision, 409, 'Reload the private copy before making changes.');
    const saved = await replace(client, collection, current, idea);
    return { revision: saved.revision };
}));

router.post('/remove', endpoint(async req => {
    const { client } = req.provider;
    const entry = await get(client, collection, z.uuid().parse(req.body.id));
    requireValue(entry.revision === req.body.revision, 409);
    await client.records.delete(collection, entry.id, { revision: entry.revision });
}));

module.exports = router;
