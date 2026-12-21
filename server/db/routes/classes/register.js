const express = require('express');
const { z } = require('zod');
const { endpoint, requireValue, create, all, get, replace, objectId, versioned } = require('../../records');
const { membership, itemAccess } = require('../../classAccess');
const { readPrivate } = require('../../privateData');

const router = express.Router();
const gradeFields = z.object({
    title: z.string().trim().min(1).max(50), description: z.string().max(300).default(''),
    grade: z.number().nonnegative(), type: z.enum(['oral', 'written', 'other']).default('other'),
    gradeTitle: z.string().max(30).optional(),
});

async function visibleGrades(service, classid, student) {
    const grades = await all(service, 'grades-' + classid);
    return grades.filter(entry => !entry.data.archived && entry.data.user === student).map(versioned);
}

// The school's issued result stays authoritative. A student's copy is
// private and cannot be used to change the register or another account.
async function mirror(client, collection, id, data) {
    const previous = await readPrivate(client, collection, id);
    if (JSON.stringify(previous?.data) === JSON.stringify(data)) return;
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
    const grades = await visibleGrades(req.provider.service, root.id, target);
    if (target === req.user.userinfo_id) {
        for (const grade of grades) await mirror(req.provider.client, 'grades', grade._id, grade);
    }
    return { data: grades.filter(grade => (!subjectid || grade.subject === subjectid)
        && (!examid || grade.exam === examid) && (!homeworkid || grade.homework === homeworkid)) };
}));

async function validateGrade(req, root, source) {
    const { item } = await itemAccess(req, 'subjects', source.subject, true);
    requireValue(root.id === item.data.classid && root.data.students.includes(source.user), 403);
    if (source.homework) requireValue(item.data.homework.includes(source.homework));
    if (source.exam) {
        requireValue(item.data.lessons.includes(source.exam));
        const lesson = await get(req.provider.service, 'lessons', source.exam);
        requireValue(lesson.data.isExam && (!lesson.data.audience?.length || lesson.data.audience.includes(source.user)));
    }
    const fields = gradeFields.parse({ ...source, ...req.body });
    requireValue(fields.grade <= item.data.maxgrade, 400, 'Grade exceeds the maximum for this subject.');
    return { ...fields, maximum: item.data.maxgrade };
}

router.post('/grades/add', endpoint(async req => {
    const { root } = await membership(req, req.body.classid, true);
    const source = { class: root.id, subject: req.body.subjectid, user: req.body.userid,
        homework: req.body.homeworkid || null, exam: req.body.examid || null };
    const fields = await validateGrade(req, root, source);
    const _id = objectId();
    await create(req.provider.service, 'grades-' + root.id, _id, {
        _id, ...source, ...fields, teacher: req.user.userinfo_id, addedAt: new Date().toISOString(), editedAt: Date.now(),
    });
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
        date: day.id, status: day.data.marks[student], editedAt: day.data.editedAt,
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
    const saved = await replace(req.provider.service, 'attendance-' + root.id, { id: date, revision }, {
        date, marks, teacher: req.user.userinfo_id, editedAt: Date.now(),
    });
    return { data: versioned(saved) };
}));

module.exports = { router, visibleGrades, visibleAttendance };
