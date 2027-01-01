// SPDX-License-Identifier: AGPL-3.0-only
const test = require('node:test');
const assert = require('node:assert/strict');
const { fixture } = require('./testApi');
const { container } = require('./testContainer');
const { classSelection } = require('./classAccess');
const { create } = require('./records');

const day = '2099-01-08T09:00:00.000Z';
const lesson = { date: day.slice(0, 10), time: '09:00', title: 'Geometry', isExam: true };

test('mixed class bookmarks keep the offline preference and bound concurrent roster reads', async () => {
    const service = container();
    const student = { students: ['sam'], teachers: [] };
    await create(service, 'classes', 'past', { ...student, archived: true });
    await create(service, 'classes', 'new', student);
    await create(service, 'classes', 'other', { students: [], teachers: ['teacher'] });
    await create(service, 'classes', 'course', { students: [], teachers: ['sam'] });
    const ids = ['past', 'local', 'new', 'other', 'course', 'new'];
    const get = service.records.get;
    let active = 0;
    let peak = 0;
    let reads = 0;
    service.records.get = async (...args) => {
        peak = Math.max(peak, ++active);
        reads++;
        try { return await get(...args); } finally { active--; }
    };
    const select = (selection, legacy) => classSelection(service, 'sam', ids, selection, { legacy });
    assert.deepEqual(await select('past', true), { classes: ['local', 'new', 'course'], activeClassId: 'local' });
    assert.equal(peak, 4);
    assert.equal(reads, 5);
    assert.deepEqual(await select('past'), { classes: ['new', 'course'], activeClassId: 'new' });
    assert.equal((await select('oflclsid')).activeClassId, 'oflclsid');
    assert.equal((await select('', true)).activeClassId, '');
    assert.equal((await select('course')).activeClassId, 'course');
    service.records.get = async () => { throw Object.assign(new Error('Unavailable'), { status: 503 }); };
    await assert.rejects(select('local', true), { status: 503 });
});

async function setup(t) {
    const { classroom, add } = await fixture(t);
    const group = await classroom();
    const { teacher, classid, subjectid } = group;
    const read = async (path = '', body = { classid }) =>
        (await teacher.request('classes/' + path + 'get', body)).data._revision;
    const current = async () => ({ classid, _revision: await read() });
    const subject = async () => ({ subjectid, _revision: await read('subjects/', { subjectid }) });
    return { ...group, add, read, current, subject };
}

test('teachers can recover a class with its original roster, except after an administrative hold', async t => {
    const { alice, add, teacher, current, classid, subjectid } = await setup(t);
    const admin = await add('admin', 'admin');
    const original = await current();
    await alice.request('classes/delete', original, 403);
    await admin.request('classes/delete', original, 403);
    await teacher.request('classes/delete', { classid }, 409);
    await teacher.request('classes/delete', original);
    await alice.request('classes/get', { classid }, 403);
    await alice.request('classes/subjects/get', { subjectid }, 403);
    assert.deepEqual((await alice.request('account/get')).data.classes, []);
    assert.deepEqual((await alice.request('classes/trash')).data, []);
    const [deleted] = (await teacher.request('classes/trash')).data;
    assert.equal(deleted.id, classid);
    await teacher.request('classes/restore', original, 409);
    await alice.request('classes/restore', { classid, _revision: deleted._revision }, 403);
    await teacher.request('classes/restore', { classid, _revision: deleted._revision });
    assert.deepEqual((await alice.request('account/get')).data.classes, [classid]);
    assert.deepEqual((await alice.request('classes/get', { classid })).data.subjects, [subjectid]);

    await teacher.request('classes/delete', await current());
    const [entry] = (await admin.request('management/directory', { kind: 'classes' })).data;
    await admin.request('management/action', { kind: 'classes', action: 'archive', ...entry });
    await teacher.request('classes/restore', { classid, _revision: entry.revision + 1 }, 403);
    assert.deepEqual((await teacher.request('classes/trash')).data, []);
});

test('classwork trash respects membership, stale edits, original parents and audience', async t => {
    const { alice, bob, teacher, classid, subjectid, read, subject } = await setup(t);
    const { data: lessonid } = await teacher.request('classes/lessons/add', {
        ...lesson, classid, subjectid, audience: [alice.member],
    });
    const link = { lessonid, _revision: await read('lessons/', { lessonid }) };
    await teacher.request('classes/lessons/update', { ...link, title: 'Perspective' });
    await teacher.request('classes/lessons/delete', link, 409);
    link._revision = await read('lessons/', { lessonid });
    await alice.request('classes/lessons/delete', link, 403);
    await teacher.request('classes/subjects/delete', await subject(), 409);
    await teacher.request('classes/lessons/delete', link);
    await teacher.request('classes/lessons/get', { lessonid }, 404);
    await alice.request('classes/lessons/get', { lessonid }, 404);
    await alice.request('classes/trash', { classid }, 403);
    assert.deepEqual((await teacher.request('classes/lessons/get', { subjectid })).data, []);
    const [removed] = (await teacher.request('classes/trash', { classid })).data;
    assert.equal(removed.subjectid, subjectid);
    assert.equal(removed.name, 'Perspective');
    await alice.request('classes/subjects/delete', await subject(), 403);
    await teacher.request('classes/subjects/delete', await subject());
    assert.deepEqual((await teacher.request('classes/subjects/get', { classid })).data, []);
    assert.deepEqual((await alice.request('classes/get', { classid })).data.subjects, []);
    await teacher.request('classes/lessons/add', { ...lesson, classid, subjectid }, 404);
    const restore = { lessonid, _revision: removed._revision };
    await teacher.request('classes/lessons/restore', restore, 404);
    const [parent] = (await teacher.request('classes/trash', { classid })).data;
    await alice.request('classes/subjects/restore', { subjectid, _revision: parent._revision }, 403);
    await teacher.request('classes/subjects/restore', { subjectid, _revision: parent._revision });
    await teacher.request('classes/lessons/restore', restore);
    await bob.request('classes/lessons/get', { lessonid }, 404);
    assert.equal((await alice.request('classes/lessons/get', { lessonid })).data.title, 'Perspective');
});

