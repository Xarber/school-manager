const express = require('express');
const { z } = require('zod');
const { limit } = require('../middleware/limits');
const { endpoint, requireValue, replace } = require('../records');
const { readPrivate } = require('../privateData');
const { administrator } = require('../schoolAccess');

const router = express.Router();
const policy = z.object({
    pausePublishing: z.boolean(),
    pauseEnrollment: z.boolean(),
    pauseUploads: z.boolean(),
}).strict();
const defaults = { pausePublishing: false, pauseEnrollment: false, pauseUploads: false };

function serverChallenge(req, res) {
    const host = req.app.locals.hosting;
    if (!host) return res.sendStatus(404);
    const nonce = req.query.nonce;
    if (typeof nonce !== 'string' || !/^[a-f0-9]{64}$/.test(nonce)) return res.sendStatus(400);
    res.json(host.challenge(nonce));
}

async function currentPolicy(service) {
    const entry = await readPrivate(service, 'host-settings', 'policy');
    return entry || { id: 'policy', revision: 0, data: { policy: defaults } };
}

// Checking policy on the server also covers mobile clients and old clients
// that do not know about the desktop controls. Do not pause session recovery.
async function enforcePolicy(req, res, next) {
    if (!req.app.locals.hosting || req.method === 'GET') return next();
    const path = req.path.toLowerCase().replace(/\/+$/, '');
    const enrollment = /^\/(?:invitation\/(?:add|update)|schools\/(?:email|verify-email|verification-code|join))$/.test(path);
    const upload = path === '/resources/file' || (path === '/chat/publish' && req.is('multipart/form-data'));
    const publishing = /^\/(classes|resources|schools|chat)\//.test(path)
        && !/\/(get|list|read|history|text|members|events|directory|threads|messages|attachment)$/.test(path);
    if (!enrollment && !upload && !publishing) return next();
    const { data } = await currentPolicy(req.provider.service);
    const state = policy.parse(data.policy);
    if ((enrollment && state.pauseEnrollment) || (upload && state.pauseUploads)
        || (publishing && !enrollment && state.pausePublishing)) {
        return res.status(503).json({ code: 'MAINTENANCE', error: 'The server operator has temporarily paused this action.' });
    }
    next();
}

function isOperator(req) {
    const allowed = (process.env.SCHOOL_OPERATOR_SUBJECTS || '').split(',').map(subject => subject.trim()).filter(Boolean);
    return Boolean(req.app.locals.hosting && !req.user.parent && req.provider.principal.data.role === 'admin'
        && allowed.includes(req.provider.subject));
}

function operator(req) {
    administrator(req);
    requireValue(req.app.locals.hosting, 404);
    requireValue(isOperator(req), 403, 'Server operator access required.');
    return req.app.locals.hosting;
}

router.get('/status', endpoint(async req => {
    const host = operator(req);
    const { revision, data } = await currentPolicy(req.provider.service);
    return {
        identity: host.identity, code: host.code, revision, policy: data.policy, changedAt: data.changedAt,
        uptime: Math.floor(process.uptime()), uploadsConfigured: process.env.ALLOW_UPLOADS === 'true',
        legacy: Boolean(process.env.MONGODB_URI), metrics: req.app.locals.metrics.snapshot(),
    };
}));

router.post('/policy', limit(10, 60_000, req => req.provider.principal.id), endpoint(async (req, res) => {
    operator(req);
    const { service, principal } = req.provider;
    const options = policy.parse(req.body.policy);
    const current = await currentPolicy(service);
    requireValue(current.revision === req.body.revision, 409, 'Reload the current server settings.');
    const saved = await replace(service, 'host-settings', current, {
        policy: options, changedAt: Date.now(), changedBy: principal.id,
    });
    console.info(JSON.stringify({ operation: 'host.policy', service: 'school-manager', level: 'info',
        time: new Date().toISOString(), requestId: res.get('X-Request-ID'), revision: saved.revision }));
    return { revision: saved.revision };
}));

module.exports = { router, serverChallenge, enforcePolicy, isOperator };
