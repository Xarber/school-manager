// SPDX-License-Identifier: AGPL-3.0-only
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { fixture } = require('./testApi');
const { all, get, amend } = require('./records');

const title = 'Refraction';
const date = '2099-01-05';
const day = date + 'T09:00:00.000Z';

// Interrupt a single write to the test container. The caller cannot
// distinguish a timeout before the write from a lost acknowledgement.
function interrupt(records, target, committed = false) {
    const put = records.put;
    records.put = async (bucket, ...args) => {
        if (bucket !== target) return put(bucket, ...args);
        records.put = put;
        if (committed) await put(bucket, ...args);
        throw Object.assign(new Error('Interrupted test operation'), { status: 429 });
    };
}

test('repeating a class submission repairs a missing bookmark and respects later edits', async t => {
    const { add, service } = await fixture(t);
    const teacher = await add('instructor', 'teacher');
    const other = await add('colleague', 'teacher');
    const fields = { name: 'Group 7', _mutation: randomUUID() };
    const save = () => teacher.request('classes/add', fields);
    interrupt(teacher.client.records, 'account');
    await teacher.request('classes/add', fields, 429);
    assert.deepEqual((await teacher.request('account/get')).data.classes, []);
    const [existing] = await all(service, 'classes');
    const { data: classid } = await save();
    assert.equal(classid, existing.id);
    assert.match(classid, /^[a-f0-9]{24}$/);
    const response = await teacher.request('classes/get', { classid });
    assert.equal(response.data.createdWith, undefined);
    await teacher.request('classes/update', { classid, name: 'Group 8', _revision: response.data._revision });
    assert.equal((await save()).data, classid);
    assert.equal((await get(service, 'classes', classid)).data.name, 'Group 8');
    assert.deepEqual((await teacher.request('account/get')).data.classes, [classid]);
    await teacher.request('classes/add', { ...fields, name: 'Other' }, 409);
    await teacher.request('classes/add', { ...fields, _mutation: 'invalid' }, 400);
    assert.notEqual((await other.request('classes/add', fields)).data, classid);
    await amend(service, 'classes', classid, data => ({ ...data, teachers: [other.member] }));
    await teacher.request('classes/add', fields, 403);
});

test('one classwork submission publishes at most one link, including after a lost response', async t => {
    const { service, classroom } = await fixture(t);
    const { teacher, alice, classid, subjectid } = await classroom();
    const homework = { classid, subjectid, title, dueDate: day, _mutation: randomUUID() };
    const send = () => teacher.request('classes/homework/add', homework);
    interrupt(service.records, 'subjects', true);
    await teacher.request('classes/homework/add', homework, 429);
    const [first, retry] = await Promise.all([send(), send()]);
    assert.equal(first.data, retry.data);
    assert.equal((await all(service, 'homework')).length, 1);
    const parent = await get(service, 'subjects', subjectid);
    assert.deepEqual(parent.data.homework, [first.data]);
    const read = await alice.request('classes/homework/get', { homeworkid: first.data });
    assert.equal(read.data.createdWith, undefined);
    await teacher.request('classes/homework/add', { ...homework, priorityOnly: false, title: 'Edited' }, 409);
    await alice.request('classes/homework/add', homework, 403);
    const next = await teacher.request('classes/homework/add', { ...homework, _mutation: randomUUID() });
    assert.notEqual(next.data, first.data);
    await teacher.request('classes/homework/delete', { homeworkid: first.data, _revision: read.data._revision });
    await teacher.request('classes/homework/add', homework, 409);
    await alice.request('classes/homework/get', { homeworkid: first.data }, 404);
    assert.equal((await all(service, 'homework')).length, 2);
});

test('a scheduled lesson resumes publication without recreating a timetable or losing a seat', async t => {
    const { service, classroom } = await fixture(t);
    const { teacher, alice, classid, subjectid } = await classroom();
    const create = 'classes/lessons/add';
    const booking = { dates: [{ day, students: [], availability: 2 }], exclude: [], lock: false };
    const exam = { classid, subjectid, title, date, time: '09:00', isExam: true, isScheduled: true,
        booking, _mutation: randomUUID() };
    interrupt(service.records, 'schedules');
    await teacher.request(create, exam, 429);
    const [draft] = await all(service, 'lessons');
    assert.ok(draft);
    const lessonid = draft.id;
    await alice.request('classes/lessons/get', { lessonid }, 404);
    assert.deepEqual((await get(service, 'subjects', subjectid)).data.lessons, []);
    await teacher.request(create, { ...exam, booking: { ...booking, lock: true } }, 409);
    interrupt(service.records, 'subjects');
    await teacher.request(create, exam, 429);
    await alice.request('classes/lessons/get', { lessonid }, 404);
    const [a, b] = await Promise.all([teacher.request(create, exam), teacher.request(create, exam)]);
    assert.equal(a.data, lessonid);
    assert.equal(b.data, lessonid);
    assert.deepEqual((await get(service, 'subjects', subjectid)).data.lessons, [lessonid]);
    await alice.request('classes/scheduled/update', { lessonid, day });
    assert.equal((await teacher.request(create, exam)).data, lessonid);
    const schedules = await all(service, 'schedules');
    assert.equal(schedules.length, 1);
    assert.equal(schedules[0].data._id, draft.data.schedule);
    assert.deepEqual(schedules[0].data.dates[0].students, [alice.member]);
    assert.equal((await all(service, 'lessons')).length, 1);
});
