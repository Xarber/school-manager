const express = require('express');
const { z } = require('zod');
const { endpoint, requireValue, ensure, all, get, replace, objectId, versioned } = require('../../records');
const { membership, itemAccess } = require('../../classAccess');
const { hash } = require('../../xcenter');
const { canViewLesson } = require('../../examAudience');
const { readPrivate } = require('../../privateData');
const { limit } = require('../../middleware/limits');

const router = express.Router();
const submissions = limit(60, 60_000, req => req.user.userinfo_id);
const gradeFields = z.object({
    title: z.string().trim().min(1).max(50), description: z.string().max(300).default(''),
    grade: z.number().nonnegative(), type: z.enum(['oral', 'written', 'other']).default('other'),
    gradeTitle: z.string().max(30).optional(),
});

// A record only needs the most recent receipt. Any older request will
// fail its revision check. Do not copy retry data into student reports.
function report(record) {
    const { retryKey, ...fields } = versioned(record);
    return fields;
}

function retryKey(req, input) {
    return hash(JSON.stringify([req.provider.principal.id, req.body._mutation, req.body._revision, input]));
}

async function visibleGrades(service, classid, student, client) {
    const grades = await all(service, 'grades-' + classid);
    const own = grades.filter(entry => entry.data.user === student).map(report);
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

async function validateGrade(req, root, source, checkScale = false) {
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
    if (checkScale) requireValue(req.body.expectedMaximum === maximum, 409);
    requireValue(fields.grade <= maximum, 400, 'Grade exceeds the maximum for this subject.');
    return { ...fields, maximum };
}

async function addGrade(req, checkScale = false) {
    const { root } = await membership(req, req.body.classid, true);
    const source = { class: root.id, subject: req.body.subjectid, user: req.body.userid,
        homework: req.body.homeworkid || null, exam: req.body.examid || null };
    const fields = await validateGrade(req, root, source, checkScale);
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
}

async function editGrade(req, action, confirm = false) {
    const { root } = await membership(req, req.body.classid, true);
    const collection = 'grades-' + root.id;
    const entry = await get(req.provider.service, collection, req.body.gradeid);
    requireValue(!entry.data.archived, 409);
    if (confirm) {
        requireValue(entry.data.user === req.body.userid && entry.data.subject === req.body.subjectid, 409);
    }
    const fields = action === 'delete' ? { archived: true } : await validateGrade(req, root, entry.data, confirm);
    const key = confirm ? retryKey(req, fields) : undefined;
    if (key && key === entry.data.retryKey) return { data: report(entry) };
    requireValue(entry.revision === req.body._revision, 409);
    const saved = await replace(req.provider.service, collection, entry, {
        ...entry.data, ...fields, teacher: req.user.userinfo_id, editedAt: Date.now(), retryKey: key,
    });
    return { data: report(saved) };
}

router.post('/grades/add', endpoint(req => addGrade(req)));
for (const action of ['update', 'delete']) {
    router.post('/grades/' + action, endpoint(req => editGrade(req, action)));
}

// Keep queued writes on explicit endpoints. An older server must never
// mistake a delayed submission for a fresh, unconditional publication.
router.post('/grades/submit', submissions, endpoint(async req => {
    const receipt = z.uuid().parse(req.body._mutation);
    if (req.body.gradeid !== undefined) {
        z.number().int().positive().parse(req.body._revision);
        await editGrade(req, 'update', true);
    } else {
        requireValue(req.body._revision === undefined && !(req.body.homeworkid && req.body.examid));
        await addGrade(req, true);
    }
    return { receipt };
}));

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
    return { data: record ? report(record) : { date, marks: {}, _revision: 0 } };
}));

async function markAttendance(req, confirm = false) {
    const { root } = await membership(req, req.body.classid, true);
    const date = z.iso.date().parse(req.body.date);
    const marks = attendance.parse(req.body.marks);
    requireValue(Object.keys(marks).every(id => root.data.students.includes(id)), 403);
    const blankOnly = confirm && req.body.emptyOnly === true;
    if (confirm) requireValue(Object.keys(marks).length > 0 && (!blankOnly || req.body._revision === undefined));
    // Preserve records for former students. A roster change must not let
    // the next mark for today erase their historical attendance.
    const previous = await readPrivate(req.provider.service, 'attendance-' + root.id, date);
    const key = confirm ? retryKey(req, Object.keys(marks).sort().map(id => [id, marks[id]])) : undefined;
    if (key && key === previous?.data.retryKey) return { data: report(previous) };
    const revision = previous?.revision || 0;
    if (blankOnly) {
        // Offline with no copy of this day. Never replace a mark we did
        // not show, even if the request contains other, still empty cells.
        requireValue(Object.keys(marks).every(id => !previous?.data.marks[id]), 409);
    } else {
        requireValue(z.number().int().nonnegative().parse(req.body._revision) === revision, 409);
    }
    const saved = await replace(req.provider.service, 'attendance-' + root.id, { id: date, revision }, {
        date, marks: { ...previous?.data.marks, ...marks }, teacher: req.user.userinfo_id, editedAt: Date.now(),
        ...(key && { retryKey: key }),
    });
    return { data: report(saved) };
}

router.post('/attendance/update', endpoint(req => markAttendance(req)));
router.post('/attendance/submit', submissions, endpoint(async req => {
    const receipt = z.uuid().parse(req.body._mutation);
    await markAttendance(req, true);
    return { receipt };
}));

module.exports = { router, visibleGrades, visibleAttendance };
