const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');
const { fixture } = require('./testApi');
const { get, amend } = require('./records');

const date = '2027-01-08';
const day = date + 'T09:00:00.000Z';

test('role checks, scoped invitations, redacted exam roster and concurrent last seat', async t => {
    const { classroom, add, service } = await fixture(t);
    const { teacher, alice, bob, classid, subjectid, code } = await classroom();
    const other = await add('external');
    await other.request('invitation/update', { code }, 409);
    await alice.request('invitation/update', { code });
    await other.request('classes/get', { classid }, 403);
    await other.request('classes/add', { name: 'Denied' }, 403);
    const invite = await teacher.request('invitation/add', { targetid: classid, for: 'class', joinAs: 'teacher', maxUsage: 1 });
    await other.request('invitation/update', { code: invite.data }, 403);
    const second = await add('colleague', 'teacher');
    await second.request('invitation/update', { code: invite.data });
    const lesson = { classid, subjectid, date, time: '09:00', title: 'Drawing', isExam: true, isScheduled: true };
    await alice.request('classes/lessons/add', lesson, 403);
    const { data: hidden } = await second.request('classes/lessons/add', { ...lesson, audience: [alice.member] });
    await bob.request('classes/lessons/get', { lessonid: hidden }, 404);
    const own = await alice.request('classes/lessons/get', { lessonid: hidden });
    assert.equal(own.data.audience, undefined);
    assert.deepEqual((await bob.request('classes/lessons/get', { subjectid })).data, []);
    const { data: lessonid } = await teacher.request('classes/lessons/add', lesson);
    const schedule = { lessonid, dates: [{ day, students: [], availability: 1 }], lock: false, exclude: [] };
    await teacher.request('classes/scheduled/add', schedule);
    const bookings = await Promise.all([alice, bob].map(user => user.request('classes/scheduled/update', { day, lessonid }, 0)));
    assert.deepEqual(bookings.map(entry => entry.status).sort(), [200, 409]);
    const original = (await get(service, 'schedules', lessonid)).data.dates[0];
    assert.equal(original.students.length, 1);
    const loser = bookings[0].status === 409 ? alice : bob;
    assert.deepEqual((await loser.request('classes/scheduled/get', { lessonid })).data.dates[0].students, [1]);
    await teacher.request('classes/scheduled/add', { ...schedule, _revision: 1 }, 409);
    await amend(service, 'classes', classid, data => ({ ...data, students: [] }));
    await alice.request('classes/subjects/get', { subjectid }, 403);
});

test('grade, attendance and communication responses stay private within a class', async t => {
    const { classroom } = await fixture(t);
    const { teacher, alice, bob, classid, subjectid } = await classroom();
    const grade = { classid, subjectid, userid: alice.member, title: 'Analysis', grade: 9 };
    await alice.request('classes/grades/add', grade, 403);
    await teacher.request('classes/grades/add', { ...grade, grade: 11 }, 400);
    await teacher.request('classes/grades/add', grade);
    await bob.request('classes/grades/get', { classid, userid: alice.member }, 403);
    const mine = (await alice.request('classes/grades/get', { classid })).data;
    assert.equal(mine[0].grade, 9);
    assert.equal((await get(alice.client, 'grades', mine[0]._id)).data.maximum, 10);
    const presence = { classid, date, marks: { [alice.member]: 'late', [bob.member]: 'absent' }, _revision: 0 };
    await teacher.request('classes/attendance/update', presence);
    await teacher.request('classes/attendance/update', presence, 409);
    await alice.request('classes/attendance/update', presence, 403);
    const attendance = await bob.request('classes/attendance/get', { classid });
    assert.equal(attendance.data[0].status, 'absent');
    assert.ok(!JSON.stringify(attendance).includes(alice.member));
    const { data: comunicationid } = await teacher.request('classes/comunications/add', {
        classid, title: 'Field trip', requiresConfirmation: true, confirmationType: 'message',
    });
    await alice.request('classes/comunications/responses/add', { comunicationid, message: 'Attending' });
    assert.deepEqual((await bob.request('classes/comunications/get', { comunicationid })).data.responses, []);
    assert.equal((await teacher.request('classes/comunications/get', { comunicationid })).data.responses.length, 1);
});

test('a private assignment is retry-safe, conflict checked and never returned to a peer', async t => {
    const { add, service } = await fixture(t);
    const alice = await add('first');
    const bob = await add('second');
    const profile = (await alice.request('account/get')).data;
    assert.equal(profile.userInfo.username, 'first');
    assert.equal(profile.name, 'Sample first');
    const entry = { id: randomUUID(), category: 'planner', kind: 'exam', classid: '', subjectid: '',
        title: 'Review', date: day, _revision: 0, _mutation: randomUUID() };
    assert.equal((await alice.request('personal/update', entry)).revision, 1);
    assert.equal((await alice.request('personal/update', entry)).revision, 1);
    await alice.request('personal/update', { ...entry, _mutation: randomUUID() }, 409);
    assert.deepEqual((await bob.request('personal/list', { category: 'planner' })).data, []);
    await bob.request('personal/get', entry, 404);
    assert.ok(!Array.from(service.store.keys()).some(key => key.includes(entry.id)));
    const options = await alice.request('account/sync', null);
    await alice.request('account/sync', { data: { ...options.data, planner: false }, revision: options.revision });
    await alice.request('personal/update', entry, 403);
    await alice.request('personal/list', entry, 403);
    await alice.request('account/get', {}, 403, { Origin: 'https://other.invalid' });
});

test('direct chats respect current friendship and class feeds check the active roster', async t => {
    const { classroom, add } = await fixture(t);
    const { alice, bob, classid } = await classroom();
    const other = await add('external');
    const message = { kind: 'direct', target: bob.subject, id: randomUUID(), text: 'Example message' };
    await alice.request('chat/send', message, 403);
    alice.friends.add(bob.subject);
    bob.friends.add(alice.subject);
    await alice.request('chat/send', message);
    await alice.request('chat/send', message);
    await alice.request('chat/send', { ...message, text: 'Changed' }, 409);
    const messages = await bob.request('chat/messages', { kind: 'direct', target: alice.subject });
    assert.equal(messages.messages.length, 1);
    assert.equal(messages.messages[0].mine, false);
    bob.friends.clear();
    await bob.request('chat/messages', { kind: 'direct', target: alice.subject }, 403);
    await alice.request('chat/send', { ...message, kind: 'class', target: classid });
    await other.request('chat/messages', { kind: 'class', target: classid }, 403);
});
