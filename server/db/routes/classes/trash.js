// SPDX-License-Identifier: AGPL-3.0-only
const express = require('express');
const { membership, itemAccess, children } = require('../../classAccess');
const { readPrivate } = require('../../privateData');
const { all, endpoint, get, replace, requireValue, identifier } = require('../../records');

const router = express.Router();
const relations = {
    subjects: 'subjectid', homework: 'homeworkid', lessons: 'lessonid',
    comunications: 'comunicationid', materials: 'materialid',
};

function checkCurrent(record, body) {
    requireValue(record.revision === body._revision, 409, 'Reload this record before making changes.', 'STALE_RECORD');
}

function summary(kind, item) {
    return {
        kind, id: item.id, name: item.data.name || item.data.title,
        subjectid: item.data.subjectid || undefined, _revision: item.revision, removedAt: item.data.removedAt,
    };
}

// Keep the membership and the complete register together. A school
// administrator's suspension can never be undone from a teacher's trash.
function canRecover(req, root) {
    return !req.user.parent && root.data.archived && root.data.removedAt
        && root.data.administration?.action !== 'archive'
        && root.data.teachers.includes(req.user.userinfo_id);
}

router.post('/delete', endpoint(async req => {
    const { root } = await membership(req, req.body.classid, true);
    checkCurrent(root, req.body);
    const now = Date.now();
    await replace(req.provider.service, 'classes', root, {
        ...root.data, archived: true, removedAt: now, editedAt: now,
    });
}));

router.post('/restore', endpoint(async req => {
    const { service } = req.provider;
    const root = await get(service, 'classes', req.body.classid);
    requireValue(canRecover(req, root), 403);
    checkCurrent(root, req.body);
    await replace(service, 'classes', root, {
        ...root.data, archived: false, removedAt: null, editedAt: Date.now(),
    });
}));

async function checkDeparture(service, root, member, teacher) {
    if (teacher) requireValue(root.data.teachers.length > 1, 409, 'Invite another teacher first.', 'LAST_TEACHER');
    const subjects = (await children(service, root, 'subjects')).filter(subject => !subject.data.archived);
    if (teacher) {
        requireValue(!subjects.some(subject => subject.data.teacher?.includes(member)),
            409, 'Reassign your subjects first.', 'ASSIGNED_TEACHER');
        return;
    }
    // Migrated classes can have exams attached directly to the class.
    for (const parent of [root, ...subjects]) {
        for (const lesson of await children(service, parent, 'lessons')) {
            if (lesson.data.archived || !lesson.data.schedule) continue;
            const booking = await get(service, 'schedules', lesson.id);
            requireValue(booking.data.archived || !booking.data.dates.some(slot =>
                Date.parse(slot.day) > Date.now() && slot.students.includes(member)),
            409, 'Cancel upcoming reservations before leaving.', 'RESERVED_SEAT');
        }
    }
}

router.post('/leave', endpoint(async req => {
    const { root, teacher } = await membership(req, req.body.classid);
    checkCurrent(root, req.body);
    const member = req.user.userinfo_id;
    await checkDeparture(req.provider.service, root, member, teacher);
    const others = id => id !== member;
    await replace(req.provider.service, 'classes', root, {
        ...root.data, teachers: root.data.teachers.filter(others), students: root.data.students.filter(others),
        priorityStudents: (root.data.priorityStudents || []).filter(others), editedAt: Date.now(),
    });
}));

// List only records reachable through the requesting teacher's own
// bookmarks and the live class tree. An archived subject is restored first.
router.post('/trash', endpoint(async req => {
    const { service, client } = req.provider;
    const data = [];
    if (!req.body.classid) {
        const personal = await get(client, 'account', 'personal');
        for (const id of personal.data.classes) {
            const root = await readPrivate(service, 'classes', identifier(id));
            if (root && canRecover(req, root)) data.push(summary('classes', root));
        }
    } else {
        const { root } = await membership(req, req.body.classid, true);
        const collect = async (parent, kind) => {
            const items = await children(service, parent, kind);
            for (const item of items) {
                if (item.data.archived && item.data.removedAt) data.push(summary(kind, item));
            }
            return items.filter(item => !item.data.archived);
        };
        const subjects = await collect(root, 'subjects');
        await collect(root, 'comunications');
        for (const parent of [root, ...subjects]) {
            for (const kind of ['lessons', 'homework', 'materials']) await collect(parent, kind);
        }
    }
    return { data: data.sort((a, b) => b.removedAt - a.removedAt) };
}));

async function checkDependents(service, root, kind, item) {
    if (kind === 'lessons') {
        const schedule = await readPrivate(service, 'schedules', item.id);
        requireValue(!item.data.schedule && (!schedule || schedule.data.archived),
            409, 'Close the booking first.', 'OPEN_BOOKING');
    }
    if (kind === 'subjects') {
        requireValue(!root.data.schedule?.some(day => day.hours.some(hour => hour.subjects.includes(item.id))),
            409, 'Remove this subject from the timetable first.', 'TIMETABLE');
        for (const child of ['homework', 'lessons', 'materials']) {
            const records = await children(service, item, child);
            requireValue(!records.some(record => !record.data.archived),
                409, 'Remove linked classwork first.', 'SUBJECT_IN_USE');
        }
    }
    const field = { subjects: 'subject', homework: 'homework', lessons: 'exam' }[kind];
    if (field) {
        const grades = await all(service, 'grades-' + root.id);
        requireValue(!grades.some(grade => !grade.data.archived && grade.data[field] === item.id),
            409, 'An issued grade references this item.', 'ISSUED_GRADE');
    }
}

for (const [kind, key] of Object.entries(relations)) {
    for (const action of ['delete', 'restore']) {
        router.post('/' + kind + '/' + action, endpoint(async req => {
            const restore = action === 'restore';
            const { service } = req.provider;
            const { root, item } = await itemAccess(req, kind, req.body[key], true, restore);
            checkCurrent(item, req.body);
            if (!restore) await checkDependents(service, root, kind, item);
            else {
                requireValue(item.data.removedAt, 404);
                if (kind === 'subjects') requireValue(item.data.teacher?.every(id => root.data.teachers.includes(id)),
                    409, 'A teacher is no longer in this class.', 'TEACHER_LEFT');
            }
            const now = Date.now();
            await replace(service, kind, item, {
                ...item.data, archived: !restore, removedAt: restore ? null : now, editedAt: now,
            });
        }));
    }
}

module.exports = router;
