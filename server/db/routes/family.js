const crypto = require('node:crypto');
const express = require('express');
const { z } = require('zod');
const { limit } = require('../middleware/limits');
const { hash } = require('../xcenter');
const { memberName } = require('../principals');
const { readPrivate } = require('../privateData');
const { visibleGrades, visibleAttendance } = require('./classes/register');
const { endpoint, requireValue, create, ensure, get, all, replace } = require('../records');

const router = express.Router();
const index = id => 'family-' + id;
const self = req => req.provider.principal.id;
router.use(limit(30, 60_000, self));

// The QR or invitation proves receipt only. The student must still
// approve the named adult and choose the classes they want to share.
router.post('/invite', endpoint(async req => {
    requireValue(req.provider.principal.data.role === 'student', 403);
    const code = crypto.randomBytes(12).toString('hex').toUpperCase();
    await create(req.provider.service, 'family-invites', hash(code), {
        student: self(req), expiresAt: Date.now() + 600_000,
    });
    return { code, expiresIn: 600 };
}));

router.post('/request', endpoint(async req => {
    const { service } = req.provider;
    const code = z.string().regex(/^[A-Fa-f0-9]{24}$/).parse(req.body.code);
    const invite = await get(service, 'family-invites', hash(code.toUpperCase()));
    const guardian = self(req);
    const { student, expiresAt, claimed } = invite.data;
    const account = await get(service, 'principals', student);
    requireValue(!account.data.disabled && account.data.role === 'student' && guardian !== student, 403);
    requireValue(expiresAt > Date.now() && (!claimed || claimed === guardian), 403, 'Request a fresh family code.');
    if (!claimed) await replace(service, 'family-invites', invite, { ...invite.data, claimed: guardian });

    // A retry can repair either index. Entries grant no access by themselves.
    const id = invite.id;
    await ensure(service, 'family-links', id, () => ({
        student, guardian, status: 'pending', classes: [], createdAt: Date.now(),
    }));
    for (const actor of [guardian, student]) await ensure(service, index(actor), id, () => ({ id }));
    return { id };
}));

async function schoolGroups(service, student, ids) {
    const allowed = [];
    for (const id of ids) {
        const item = await readPrivate(service, 'classes', id);
        if (!item || item.data.archived || !item.data.students.includes(student)) continue;
        allowed.push({ id, name: item.data.name });
    }
    return allowed;
}

router.post('/list', endpoint(async req => {
    const { service, client } = req.provider;
    const records = await all(service, index(self(req)));
    const links = [];
    for (const entry of records) {
        const { data, revision } = await get(service, 'family-links', entry.id);
        const owner = data.student === self(req);
        if (data.status === 'revoked' || (!owner && data.guardian !== self(req))) continue;
        const other = await get(service, 'principals', owner ? data.guardian : data.student);
        const name = await memberName(service, other.data.userInfoId);
        links.push({ id: entry.id, revision, owner, name, classes: data.classes, status: data.status });
    }
    const personal = await get(client, 'account', 'personal');
    const classes = await schoolGroups(service, req.user.userinfo_id, personal.data.classes);
    return { links, classes };
}));

router.post('/update', endpoint(async req => {
    const { service, client } = req.provider;
    const link = await get(service, 'family-links', req.body.id);
    const { data } = link;
    const owner = data.student === self(req);
    requireValue(owner || data.guardian === self(req), 403);
    requireValue(link.revision === req.body.revision && data.status !== 'revoked', 409);
    const status = z.enum(['approved', 'revoked']).parse(req.body.status);
    let classes = [];
    if (status === 'approved') {
        requireValue(owner && req.provider.principal.data.role === 'student', 403);
        classes = [...new Set(z.array(z.string().regex(/^[a-f0-9]{24}$/)).min(1).max(50).parse(req.body.classes))];
        const personal = await get(client, 'account', 'personal');
        requireValue(classes.every(id => personal.data.classes.includes(id)), 403);
        const current = await schoolGroups(service, req.user.userinfo_id, classes);
        requireValue(current.length === classes.length, 403, 'Choose current classes.');
    }
    await replace(service, 'family-links', link, { ...data, status, classes, updatedAt: Date.now() });
}));

router.post('/report', endpoint(async req => {
    const { service } = req.provider;
    const { data } = await get(service, 'family-links', req.body.id);
    requireValue(data.guardian === self(req) && data.status === 'approved', 403, 'Student approval required.');
    const student = await get(service, 'principals', data.student);
    requireValue(!student.data.disabled && student.data.role === 'student', 403);
    const member = student.data.userInfoId;
    const groups = await schoolGroups(service, member, data.classes);
    const reports = await Promise.all(groups.map(async group => {
        const grades = await visibleGrades(service, group.id, member);
        const attendance = await visibleAttendance(service, group.id, member);
        // Keep classmate, teacher and internal account identifiers private.
        return { ...group, grades: grades.map(({ title, grade, maximum, type, addedAt }) =>
            ({ title, grade, maximum, type, addedAt })), attendance };
    }));
    return { data: reports };
}));

module.exports = router;
