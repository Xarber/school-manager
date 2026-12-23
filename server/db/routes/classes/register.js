const express = require('express');
const { z } = require('zod');
const { endpoint, requireValue, ensure, all, get, replace, objectId, versioned } = require('../../records');
const { membership, itemAccess } = require('../../classAccess');
const { hash } = require('../../xcenter');
const { canViewLesson } = require('../../examAudience');
const { readPrivate } = require('../../privateData');

const router = express.Router();
const gradeFields = z.object({
    title: z.string().trim().min(1).max(50), description: z.string().max(300).default(''),
    grade: z.number().nonnegative(), type: z.enum(['oral', 'written', 'other']).default('other'),
    gradeTitle: z.string().max(30).optional(),
});

async function visibleGrades(service, classid, student, client) {
    const grades = await all(service, 'grades-' + classid);
    const own = grades.filter(entry => entry.data.user === student).map(versioned);
    if (client) {
        for (const grade of own) {
            // A withdrawn result must not remain current in a private copy.
            const data = grade.archived ? { archived: true, _revision: grade._revision } : grade;
            await mirror(client, 'grades', grade._id, data);
        }
    }
    return own.filter(grade => !grade.archived).sort((a, b) => Date.parse(b.addedAt) - Date.parse(a.addedAt));
}

// The school's issued result stays authoritative. A student's copy is
// private and cannot be used to change the register or another account.
async function mirror(client, collection, id, data) {
    const previous = await readPrivate(client, collection, id);
    if (previous?.data._revision > data._revision || JSON.stringify(previous?.data) === JSON.stringify(data)) return;
    try {
        await replace(client, collection, previous || { id, revision: 0 }, data);
    } catch (error) {
        if (![409, 412].includes(error.status)) throw error;
    }
}

router.post('/grades/get', endpoint(async req => {
    const { classid, subjectid, examid, homeworkid } = req.body;
    const { root, teacher } = await membership(req, classid);
    const target = req.body.userid || req.user.userinfo_id;
    requireValue(teacher || target === req.user.userinfo_id, 403);
    requireValue(root.data.students.includes(target), 404, 'Select a student in this class.');
    const client = target === req.user.userinfo_id ? req.provider.client : undefined;
    const grades = await visibleGrades(req.provider.service, root.id, target, client);
    return { data: grades.filter(grade => (!subjectid || grade.subject === subjectid)
        && (!examid || grade.exam === examid) && (!homeworkid || grade.homework === homeworkid)) };
}));

async function validateGrade(req, root, source) {
    const { item } = await itemAccess(req, 'subjects', source.subject, true);
    requireValue(root.id === item.data.classid && root.data.students.includes(source.user), 403);
    for (const [kind, id] of [['homework', source.homework], ['lessons', source.exam]]) {
        if (!id) continue;
        requireValue(item.data[kind].includes(id));
        const { data } = await get(req.provider.service, kind, id);
        requireValue(data.classid === root.id && data.subjectid === item.id && !data.archived);
        requireValue(kind !== 'lessons' || data.isExam);
        requireValue(canViewLesson(data, source.user, false, root.data.priorityStudents));
    }
    const fields = gradeFields.parse({ ...source, ...req.body });
    const maximum = source.maximum || item.data.maxgrade;
    requireValue(fields.grade <= maximum, 400, 'Grade exceeds the maximum for this subject.');
    return { ...fields, maximum };
}

router.post('/grades/add', endpoint(async req => {
    const { root } = await membership(req, req.body.classid, true);
    const source = { class: root.id, subject: req.body.subjectid, user: req.body.userid,
        homework: req.body.homeworkid || null, exam: req.body.examid || null };
    const fields = await validateGrade(req, root, source);
    // A lost response must not issue a second grade. Older clients do not
    // submit an operation ID and retain single-submit behavior.
    const mutation = z.uuid().optional().parse(req.body._mutation);
    const teacher = req.user.userinfo_id;
    const _id = mutation ? hash([teacher, root.id, mutation].join(':')).slice(0, 24) : objectId();
    const input = { _id, ...source, ...fields, teacher };
    const entry = await ensure(req.provider.service, 'grades-' + root.id, _id,
        () => ({ ...input, addedAt: new Date().toISOString(), editedAt: Date.now() }));
    requireValue(!entry.data.archived && Object.keys(input).every(key => entry.data[key] === input[key]), 409);
    return { data: _id };
}));

for (const action of ['update', 'delete']) {
    router.post('/grades/' + action, endpoint(async req => {
        const { root } = await membership(req, req.body.classid, true);
        const collection = 'grades-' + root.id;
        const entry = await get(req.provider.service, collection, req.body.gradeid);
        requireValue(!entry.data.archived && entry.revision === req.body._revision, 409);
        const fields = action === 'delete' ? { archived: true } : await validateGrade(req, root, entry.data);
        const saved = await replace(req.provider.service, collection, entry, {
            ...entry.data, ...fields, teacher: req.user.userinfo_id, editedAt: Date.now(),
        });
        return { data: versioned(saved) };
    }));
}

const attendance = z.record(z.string().regex(/^[0-9a-f]{24}$/), z.enum(['present', 'absent', 'late', 'excused']));

async function visibleAttendance(service, classid, student) {
    const days = await all(service, 'attendance-' + classid);
    return days.filter(day => day.data.marks[student]).map(day => ({
        date: day.id, status: day.data.marks[student], editedAt: day.data.editedAt, _revision: day.revision,
    })).sort((a, b) => b.date.localeCompare(a.date));
}

router.post('/attendance/get', endpoint(async req => {
    const { root, teacher } = await membership(req, req.body.classid);
    const { service, client } = req.provider;
    if (!teacher) {
        const data = await visibleAttendance(service, root.id, req.user.userinfo_id);
        for (const entry of data) await mirror(client, 'attendance-' + root.id, entry.date, entry);
        return { data };
    }
    const date = z.iso.date().parse(req.body.date);
    const record = await readPrivate(service, 'attendance-' + root.id, date);
    return { data: record ? versioned(record) : { date, marks: {}, _revision: 0 } };
}));

router.post('/attendance/update', endpoint(async req => {
    const { root } = await membership(req, req.body.classid, true);
    const date = z.iso.date().parse(req.body.date);
    const marks = attendance.parse(req.body.marks);
    requireValue(Object.keys(marks).every(id => root.data.students.includes(id)), 403);
    const revision = z.number().int().nonnegative().parse(req.body._revision);
    // Preserve records for former students. A roster change must not let
    // the next mark for today erase their historical attendance.
    const previous = await readPrivate(req.provider.service, 'attendance-' + root.id, date);
    requireValue(revision === (previous?.revision || 0), 409);
    const saved = await replace(req.provider.service, 'attendance-' + root.id, { id: date, revision }, {
        date, marks: { ...previous?.data.marks, ...marks }, teacher: req.user.userinfo_id, editedAt: Date.now(),
    });
    return { data: versioned(saved) };
}));

module.exports = { router, visibleGrades, visibleAttendance };
