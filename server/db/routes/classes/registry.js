const express = require('express');
const { announce } = require('../../pushWorker');
const { z } = require('zod');
const { validateAudience, needsLiveAccess } = require('../../examAudience');
const { membership, itemAccess, present } = require('../../classAccess');
const { validateSlots } = require('./bookings');
const { advance } = require('../../bookingPolicy');
const { memberName } = require('../../principals');
const { readPrivate } = require('../../privateData');
const {
    amend, all, get, create, replace, objectId, endpoint, requireValue, text, checkRevision, stamped,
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
            title, description, type: z.literal('link'), url: z.url({ protocol: /^https?$/ }).max(2048),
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
    if (kind === 'materials') {
        const url = new URL(data.url);
        requireValue(!url.username && !url.password);
    }
    return data;
}

const dates = () => ({ addedAt: new Date().toISOString(), editedAt: Date.now() });

async function bookmark(req, classid) {
    await amend(req.provider.client, 'account', 'personal', data =>
        data.classes.includes(classid) ? null : { ...data, classes: [...data.classes, classid] });
}

router.post('/classes/add', endpoint(async req => {
    const { principal, service } = req.provider;
    requireValue(['teacher', 'admin'].includes(principal.data.role) && !req.user.parent, 403, 'Only teachers can create classes.');
    const { name, description, notes } = req.body;
    const items = Array.isArray(notes) ? notes : notes ? [notes] : [];
    const _id = objectId();
    const data = {
        _id, name: text(name, 30), notes: z.array(z.string().max(500)).max(30).parse(description ? [...items, description] : items),
        teachers: [req.user.userinfo_id], students: [], material: [], files: [],
        subjects: [], lessons: [], homework: [], comunications: [],
        schedule: [1, 2, 3, 4, 5, 6, 0].map(day => ({ day, hours: [], ...dates() })), ...dates(),
    };
    await create(service, 'classes', _id, data);
    await bookmark(req, _id);
    return { data: _id };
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
    if (req.body.schedule !== undefined) next.schedule = validateWeek(req.body.schedule, root.data.subjects);
    const saved = await replace(service, 'classes', root, next);
    return { data: await present(req, saved, 'classes', true), revision: saved.revision };
}));

router.post('/classes/delete', endpoint(async req => {
    const { root } = await membership(req, req.body.classid, true);
    await replace(req.provider.service, 'classes', root, { ...root.data, archived: true, editedAt: Date.now() });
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
    data.responses = await Promise.all(responses.map(async response => ({
        ...response.data, user: await memberName(service, response.data.user),
    })));
    return data;
}

router.post('/classes/comunications/responses/add', endpoint(async req => {
    const { item, teacher } = await itemAccess(req, 'comunications', req.body.comunicationid);
    requireValue(!teacher && item.data.requiresConfirmation, 403);
    const user = req.user.userinfo_id;
    const message = text(req.body.message, 300, true);
    if (item.data.confirmationType === 'message') requireValue(message && req.body.state !== true);
    else requireValue(typeof req.body.state === 'boolean' && !message);
    await create(req.provider.service, 'responses-' + item.id, user, {
        _id: objectId(), user, material: [], state: req.body.state === true, message, ...dates(),
    });
    return { data: user };
}));

async function listItems(req, kind) {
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
        return Promise.all(root.data.comunications.map(async id => showPost(req, await get(service, kind, id), teacher)));
    }
    if (kind === 'subjects') {
        return Promise.all(root.data.subjects.map(async id => present(req, await get(service, kind, id), kind, teacher)));
    }
    requireValue(kind === 'homework' || kind === 'lessons');
    return Promise.all(root.data.subjects.map(async subjectid => ({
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
        const data = kind === 'comunications' ? await showPost(req, item, teacher) : await present(req, item, kind, teacher);
        const liveReplies = kind === 'comunications' && req.body.summary !== true;
        return { data, onlineOnly: liveReplies || needsLiveAccess(item.data) };
    }));

    router.post(route + '/add', endpoint(async req => {
        const { root } = await membership(req, req.body.classid, true);
        const { service } = req.provider;
        const subjectid = ['lessons', 'homework', 'materials'].includes(kind) ? req.body.subjectid : null;
        if (kind === 'lessons' || kind === 'homework') requireValue(subjectid);
        if (subjectid) requireValue(root.data.subjects.includes(subjectid), 403);
        const data = fieldsFor(kind, req.body, root.data, req.user.userinfo_id);
        const _id = objectId();
        // Publish the subject link last. No student can reach half of a
        // new booking if preparing the dates fails.
        if (kind === 'lessons' && req.body.booking != null) {
            requireValue(data.scheduled);
            const schedule = validateSlots(req.body.booking, data, root.data.students, root.data.priorityStudents);
            requireValue(schedule.dates.length && schedule.dates.every(slot => Date.parse(slot.day) > Date.now()));
            data.schedule = objectId();
            const record = advance({
                ...schedule, _id: data.schedule, classid: root.id, coordinator: req.user.userinfo_id, ...dates(),
            }, data, root.data);
            await create(service, 'schedules', _id, record);
        }
        await create(service, kind, _id, {
            _id, ...data, classid: root.id, subjectid: subjectid || null, material: [], ...dates(),
            ...(kind === 'subjects' ? { homework: [], lessons: [] } : {}),
            ...(kind === 'comunications' ? { responses: [] } : {}),
        });
        await amend(service, subjectid ? 'subjects' : 'classes', subjectid || root.id, parent => {
            requireValue(!parent.archived && (!subjectid || parent.classid === root.id), 403);
            return { ...parent, [relation]: [...parent[relation], _id], editedAt: Date.now() };
        });
        if (!data.scheduled && !data.hidden) await announce(service, kind, _id, root.id);
        return { data: _id };
    }));

    router.post(route + '/update', endpoint(async req => {
        const { item, root } = await itemAccess(req, kind, req.body[definition.key], true);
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

    router.post(route + '/delete', endpoint(async req => {
        const { item, parent } = await itemAccess(req, kind, req.body[definition.key], true);
        const { service } = req.provider;
        if (kind === 'lessons') requireValue(!item.data.schedule, 409, 'Close the booking first.');
        if (kind === 'subjects') {
            requireValue(!item.data.homework?.length && !item.data.lessons?.length && !item.data.material?.length
                && !parent.data.schedule?.some(day => day.hours.some(hour => hour.subjects.includes(item.id))),
                409, 'This subject is still in use.');
        }
        await replace(service, item.data.subjectid ? 'subjects' : 'classes', parent, {
            ...parent.data, [relation]: parent.data[relation].filter(id => id !== item.id), editedAt: Date.now(),
        });
    }));
}

module.exports = { router, validateWeek, bookmark };
