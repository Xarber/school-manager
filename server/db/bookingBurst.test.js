// SPDX-License-Identifier: AGPL-3.0-only
const test = require('node:test');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { randomUUID } = require('node:crypto');
const { fixture } = require('./testApi');

const read = 'classes/scheduled/get';
const book = 'classes/scheduled/update';
const first = Date.UTC(2099, 0, 8, 9);
const day = index => new Date(first + index * 15 * 60_000).toISOString();

async function exam(t, count, places = count, priorityOnly = false) {
    const { add, service, classroom, app } = await fixture(t);
    const { teacher, alice, bob, classid, subjectid } = await classroom();
    const students = [alice, bob];
    if (count > 2) {
        const { data: code } = await teacher.request('invitation/add', {
            targetid: classid, for: 'class', joinAs: 'student', maxUsage: count - 2,
        });
        for (let i = 2; i < count; i++) {
            const student = await add('student' + i);
            await student.request('invitation/update', { code });
            students.push(student);
        }
    }
    async function setPriority(members) {
        const { _revision } = await teacher.request('classes/priority/get', { classid });
        await teacher.request('classes/priority/update', { classid, students: members, _revision });
    }
    if (priorityOnly) await setPriority(students.map(student => student.member));
    const dates = Array.from({ length: places }, (_, i) => ({ day: day(i), students: [], availability: 1 }));
    const { data: lessonid } = await teacher.request('classes/lessons/add', {
        classid, subjectid, date: '2099-01-08', time: '09:00', title: 'Geometry', isExam: true, isScheduled: true,
        priorityOnly, booking: { dates, lock: false, exclude: [] },
    });
    const report = async () => (await teacher.request(read, { lessonid })).data;
    const reserve = (student, i, previous) => student.request(book, {
        lessonid, day: i === null ? null : day(i), previousDay: previous === undefined ? undefined : day(previous),
    }, 0);
    const submit = (student, i, options = {}) => app.locals.reserveExam(service, lessonid, {
        student: student.member, day: day(i), expiry: Infinity, closed: () => false, ...options,
    });
    return { teacher, students, service, report, reserve, submit, setPriority, lessonid };
}

// Simulate the trip to storage. Count actual conditional writes, including
// failed attempts, so increasing the retry limit cannot pass this test.
function delayedWrites(records) {
    const put = records.put;
    let attempts = 0;
    records.put = async (...args) => {
        if (args[0] === 'schedules') {
            attempts++;
            await delay(12);
        }
        return put(...args);
    };
    return () => attempts;
}

test('a delayed request confirms the current seat but never undoes a later decision', async t => {
    const { teacher, students: [alice, bob], report, reserve, lessonid } = await exam(t, 2, 3);
    const path = 'classes/scheduled/request';
    const snapshot = async () => {
        const { data } = await alice.request(read, { lessonid });
        return { lessonid, _mutation: randomUUID(), _revision: data._revision, lessonRevision: data.requestRevision };
    };
    const first = { ...await snapshot(), day: day(0) };
    const result = await alice.request(path, first);
    assert.equal(result.receipt, first._mutation);
    assert.equal((await alice.request(path, first)).receipt, first._mutation);
    await teacher.request(path, first, 403);
    await bob.request(path, { ...first, day: day(2) }, 409);
    const move = { ...await snapshot(), previousDay: day(0), day: day(1) };
    await reserve(bob, 1);
    await alice.request(path, move, 409);
    assert.deepEqual((await report()).dates[0].students, [alice.member]);
    const cancel = { ...await snapshot(), previousDay: day(0), day: null };
    await alice.request(path, cancel);
    await alice.request(path, cancel);
    await reserve(alice, 0);
    await alice.request(path, cancel, 409);
    await alice.request(path, { ...await snapshot(), lessonRevision: 999, previousDay: day(0), day: day(2) }, 409);
    assert.deepEqual((await report()).dates[0].students, [alice.member]);
    await alice.request(path, { ...first, _mutation: 'bad' }, 400);
});

