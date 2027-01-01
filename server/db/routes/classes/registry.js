const express = require('express');
const { announce } = require('../../pushWorker');
const { createOnce } = require('../../classCreation');
const { listMaterials, webAddress, indexMaterial } = require('../../materialLinks');
const { z } = require('zod');
const { validateAudience, needsLiveAccess } = require('../../examAudience');
const { membership, itemAccess, present, children } = require('../../classAccess');
const { validateSlots } = require('./bookings');
const { standardPeriods } = require('../../timetable');
const { advance } = require('../../bookingPolicy');
const { memberName } = require('../../principals');
const { readPrivate } = require('../../privateData');
const {
    amend, all, create, ensure, replace, objectId, endpoint, requireValue, text, checkRevision, stamped,
} = require('../../records');

const router = express.Router();
const id = z.string().regex(/^[a-f0-9]{24}$/);
const title = z.string().trim().min(1).max(50);
const description = z.string().max(8000).default('');
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?Z?$/);
const day = z.iso.date();

const recipients = {
    priorityOnly: z.boolean().default(false), hidden: z.boolean().default(false),
    audience: z.array(id).max(300).default([]),
};

const definitions = {
    subjects: {
        key: 'subjectid', schema: z.object({
            name: title.max(30), maxgrade: z.number().positive().max(10000), gradeType: z.enum(['points', 'letter', 'percentage']),
            teacher: z.array(id).nonempty().optional(), allowOwnGrades: z.boolean().default(false),
        }),
    },
    homework: {
        key: 'homeworkid', schema: z.object({
            ...recipients, title, description, points: z.number().nonnegative().max(10000).nullish(),
            dueDate: z.string().max(40).refine(value => Number.isFinite(Date.parse(value.replace(' ', 'T')))),
        }),
    },
    lessons: {
        key: 'lessonid', schema: z.object({
            title, description, date: day, time: clock, room: z.string().max(80).optional(),
            ...recipients, isExam: z.boolean().default(false),
        }),
    },
    comunications: {
        key: 'comunicationid', schema: z.object({
            title, content: description, time: clock.optional(), date: day.optional(),
            urgency: z.enum(['low', 'medium', 'high']).default('low'),
            requiresConfirmation: z.boolean().default(false), confirmationType: z.enum(['message', 'accept']).default('accept'),
        }),
    },
    materials: {
        key: 'materialid', schema: z.object({
            title: z.string().trim().min(1).max(100), description, type: z.literal('link'), url: z.url({ protocol: /^https?$/ }).max(2048),
        }),
    },
};

function fieldsFor(kind, body, cls, member, previous = {}) {
    const data = definitions[kind].schema.parse({ ...previous, ...body });
    if (kind === 'subjects') {
        data.teacher = [...new Set(data.teacher || [member])];
        requireValue(data.teacher.every(user => cls.teachers.includes(user)), 400, 'Assign teachers from this class.');
    }
    if (kind === 'lessons' || kind === 'homework') {
        data.audience = validateAudience(data.audience, cls.students);
        requireValue(data.audience && !(data.priorityOnly && data.audience.length), 400, 'Choose one audience.');
        if (data.priorityOnly && !previous.priorityOnly) {
            requireValue(cls.priorityStudents?.some(user => cls.students.includes(user)), 400, 'Select priority students first.');
        }
    }
    if (kind === 'lessons') {
        data.teacher = previous.teacher || member;
        data.scheduled = data.isExam && (body.isScheduled === true || (body.isScheduled === undefined && !!previous.scheduled));
    }
    if (kind === 'comunications') data.sender = previous.sender || member;
    if (kind === 'materials') requireValue(webAddress(data.url));
    return data;
}

const dates = () => ({ addedAt: new Date().toISOString(), editedAt: Date.now() });

async function bookmark(req, classid) {
    if (req.provider.legacyBookmark) return req.provider.legacyBookmark(classid);
    await amend(req.provider.client, 'account', 'personal', data =>
        data.classes.includes(classid) ? null : { ...data, classes: [...data.classes, classid] });
}

