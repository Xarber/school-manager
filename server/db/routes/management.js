const express = require('express');
const crypto = require('node:crypto');
const { z } = require('zod');
const { limit } = require('../middleware/limits');
const { isOperator } = require('./hosting');
const { assignments, grantFor, assignTheme } = require('../themeAssignments');
const { administrator } = require('../schoolAccess');
const erasure = require('../erasure');
const { memberName } = require('../principals');
const { endpoint, requireValue, text, get, create, replace, all } = require('../records');

const router = express.Router();
router.use(limit(50, 60_000, req => req.provider.principal.id));

router.get('/teacher', endpoint(async req => {
    const { role, teacherRequest } = req.provider.principal.data;
    return { role, ...(isOperator(req) && { operator: true }), request: teacherRequest ? { status: teacherRequest.status, createdAt: teacherRequest.createdAt } : null };
}));

router.post('/teacher', limit(3, 60 * 60_000, req => req.provider.principal.id), endpoint(async req => {
    const { principal, service } = req.provider;
    requireValue(principal.data.role === 'student' && principal.data.teacherRequest?.status !== 'pending', 409);
    const teacherRequest = { status: 'pending', createdAt: Date.now(), reason: text(req.body.reason, 500) };
    await replace(service, 'principals', principal, { ...principal.data, teacherRequest });
}));

router.post('/feedback', limit(6, 60 * 60_000, req => req.provider.principal.id), endpoint(async req => {
    const id = crypto.randomUUID();
    const category = z.enum(['problem', 'feature', 'comment']).parse(req.body.category);
    await create(req.provider.service, 'feedback', id, {
        id, category, text: text(req.body.text, 2000), status: 'new', createdAt: Date.now(),
    });
    return { id };
}));

const types = z.enum(['accounts', 'requests', 'schools', 'classes', 'feedback']);
const collection = kind => ['accounts', 'requests'].includes(kind) ? 'principals' : kind;

// Directory searches return only administrative metadata. Opening a
// class still requires a separate, current roster entry.
router.post('/directory', endpoint(async req => {
    administrator(req);
    const { service } = req.provider;
    const kind = types.parse(req.body.kind);
    const query = text(req.body.query, 100, true).toLowerCase();
    const records = await all(service, collection(kind));
    const themes = kind === 'accounts' ? await assignments(service) : null;
    const data = [];
    for (const item of records) {
        const record = item.data;
        let entry;
        if (kind === 'accounts' || kind === 'requests') {
            if (!record.ready || (kind === 'requests' && record.teacherRequest?.status !== 'pending')) continue;
            const member = await memberName(service, record.userInfoId);
            entry = { name: member.username, role: record.role, disabled: record.disabled,
                ...(themes && { assignedTheme: grantFor(themes, item.id)?.name || null, themeRevision: themes.revision }),
                ...(kind === 'requests' ? { detail: record.teacherRequest.reason } : {}) };
        } else if (kind === 'feedback') {
            entry = { name: record.category, detail: record.text, resolved: record.status === 'resolved' };
        } else {
            if (record.erased) continue;
            entry = { name: record.name, archived: Boolean(record.archived) };
            if (record.erasure) entry.erasing = true;
            if (record.archived && process.env.MANAGED_ERASURE === 'true') entry.canErase = true;
            if (kind === 'schools') entry.detail = record.domain;
        }
        if (!query || [entry.name, entry.detail, item.id].some(value => value?.toLowerCase().includes(query))) {
            data.push({ ...entry, id: item.id, revision: item.revision });
        }
    }
    return { data };
}));

router.post('/theme', endpoint(assignTheme));

const erase = handler => endpoint(req => {
    requireValue(process.env.MANAGED_ERASURE === 'true', 403);
    return handler(req);
});
router.post('/erase/review', limit(6, 60_000, req => req.provider.principal.id), erase(erasure.review));
router.post('/erase/begin', limit(4, 60_000, req => req.provider.principal.id), erase(erasure.begin));
router.post('/erase/continue', erase(erasure.advance));

router.post('/action', endpoint(async req => {
    administrator(req);
    const { principal, service } = req.provider;
    const kind = types.parse(req.body.kind);
    const bucket = collection(kind);
    const record = await get(service, bucket, req.body.id);
    requireValue(record.revision === req.body.revision, 409);
    const data = record.data;
    const action = req.body.action;
    if (kind === 'requests') {
        requireValue(['approve', 'reject'].includes(action) && data.teacherRequest?.status === 'pending'
            && data.role === 'student' && !data.disabled && principal.id !== record.id, 403);
        data.teacherRequest = { status: action === 'approve' ? 'approved' : 'rejected',
            createdAt: data.teacherRequest.createdAt, reviewedAt: Date.now() };
        if (action === 'approve') data.role = 'teacher';
    } else if (kind === 'accounts') {
        requireValue(data.role !== 'admin' && record.id !== principal.id, 403);
        data.disabled = z.enum(['disable', 'enable']).parse(action) === 'disable';
        // Never revive previously issued sessions when unblocking an account.
        if (data.disabled) data.sessionsRevokedAt = Date.now();
    } else if (kind === 'feedback') {
        data.status = z.enum(['resolve', 'reopen']).parse(action) === 'resolve' ? 'resolved' : 'new';
    } else {
        requireValue(!data.erasure && !data.erased, 409);
        data.archived = z.enum(['archive', 'restore']).parse(action) === 'archive';
    }
    const change = { actor: principal.id, action, at: Date.now() };
    await replace(service, bucket, record, { ...data, administration: change });
}));

module.exports = router;