test('a live grade, timetable slot or exam booking blocks destructive changes', async t => {
    const { teacher, alice, classid, subjectid, read, current, subject } = await setup(t);
    const schedule = [{ day: 1, hours: [{ startTime: '09:00', endTime: '10:00', subjects: [subjectid] }] }];
    await teacher.request('classes/update', { ...await current(), schedule });
    const clash = await teacher.request('classes/subjects/delete', await subject(), 409);
    assert.equal(clash.code, 'TIMETABLE');
    await teacher.request('classes/update', { ...await current(), schedule: [] });
    const { data: homeworkid } = await teacher.request('classes/homework/add', {
        classid, subjectid, title: 'Collage', dueDate: day,
    });
    const grade = await teacher.request('classes/grades/add', {
        classid, subjectid, homeworkid, userid: alice.member, grade: 9, title: 'Creation',
    });
    const remove = { homeworkid, _revision: await read('homework/', { homeworkid }) };
    const error = await teacher.request('classes/homework/delete', remove, 409);
    assert.equal(error.code, 'ISSUED_GRADE');
    await teacher.request('classes/grades/delete', { classid, gradeid: grade.data, _revision: 1 });
    await teacher.request('classes/homework/delete', remove);
    const { data: lessonid } = await teacher.request('classes/lessons/add', {
        ...lesson, classid, subjectid, isScheduled: true,
        booking: { dates: [{ day, students: [], availability: 1 }], lock: false, exclude: [] },
    });
    await alice.request('classes/scheduled/update', { lessonid, day });
    const change = await alice.request('classes/leave', await current(), 409);
    assert.equal(change.code, 'RESERVED_SEAT');
    await teacher.request('classes/lessons/delete', { lessonid, _revision: 1 }, 409);
    await teacher.request('classes/delete', await current());
    const [archived] = (await teacher.request('classes/trash')).data;
    await teacher.request('classes/restore', { classid, _revision: archived._revision });
    const { data } = await alice.request('classes/scheduled/get', { lessonid });
    assert.deepEqual(data.dates[0].students, [alice.member]);
});

test('leaving only removes the caller and their priority flag, and requires a remaining teacher', async t => {
    const { teacher, add, alice, bob, classid, current } = await setup(t);
    await teacher.request('classes/priority/update', { ...await current(), students: [alice.member] });
    await teacher.request('classes/leave', await current(), 409);
    await alice.request('classes/leave', { ...await current(), userid: bob.member });
    await alice.request('classes/get', { classid }, 403);
    assert.deepEqual((await teacher.request('classes/priority/get', { classid })).students, []);
    assert.equal((await bob.request('classes/get', { classid })).data.students.length, 1);
    const colleague = await add('colleague', 'teacher');
    const invite = await teacher.request('invitation/add', { targetid: classid, for: 'class', joinAs: 'teacher', maxUsage: 1 });
    await colleague.request('invitation/update', { code: invite.data });
    const result = await teacher.request('classes/leave', await current(), 409);
    assert.equal(result.code, 'ASSIGNED_TEACHER');
    await colleague.request('classes/leave', await current());
    await colleague.request('classes/get', { classid }, 403);
});

test('a withdrawn announcement hides its replies and keeps them for recovery', async t => {
    const { teacher, alice, classid } = await setup(t);
    const { data: comunicationid } = await teacher.request('classes/comunications/add', {
        classid, title: 'Museum visit', requiresConfirmation: true,
    });
    await alice.request('classes/comunications/responses/add', { comunicationid, state: true });
    await teacher.request('classes/comunications/delete', { comunicationid, _revision: 1 });
    assert.deepEqual((await teacher.request('classes/comunications/get', { classid })).data, []);
    await alice.request('classes/comunications/get', { comunicationid }, 404);
    const [entry] = (await teacher.request('classes/trash', { classid })).data;
    await teacher.request('classes/comunications/restore', { comunicationid, _revision: entry._revision });
    assert.equal((await teacher.request('classes/comunications/get', { classid })).data[0].responses.length, 1);
});

test('a reservation imported directly under a class must be cancelled before leaving', async t => {
    const { classroom, service } = await fixture(t);
    const { alice, classid } = await classroom();
    const { create, amend } = require('./records');
    const id = 'imported-exam';
    await create(service, 'lessons', id, { ...lesson, _id: id, classid, subjectid: null, schedule: 'old', scheduled: true });
    const dates = [{ day, students: [alice.member], availability: 1 }];
    await create(service, 'schedules', id, { _id: 'old', classid, dates });
    const group = await amend(service, 'classes', classid, data => ({ ...data, lessons: [id] }));
    const attempt = { classid, _revision: group.revision };
    const refusal = await alice.request('classes/leave', attempt, 409);
    assert.equal(refusal.code, 'RESERVED_SEAT');
    await amend(service, 'schedules', id, data => ({ ...data, dates: [{ ...dates[0], students: [] }] }));
    await alice.request('classes/leave', attempt);
    await alice.request('classes/get', { classid }, 403);
});