router.post('/classes/add', endpoint(async req => {
    const { principal } = req.provider;
    requireValue(['teacher', 'admin'].includes(principal.data.role) && !req.user.parent, 403, 'Only teachers can create classes.');
    const { name, description, notes } = req.body;
    const items = Array.isArray(notes) ? notes : notes ? [notes] : [];
    const group = await createOnce(req, 'classes', {
        name: text(name, 30),
        notes: z.array(z.string().max(500)).max(30).parse(description ? [...items, description] : items),
    }, {
        teachers: [req.user.userinfo_id], students: [], material: [], files: [],
        subjects: [], lessons: [], homework: [], comunications: [],
        schedule: [1, 2, 3, 4, 5, 6, 0].map(day => ({ day, hours: [], ...dates() })),
    });
    requireValue(group.data.teachers.includes(req.user.userinfo_id), 403);
    await bookmark(req, group.id);
    return { data: group.id };
}));

router.post('/classes/get', endpoint(async req => {
    const { root, teacher } = await membership(req, req.body.classid);
    return { data: await present(req, root, 'classes', teacher) };
}));

// Keep priority designations out of ordinary class snapshots, including
// the teacher's offline cache. Store only membership, never a diagnosis.
router.post('/classes/priority/get', endpoint(async req => {
    const { root } = await membership(req, req.body.classid, true);
    const students = (root.data.priorityStudents || []).filter(user => root.data.students.includes(user));
    return { students, _revision: root.revision };
}));

router.post('/classes/priority/update', endpoint(async req => {
    const { root } = await membership(req, req.body.classid, true);
    requireValue(root.revision === req.body._revision, 409);
    const students = validateAudience(req.body.students, root.data.students);
    requireValue(students);
    const saved = await replace(req.provider.service, 'classes', root, {
        ...root.data, priorityStudents: students, editedAt: Date.now(),
    });
    return { students, _revision: saved.revision };
}));

const week = z.array(z.object({
    day: z.number().int().min(0).max(6),
    hours: z.array(z.object({ subjects: z.array(id).nonempty(), startTime: clock, endTime: clock })).max(40),
})).max(7);

function validateWeek(schedule, subjects) {
    const parsed = week.parse(schedule);
    requireValue(new Set(parsed.map(entry => entry.day)).size === parsed.length);
    for (const entry of parsed) {
        entry.hours.sort((a, b) => a.startTime.localeCompare(b.startTime));
        let previousEnd = '';
        for (const hour of entry.hours) {
            requireValue(hour.subjects.every(item => subjects.includes(item)), 400, 'Choose subjects from this class.');
            hour.subjects = [...new Set(hour.subjects)];
            // Weekly periods use local minutes, even for older HH:mm:ss rows.
            const start = hour.startTime.slice(0, 5);
            const end = hour.endTime.slice(0, 5);
            requireValue(start < end, 400, 'The end must be after the start.');
            requireValue(start >= previousEnd, 400, 'This period overlaps another one.');
            previousEnd = end;
        }
    }
    return parsed.map(entry => ({ ...entry, ...dates() }));
}

router.post('/classes/update', endpoint(async req => {
    const { root } = await membership(req, req.body.classid, true);
    const { service, principal } = req.provider;
    if (!checkRevision(root, req.body, principal.id)) return { revision: root.revision };
    const next = { ...root.data, ...stamped(root.data, req.body, principal.id) };
    if (req.body.name !== undefined) next.name = text(req.body.name, 30);
    if (req.body.notes !== undefined) next.notes = z.array(z.string().max(500)).max(30).parse(req.body.notes);
    if (req.body.standardPeriods !== undefined) next.standardPeriods = standardPeriods(req.body.standardPeriods);
    if (req.body.schedule !== undefined) {
        const subjects = await children(service, root, 'subjects');
        next.schedule = validateWeek(req.body.schedule, subjects.filter(item => !item.data.archived).map(item => item.id));
    }
    const saved = await replace(service, 'classes', root, next);
    return { data: await present(req, saved, 'classes', true), revision: saved.revision };
}));

