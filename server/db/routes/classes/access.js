const express = require('express');
const crypto = require('node:crypto');
const { z } = require('zod');
const { memberName } = require('../../principals');
const { membership } = require('../../classAccess');
const { limit } = require('../../middleware/limits');
const { endpoint, get, create, amend, requireValue } = require('../../records');
const { bookmark } = require('./registry');

const router = express.Router();
router.use(limit(30, 60_000, req => req.user.userinfo_id));
const codeFor = req => z.string().regex(/^[A-F0-9]{4}(-[A-F0-9]{4}){2,3}$/i).parse(req.body.code).toUpperCase();

function validateInvitation(req, data) {
    requireValue(data.for === 'class' && data.maxUsage !== 0
        && new Date(data.addedAt).getTime() + 2678400000 > Date.now(), 404, 'This invitation has expired.');
    if (data.joinAs === 'teacher') {
        requireValue(['teacher', 'admin'].includes(req.provider.principal.data.role), 403, 'Teacher approval is required.');
    }
    requireValue(data.reserved.includes(req.user.userinfo_id) || data.maxUsage === -1 || data.used < data.maxUsage,
        409, 'This invitation has been used.');
}

router.post('/add', endpoint(async req => {
    const input = z.object({
        targetid: z.string(), for: z.literal('class'), joinAs: z.enum(['student', 'teacher']),
        maxUsage: z.number().int().min(-1).max(1000).refine(value => value !== 0),
    }).parse(req.body);
    await membership(req, input.targetid, true);
    const code = crypto.randomBytes(6).toString('hex').toUpperCase().match(/.{4}/g).join('-');
    await create(req.provider.service, 'invitations', code, {
        ...input, code, author: req.user.userinfo_id, used: 0, reserved: [], addedAt: new Date().toISOString(),
    });
    return { data: code };
}));

router.post('/get', endpoint(async req => {
    const { service } = req.provider;
    const { data } = await get(service, 'invitations', codeFor(req));
    validateInvitation(req, data);
    const cls = await get(service, 'classes', data.targetid);
    requireValue(!cls.data.archived && cls.data.teachers.includes(data.author), 404);
    const author = await memberName(service, data.author);
    return { data: {
        _id: cls.id, for: 'class', joinAs: data.joinAs, name: cls.data.name, notes: cls.data.notes,
        teachers: [author], author, students: cls.data.students.length,
    } };
}));

router.post('/update', endpoint(async req => {
    const { service } = req.provider;
    const member = req.user.userinfo_id;
    const invite = await amend(service, 'invitations', codeFor(req), async data => {
        validateInvitation(req, data);
        if (data.reserved.includes(member)) return null;
        const { data: group } = await get(service, 'classes', data.targetid);
        requireValue(!group.archived && group.teachers.includes(data.author), 403);
        requireValue(!group.teachers.includes(member) && !group.students.includes(member), 409, 'Already in this class.');
        return { ...data, used: data.used + 1, reserved: [...data.reserved, member] };
    });
    const field = invite.data.joinAs === 'teacher' ? 'teachers' : 'students';
    const target = invite.data.targetid;
    if (req.provider.legacyMember) await req.provider.legacyMember();
    await amend(service, 'classes', target, cls => {
        requireValue(!cls.archived && cls.teachers.includes(invite.data.author), 403);
        if (cls[field].includes(member)) return null;
        requireValue(!cls.students.includes(member) && !cls.teachers.includes(member), 409, 'Already in this class.');
        return { ...cls, [field]: [...cls[field], member], editedAt: Date.now() };
    });
    await bookmark(req, target);
    return { data: { classid: target } };
}));

router.post('/delete', endpoint(async req => {
    await amend(req.provider.service, 'invitations', codeFor(req), data => {
        requireValue(data.author === req.user.userinfo_id, 403);
        return { ...data, maxUsage: 0 };
    });
}));

module.exports = router;