test('restricted schedules never offer or accept delayed requests', async t => {
    const { students: [alice], lessonid, report } = await exam(t, 2, 2, true);
    const { data, onlineOnly } = await alice.request(read, { lessonid });
    assert.equal(onlineOnly, true);
    assert.equal(data.requestRevision, undefined);
    await alice.request('classes/scheduled/request', {
        lessonid, day: day(0), _mutation: randomUUID(), _revision: data._revision, lessonRevision: 1,
    }, 403);
    assert.ok((await report()).dates.every(slot => slot.students.length === 0));
});

test('32 students can book distinct places at once without seeing classmates or competing over revisions', async t => {
    const { students, service, report, reserve } = await exam(t, 32);
    const attempts = delayedWrites(service.records);
    const replies = await Promise.all(students.map((student, i) => reserve(student, i)));
    assert.equal(replies.filter(r => r.status === 200).length, students.length);
    assert.ok(attempts() <= students.length);
    const saved = await report();
    assert.equal(saved.awaiting, 0);
    for (const [i, student] of students.entries()) {
        assert.deepEqual(saved.dates[i].students, [student.member]);
        const { data } = replies[i];
        assert.deepEqual(data.dates[i].students, [student.member]);
        for (const slot of data.dates) {
            assert.ok(slot.students.every(id => id === 1 || id === student.member));
        }
        assert.ok(!('fillCandidates' in data) && !('priorityStudents' in data));
    }
});

test('a full exam queue leaves the remaining places free for a safe retry', async t => {
    const { students, service, submit, reserve, report } = await exam(t, 96);
    const attempts = delayedWrites(service.records);

    // Queue the choices in one turn. HTTP connections can open in waves
    // and would make the exact admission boundary depend on the machine.
    const first = students.slice(0, 64);
    const waiting = students.slice(first.length);
    const pending = first.map((student, i) => submit(student, i));
    for (const [i, student] of waiting.entries()) {
        assert.throws(() => submit(student, first.length + i), { status: 429 });
    }
    await Promise.all(pending);
    const partial = await report();
    assert.equal(attempts(), 1);
    assert.equal(partial.awaiting, waiting.length);
    assert.ok(partial.dates.slice(first.length).every(slot => !slot.students.length));

    await Promise.all(waiting.map((student, i) => submit(student, first.length + i)));
    const saved = await report();
    assert.equal(saved.awaiting, 0);
    assert.deepEqual(saved.dates.map(slot => slot.students), students.map(student => [student.member]));

    // A student who missed the successful response can repeat the choice
    // through the normal route without writing again or seeing the roster.
    const last = students.at(-1);
    const reply = await reserve(last, students.length - 1);
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.data.dates.map(slot => slot.students),
        students.map(student => [student === last ? last.member : 1]));
    assert.equal(attempts(), 2);
});

test('one place has one winner and every other student keeps their original seat', async t => {
    const { students, report, reserve, service } = await exam(t, 8, 9);
    for (const [i, student] of students.entries()) assert.equal((await reserve(student, i)).status, 200);
    delayedWrites(service.records);
    const replies = await Promise.all(students.map((student, i) => reserve(student, 8, i)));
    assert.deepEqual(replies.map(r => r.status).sort(), [200, 409, 409, 409, 409, 409, 409, 409]);
    const saved = await report();
    const winner = replies.findIndex(r => r.status === 200);
    assert.deepEqual(saved.dates[8].students, [students[winner].member]);
    for (const [i, student] of students.entries()) {
        assert.deepEqual(saved.dates[i].students, i === winner ? [] : [student.member]);
    }
});

test('losing priority while fetching a private exam prevents only that student from booking', async t => {
    const { students: [alice, bob], service, report, submit, setPriority } = await exam(t, 2, 2, true);
    const { records } = service;
    const { get } = records;
    records.get = async (...args) => {
        const result = await get(...args);
        if (args[0] === 'schedules') {
            records.get = get;
            await setPriority([bob.member]);
        }
        return result;
    };
    await Promise.all([assert.rejects(submit(alice, 0), { status: 404 }), submit(bob, 1)]);
    const { dates } = await report();
    assert.deepEqual(dates.map(slot => slot.students), [[], [bob.member]]);
});