router.post('/users/get', endpoint(async req => {
    const { root } = await membership(req, req.body.classid);
    requireValue([...root.data.teachers, ...root.data.students].includes(req.body.userid), 404);
    return { data: await memberName(req.provider.service, req.body.userid) };
}));

async function showPost(req, entry, teacher) {
    const { service } = req.provider;
    const data = await present(req, entry, 'comunications', teacher);
    data.sender = await memberName(service, data.sender);
    // Background class refresh needs only the post. Fetch other students'
    // replies solely for the teacher's live detail view.
    if (req.body.summary === true) return { ...data, responses: [] };
    const collection = 'responses-' + entry.id;
    const responses = teacher ? await all(service, collection)
        : [await readPrivate(service, collection, req.user.userinfo_id)].filter(Boolean);
    data.responses = await Promise.all(responses.map(async response => {
        const { submission, noticeRevision, ...fields } = response.data;
        return {
            ...fields, user: await memberName(service, fields.user),
            ...(noticeRevision && noticeRevision !== entry.revision && { previousVersion: true }),
        };
    }));
    return data;
}

async function replyToNotice(req, versioned) {
    const { item, teacher } = await itemAccess(req, 'comunications', req.body.comunicationid);
    requireValue(!teacher && !req.user.parent && item.data.requiresConfirmation, 403);
    const submission = versioned ? z.uuid().parse(req.body._mutation) : undefined;
    if (versioned) {
        requireValue(req.body._revision === item.revision, 409, 'Review the updated notice.', 'NOTICE_CHANGED');
    }
    const user = req.user.userinfo_id;
    const message = text(req.body.message, 300, true);
    if (item.data.confirmationType === 'message') requireValue(message && req.body.state !== true);
    else requireValue(typeof req.body.state === 'boolean' && !message);
    const state = req.body.state === true;
    const service = req.provider.service;
    const collection = 'responses-' + item.id;
    const response = {
        _id: objectId(), user, material: [], state, message, ...dates(), noticeRevision: item.revision,
    };
    if (!versioned) {
        await create(service, collection, user, response);
        return { data: user };
    }

    // One slot per member, shared with earlier clients. A lost receipt may
    // confirm only the same response to the same version of this notice.
    const { data } = await ensure(service, collection, user, () => ({ ...response, submission }));
    requireValue(data.submission === submission && data.noticeRevision === item.revision &&
        data.message === message && data.state === state, 409, 'This notice already has a response.');
    return { data: user, receipt: submission };
}

router.post('/classes/comunications/responses/add', endpoint(req => replyToNotice(req, false)));
// Old services must reject a queued response instead of ignoring its revision.
router.post('/classes/comunications/responses/submit', endpoint(req => replyToNotice(req, true)));

async function listItems(req, kind) {
    if (kind === 'materials') return listMaterials(req);
    const { classid, subjectid } = req.body;
    const { service } = req.provider;
    if (subjectid && ['lessons', 'homework'].includes(kind)) {
        const { item, teacher } = await itemAccess(req, 'subjects', subjectid);
        const subject = await present(req, item, 'subjects', teacher);
        return Promise.all(subject[kind].map(async id => {
            const access = await itemAccess(req, kind, id);
            requireValue(access.parent.id === subjectid, 404);
            return present(req, access.item, kind, access.teacher);
        }));
    }
    const { root, teacher } = await membership(req, classid);
    if (kind === 'comunications') {
        const posts = await children(service, root, kind);
        return Promise.all(posts.filter(post => !post.data.archived).map(post => showPost(req, post, teacher)));
    }
    const subjects = (await children(service, root, 'subjects')).filter(item => !item.data.archived);
    if (kind === 'subjects') {
        return Promise.all(subjects.map(item => present(req, item, kind, teacher)));
    }
    requireValue(kind === 'homework' || kind === 'lessons');
    return Promise.all(subjects.map(async ({ id: subjectid }) => ({
        subjectid, data: await listItems({ ...req, body: { subjectid } }, kind),
    })));
}