test('a concurrent teacher lock wins and the whole class is rechecked before retry', async t => {
    const { teacher, students, lessonid, service, report, submit } = await exam(t, 2);
    const schedule = await report();
    const { records } = service;
    const { put } = records;
    records.put = async (...args) => {
        if (args[0] === 'schedules') {
            records.put = put;
            await teacher.request('classes/scheduled/add', { ...schedule, lessonid, lock: true });
        }
        return put(...args);
    };
    await Promise.all(students.map((student, i) => assert.rejects(submit(student, i), { status: 403 })));
    const saved = await report();
    assert.equal(saved.lock, true);
    assert.deepEqual(saved.dates.map(slot => slot.students), [[], []]);
});

test('a lost storage receipt is never retried blindly and a repeated booking is idempotent', async t => {
    const { students: [alice], service, report, submit } = await exam(t, 2);
    const { records } = service;
    const { put } = records;
    let attempts = 0;
    records.put = async (...args) => {
        const receipt = await put(...args);
        if (args[0] === 'schedules') {
            attempts++;
            throw new Error('Connection interrupted after save');
        }
        return receipt;
    };
    await assert.rejects(submit(alice, 0), /interrupted/);
    const { record } = await submit(alice, 0);
    assert.equal(attempts, 1);
    const saved = await report();
    assert.equal(record.revision, saved._revision);
    assert.deepEqual(saved.dates[0].students, [alice.member]);
});

test('two quick choices are applied in order and excess requests do not reserve a place', async t => {
    const { students: [alice, bob], submit, report } = await exam(t, 2);
    const first = submit(alice, 0);
    const second = submit(alice, 1, { previous: day(0) });
    assert.throws(() => submit(alice, 0), { status: 429 });
    const [a, b] = await Promise.all([first, second, submit(bob, 0)]);
    assert.deepEqual(a.record.data.dates[0].students, [alice.member]);
    assert.ok(a.record.revision < b.record.revision);
    assert.deepEqual((await report()).dates.map(slot => slot.students), [[bob.member], [alice.member]]);
    await submit(alice, 1);
});

test('expired, closed and teacher requests do not block other students or read a private schedule alone', async t => {
    const { students: [alice, bob], teacher, service, submit, report } = await exam(t, 2);
    const { records } = service;
    const { get } = records;
    let reads = 0;
    let disconnected = false;
    records.get = async (...args) => {
        if (args[0] === 'schedules') {
            reads++;
            disconnected = true;
        }
        return get(...args);
    };
    await Promise.all([
        assert.rejects(submit(teacher, 0), { status: 403 }),
        assert.rejects(submit(alice, 1, { expiry: Date.now() }), { status: 401 }),
    ]);
    assert.equal(reads, 0);
    await Promise.all([
        assert.rejects(submit(alice, 0, { closed: () => disconnected }), { status: 429 }),
        submit(bob, 1),
    ]);
    assert.equal(reads, 1);
    assert.deepEqual((await report()).dates.map(slot => slot.students), [[], [bob.member]]);
});

test('persistent revision conflicts stop after four writes and the next request can recover', async t => {
    const { students: [alice], service, submit } = await exam(t, 2);
    const { records } = service;
    const { put } = records;
    let attempts = 0;
    records.put = async (...args) => {
        if (args[0] !== 'schedules') return put(...args);
        attempts++;
        throw Object.assign(new Error('Stale revision'), { status: 412 });
    };
    await assert.rejects(submit(alice, 0), { status: 412 });
    assert.equal(attempts, 4);
    records.put = put;
    const { record } = await submit(alice, 0);
    assert.deepEqual(record.data.dates[0].students, [alice.member]);
});