for (const [kind, definition] of Object.entries(definitions)) {
    const route = '/classes/' + kind;
    const relation = kind === 'materials' ? 'material' : kind;
    router.post(route + '/get', endpoint(async req => {
        const id = req.body[definition.key];
        if (!id) return { data: await listItems(req, kind) };
        const { item, teacher } = await itemAccess(req, kind, id);
        if (kind === 'materials') requireValue(webAddress(item.data.url), 404);
        const data = kind === 'comunications' ? await showPost(req, item, teacher) : await present(req, item, kind, teacher);
        const liveReplies = kind === 'comunications' && req.body.summary !== true;
        return { data, onlineOnly: liveReplies || needsLiveAccess(item.data) };
    }));

    router.post(route + '/add', endpoint(async req => {
        const { root } = await membership(req, req.body.classid, true);
        const { service } = req.provider;
        const subjectid = ['lessons', 'homework', 'materials'].includes(kind) ? req.body.subjectid : null;
        if (kind === 'lessons' || kind === 'homework') requireValue(subjectid);
        if (subjectid) {
            requireValue(root.data.subjects.includes(subjectid), 403);
            const { item } = await itemAccess(req, 'subjects', subjectid, true);
            requireValue(item.data.classid === root.id, 403);
        }
        const data = fieldsFor(kind, req.body, root.data, req.user.userinfo_id);
        let schedule;
        if (kind === 'lessons' && req.body.booking != null) {
            requireValue(data.scheduled);
            schedule = validateSlots(req.body.booking, data, root.data.students, root.data.priorityStudents);
            requireValue(schedule.dates.length && schedule.dates.every(slot => Date.parse(slot.day) > Date.now()));
        }

        // A student can only open a record once its parent links to it.
        // On retry, resume the same lesson and preserve every existing seat.
        const item = await createOnce(req, kind, { ...data, classid: root.id, subjectid: subjectid || null }, {
            material: [],
            ...(schedule && { schedule: objectId() }),
            ...(kind === 'subjects' && { homework: [], lessons: [] }),
            ...(kind === 'comunications' && { responses: [] }),
        }, schedule);
        if (schedule && item.data.schedule) {
            await ensure(service, 'schedules', item.id, () => advance({
                ...schedule, _id: item.data.schedule, classid: root.id, coordinator: req.user.userinfo_id, ...dates(),
            }, item.data, root.data));
        }

        if (kind === 'materials') await indexMaterial(service, item);

        let published = false;
        await amend(service, subjectid ? 'subjects' : 'classes', subjectid || root.id, parent => {
            requireValue(!parent.archived && (!subjectid || parent.classid === root.id), 403);
            published = !parent[relation].includes(item.id);
            if (!published) return null;
            return { ...parent, [relation]: [...parent[relation], item.id], editedAt: Date.now() };
        });
        if (published && !data.scheduled && !data.hidden) await announce(service, kind, item.id, root.id);
        return { data: item.id };
    }));

    router.post(route + '/update', endpoint(async req => {
        const id = req.body[definition.key];
        const { item, root } = await itemAccess(req, kind, id, true);
        const { service, principal } = req.provider;
        if (!checkRevision(item, req.body, principal.id)) return { revision: item.revision };
        const fields = fieldsFor(kind, req.body, root.data, req.user.userinfo_id, item.data);
        // A generic lesson edit cannot strand a live booking. Only the
        // schedule endpoint checks reservation state before detaching it.
        if (kind === 'lessons' && item.data.schedule) {
            requireValue(fields.scheduled, 409, 'Close the booking before changing the exam type.');
        }
        const saved = await replace(service, kind, item, {
            ...item.data, ...fields, ...stamped(item.data, req.body, principal.id),
        });
        return { data: await present(req, saved, kind, true), revision: saved.revision };
    }));
}

module.exports = { router, validateWeek, bookmark };
