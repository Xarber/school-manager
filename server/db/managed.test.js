const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');
const { fixture } = require('./testApi');
const { get, amend } = require('./records');

const date = '2099-01-08';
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
    const flagged = await bob.request('classes/comunications/get', { comunicationid, populate: ['responses.user'] });
    assert.deepEqual(flagged.data.responses, []);
    const detail = await teacher.request('classes/comunications/get', { comunicationid });
    assert.equal(detail.data.responses.length, 1);
    assert.equal(detail.onlineOnly, true);
    const summary = await teacher.request('classes/comunications/get', { comunicationid, summary: true });
    assert.deepEqual(summary.data.responses, []);
    assert.equal(JSON.stringify(summary).includes('Attending'), false);
    await teacher.request('classes/comunications/responses/add', { comunicationid, message: 'Test' }, 403);
    await alice.request('classes/comunications/responses/add', { comunicationid, message: 'Again' }, 409);
    await bob.request('classes/comunications/responses/add', { comunicationid, state: true }, 400);
    const decision = (await teacher.request('classes/comunications/add', {
        classid, title: 'Consent', confirmationType: 'accept', requiresConfirmation: true,
    })).data;
    await bob.request('classes/comunications/responses/add', { comunicationid: decision, state: true, message: 'extra' }, 400);
    await bob.request('classes/comunications/responses/add', { comunicationid: decision, state: false });
    assert.equal((await bob.request('classes/comunications/get', { comunicationid: decision })).data.responses[0].state, false);
});

test('a queued notice response is tied to one student, answer and displayed version', async t => {
    const { classroom } = await fixture(t);
    const { teacher, alice, bob, classid } = await classroom();
    const fields = { classid, title: 'Field trip', content: 'Friday', requiresConfirmation: true };
    const root = 'classes/comunications/';
    const { data: comunicationid } = await teacher.request(root + 'add', fields);
    const { data: notice } = await alice.request(root + 'get', { comunicationid, summary: true });
    const reply = { comunicationid, _mutation: randomUUID(), _revision: notice._revision, state: true };
    const path = root + 'responses/submit';
    await teacher.request(path, reply, 403);
    await alice.request(path, { ...reply, _revision: undefined }, 409);
    await alice.request(path, { ...reply, _mutation: 'invalid' }, 400);
    const attempts = await Promise.all([alice.request(path, reply), alice.request(path, reply)]);
    for (const result of attempts) assert.equal(result.receipt, reply._mutation);
    await alice.request(path, { ...reply, state: false }, 409);
    await alice.request(path, { ...reply, _mutation: randomUUID() }, 409);
    await alice.request(root + 'responses/add', { comunicationid, state: true }, 409);
    const detail = await teacher.request(root + 'get', { comunicationid });
    assert.equal(detail.data.responses.length, 1);
    assert.ok(!JSON.stringify(detail).includes(reply._mutation));
    assert.ok(!detail.data.responses[0].previousVersion);

    await teacher.request(root + 'update', { ...fields, content: 'Monday', comunicationid, _revision: notice._revision });
    const changed = await bob.request(path, reply, 409);
    assert.equal(changed.code, 'NOTICE_CHANGED');
    const latest = (await bob.request(root + 'get', { comunicationid })).data;
    assert.deepEqual(latest.responses, []);
    assert.equal((await teacher.request(root + 'get', { comunicationid })).data.responses[0].previousVersion, true);
    await bob.request(path, { ...reply, state: false, _revision: latest._revision });
    const own = (await bob.request(root + 'get', { comunicationid })).data.responses;
    assert.equal(own.length, 1);
    assert.equal(own[0].state, false);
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
    const saved = await alice.request('personal/update', entry);
    assert.equal(saved.revision, 1);
    const retry = await alice.request('personal/update', { ...entry, title: 'Unconfirmed edit' });
    assert.equal(retry.revision, 1);
    assert.deepEqual(retry.data, saved.data);
    assert.equal(retry.data.title, entry.title);
    assert.ok(!('lastEdit' in retry.data));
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

test('message removal rechecks the thread, the author and the displayed revision', async t => {
    const { classroom } = await fixture(t);
    const { teacher, alice, bob, classid } = await classroom();
    const room = { kind: 'class', target: classid };
    const outgoing = { ...room, text: 'Class reminder', id: randomUUID() };
    const { message } = await alice.request('chat/send', outgoing);
    const remove = { ...room, id: message.id, revision: message.revision };
    await bob.request('chat/remove', remove, 403);
    await teacher.request('chat/remove', { ...remove, revision: 0 }, 409);
    await teacher.request('chat/remove', remove);
    const [redacted] = (await alice.request('chat/messages', room)).messages;
    assert.equal(redacted.removed, true);
    for (const key of ['text', 'username', 'sender']) assert.equal(key in redacted, false);
    await alice.request('chat/send', outgoing, 409);
    alice.friends.add(bob.subject);
    bob.friends.add(alice.subject);
    const direct = { ...outgoing, kind: 'direct', target: bob.subject };
    const result = await alice.request('chat/send', direct);
    const deleteDirect = { ...direct, id: result.message.id, revision: result.message.revision };
    await bob.request('chat/remove', { ...deleteDirect, target: alice.subject }, 403);
    await alice.request('chat/remove', deleteDirect);
});

test('family reports require explicit class approval and stop on departure or revocation', async t => {
    const { classroom, add, service } = await fixture(t);
    const { teacher, alice, bob, classid, subjectid } = await classroom();
    const guardian = await add('guardian');
    const { code } = await alice.request('family/invite');
    const { id } = await guardian.request('family/request', { code });
    await bob.request('family/request', { code }, 403);
    await guardian.request('family/report', { id }, 403);
    const grant = { id, revision: 1, status: 'approved', classes: [classid] };
    await guardian.request('family/update', grant, 403);
    await alice.request('family/update', { ...grant, classes: [bob.member] }, 403);
    const pending = (await alice.request('family/list')).links[0];
    assert.equal(pending.name.username, guardian.subject);
    await alice.request('family/update', grant);
    await teacher.request('classes/grades/add', { classid, subjectid, userid: alice.member, title: 'Geometry', grade: 9 });
    await teacher.request('classes/grades/add', { classid, subjectid, userid: bob.member, title: 'Reading', grade: 8 });
    await guardian.request('classes/get', { classid }, 403);
    const { data } = await guardian.request('family/report', { id });
    assert.equal(data[0].grades.length, 1);
    assert.equal(data[0].grades[0].title, 'Geometry');
    assert.ok(!JSON.stringify(data).includes(teacher.member));
    await amend(service, 'classes', classid, cls => ({ ...cls, students: [bob.member] }));
    assert.deepEqual((await guardian.request('family/report', { id })).data, []);
    await alice.request('family/update', { id, revision: 2, status: 'revoked' });
    await guardian.request('family/report', { id }, 403);
    await alice.request('family/update', grant, 409);
});

test('app administrators review teachers, feedback and directory metadata without class access', async t => {
    const { classroom, add } = await fixture(t);
    const { alice, bob, classid } = await classroom();
    const admin = await add('admin', 'admin');
    await alice.request('management/teacher', { reason: 'Faculty approval requested' });
    await alice.request('management/teacher', { reason: 'Duplicate request' }, 409);
    await bob.request('management/directory', { kind: 'requests' }, 403);
    const [request] = (await admin.request('management/directory', { kind: 'requests' })).data;
    await admin.request('management/action', { ...request, kind: 'requests', action: 'approve' });
    assert.equal((await alice.request('management/teacher', null)).role, 'teacher');
    await alice.request('classes/add', { name: 'Group 8' });
    const [entry] = (await admin.request('management/directory', { kind: 'classes', query: 'Group 4' })).data;
    assert.deepEqual(Object.keys(entry).sort(), ['archived', 'id', 'name', 'revision']);
    await admin.request('classes/get', { classid }, 403);
    await admin.request('management/action', { ...entry, kind: 'classes', action: 'archive' });
    await bob.request('classes/get', { classid }, 403);
    await admin.request('management/action', { ...entry, kind: 'classes', action: 'restore' }, 409);
    await admin.request('management/action', { ...entry, kind: 'classes', action: 'restore', revision: entry.revision + 1 });
    await bob.request('classes/get', { classid });
    await alice.request('management/feedback', { category: 'feature', text: 'Classroom reminder' });
    const [feedback] = (await admin.request('management/directory', { kind: 'feedback' })).data;
    assert.equal(feedback.detail, 'Classroom reminder');
    await admin.request('management/action', { ...feedback, kind: 'feedback', action: 'resolve' });
    const [user] = (await admin.request('management/directory', { kind: 'accounts', query: bob.subject })).data;
    assert.equal(user.name, bob.subject);
    await admin.request('management/action', { ...user, kind: 'accounts', action: 'disable' });
    await bob.request('account/get', {}, 403);
});

test('retry-safe grading preserves scale, withdrawal propagates and attendance edits retain other students', async t => {
    const { classroom, service } = await fixture(t);
    const { teacher, alice, bob, classid, subjectid } = await classroom();
    const grade = { classid, subjectid, userid: alice.member, title: 'Geometry', grade: 9, _mutation: randomUUID() };
    const { data: gradeid } = await teacher.request('classes/grades/add', grade);
    assert.equal((await teacher.request('classes/grades/add', grade)).data, gradeid);
    await teacher.request('classes/grades/add', { ...grade, grade: 8 }, 409);
    assert.equal((await alice.request('classes/grades/get', { classid })).data.length, 1);
    await amend(service, 'subjects', subjectid, data => ({ ...data, maxgrade: 100 }));
    await teacher.request('classes/grades/update', { classid, gradeid, grade: 50, _revision: 1 }, 400);
    await teacher.request('classes/grades/update', { classid, gradeid, grade: 8, _revision: 1 });
    await teacher.request('classes/grades/delete', { classid, gradeid, _revision: 1 }, 409);
    await teacher.request('classes/grades/delete', { classid, gradeid, _revision: 2 });
    assert.deepEqual((await alice.request('classes/grades/get', { classid })).data, []);
    assert.deepEqual((await get(alice.client, 'grades', gradeid)).data, { archived: true, _revision: 3 });

    const record = { classid, date, marks: { [alice.member]: 'late' }, _revision: 0 };
    await teacher.request('classes/attendance/update', record);
    await teacher.request('classes/attendance/update', { ...record, _revision: 1, marks: { [bob.member]: 'excused' } });
    assert.equal((await alice.request('classes/attendance/get', { classid })).data[0].status, 'late');
    assert.equal((await bob.request('classes/attendance/get', { classid })).data[0].status, 'excused');
});

test('delayed grades keep the confirmed scale, student and revision across retries', async t => {
    const { classroom, service } = await fixture(t);
    const { teacher, alice, bob, classid, subjectid } = await classroom();
    const path = 'classes/grades/submit';
    const input = { classid, subjectid, userid: alice.member, title: 'Geometry', grade: 9, expectedMaximum: 10,
        type: 'written', description: 'Good work', _mutation: randomUUID() };
    await teacher.request(path, { ...input, _mutation: undefined }, 400);
    await teacher.request(path, { ...input, expectedMaximum: 100 }, 409);
    await teacher.request(path, { ...input, _revision: 0 }, 400);
    await alice.request(path, input, 403);
    const receipts = await Promise.all([teacher.request(path, input), teacher.request(path, input)]);
    assert.ok(receipts.every(result => result.receipt === input._mutation));
    const results = async () => (await alice.request('classes/grades/get', { classid })).data;
    const rows = await results();
    assert.equal(rows.length, 1);
    const edit = { ...input, gradeid: rows[0]._id, grade: 8, _revision: 1, _mutation: randomUUID() };
    await teacher.request(path, { ...edit, userid: bob.member }, 409);
    await teacher.request(path, { ...edit, subjectid: 'other' }, 409);
    await teacher.request(path, { ...edit, expectedMaximum: 5 }, 409);
    assert.equal((await teacher.request(path, edit)).receipt, edit._mutation);
    assert.equal((await teacher.request(path, edit)).receipt, edit._mutation);
    await teacher.request(path, { ...edit, grade: 7 }, 409);
    const [current] = await results();
    assert.equal(current.grade, 8);
    assert.equal(current._revision, 2);
    assert.equal(current.retryKey, undefined);
    assert.equal((await get(alice.client, 'grades', current._id)).data.retryKey, undefined);
    await teacher.request('classes/grades/update', { classid, gradeid: current._id, grade: 7, _revision: 2 });
    await teacher.request(path, edit, 409);
    await amend(service, 'classes', classid, group => ({ ...group, students: [bob.member] }));
    await teacher.request(path, { ...edit, _revision: 3 }, 403);
    await teacher.request(path, input, 403);
});

test('offline attendance never overwrites unseen marks and rechecks the whole group on delivery', async t => {
    const { classroom, service } = await fixture(t);
    const { teacher, alice, bob, classid } = await classroom();
    const path = 'classes/attendance/submit';
    const visit = async () => (await teacher.request('classes/attendance/get', { classid, date })).data;
    const first = { classid, date, _revision: 0, marks: { [alice.member]: 'late' }, _mutation: randomUUID() };
    await teacher.request(path, { ...first, marks: {} }, 400);
    await teacher.request(path, { ...first, emptyOnly: true }, 400);
    await teacher.request(path, { ...first, _revision: undefined }, 400);
    await alice.request(path, first, 403);
    assert.equal((await teacher.request(path, first)).receipt, first._mutation);
    assert.equal((await teacher.request(path, first)).receipt, first._mutation);
    const second = { classid, date, emptyOnly: true, marks: { [bob.member]: 'absent' }, _mutation: randomUUID() };
    await teacher.request(path, { ...second, marks: { ...second.marks, [alice.member]: 'present' } }, 409);
    assert.deepEqual((await visit()).marks, first.marks);
    await teacher.request(path, { ...first, marks: second.marks }, 409);
    assert.equal((await teacher.request(path, second)).receipt, second._mutation);
    assert.equal((await teacher.request(path, second)).receipt, second._mutation);
    const both = await visit();
    assert.deepEqual(both.marks, { ...first.marks, ...second.marks });
    assert.equal(both._revision, 2);
    assert.equal(both.retryKey, undefined);
    await teacher.request(path, first, 409);
    const change = { ...first, marks: { [alice.member]: 'excused' }, _revision: 2, _mutation: randomUUID() };
    await teacher.request(path, change);
    const report = (await alice.request('classes/attendance/get', { classid })).data;
    assert.equal(report[0].status, 'excused');
    assert.ok(!JSON.stringify(report).includes(bob.member));
    await amend(service, 'classes', classid, group => ({ ...group, students: [alice.member] }));
    await teacher.request(path, second, 403);
    await amend(service, 'classes', classid, group => ({ ...group, archived: true }));
    await teacher.request(path, change, 403);
});

test('one teacher can teach several groups, subject teams must come from the current class', async t => {
    const { classroom, add } = await fixture(t);
    const { teacher, alice, classid, subjectid } = await classroom();
    const second = await add('other-teacher', 'teacher');
    const invite = await teacher.request('invitation/add', { targetid: classid, for: 'class', joinAs: 'teacher', maxUsage: 1 });
    await second.request('invitation/update', { code: invite.data });
    const { data: subject } = await second.request('classes/subjects/get', { subjectid });
    const edit = { subjectid, _revision: subject._revision, teacher: [teacher.member, second.member] };
    await teacher.request('classes/subjects/update', { ...edit, teacher: [teacher.member, alice.member] }, 400);
    await alice.request('classes/subjects/update', edit, 403);
    const { data } = await second.request('classes/subjects/update', edit);
    assert.deepEqual(data.teacher, edit.teacher);
    const { data: another } = await second.request('classes/add', { name: 'Group 5' });
    const groups = (await second.request('account/get')).data.classes;
    assert.ok(groups.includes(another) && groups.includes(classid));
    await second.request('classes/subjects/add', { classid: another, name: 'English', gradeType: 'points',
        maxgrade: 10, teacher: edit.teacher }, 400);
});

test('moving an exam seat is atomic and stale cancellation, hidden exams and closed schedules are rejected', async t => {
    const { classroom } = await fixture(t);
    const { teacher, alice, bob, classid, subjectid } = await classroom();
    const lesson = { classid, subjectid, date, time: '09:00', title: 'Geometry', isExam: true, isScheduled: true };
    const { data: lessonid } = await teacher.request('classes/lessons/add', { ...lesson, audience: [alice.member] });
    const read = 'classes/scheduled/get';
    const book = 'classes/scheduled/update';
    const save = 'classes/scheduled/add';
    const empty = (await teacher.request(read, { lessonid })).data;
    assert.equal(empty._revision, 0);
    const next = day.replace('T09', 'T10');
    const past = '2020-01-01T10:00:00.000Z';
    const dates = [day, next, past].map(time => ({ day: time, students: [], availability: 1 }));
    await teacher.request(save, { ...empty, lessonid, dates: [{ ...dates[0], students: [bob.member] }] }, 400);
    await teacher.request(save, { ...empty, lessonid, dates });
    await bob.request(read, { lessonid }, 404);
    await bob.request(book, { lessonid, day }, 404);
    await alice.request(book, { lessonid, day: past }, 403);
    await alice.request(book, { lessonid, day });
    await alice.request(book, { lessonid, day: next }, 409);
    await alice.request(book, { lessonid, day: next, previousDay: day });
    await alice.request(book, { lessonid, day: null, previousDay: day }, 409);
    const current = (await teacher.request(read, { lessonid })).data;
    assert.deepEqual(current.dates.map(slot => slot.students.length), [0, 1, 0]);
    const closed = (await teacher.request(save, { ...current, lessonid, lock: true })).data;
    await alice.request(book, { lessonid, day: null, previousDay: next }, 403);
    await teacher.request(save, { ...closed, lessonid, lock: false });
    await alice.request(book, { lessonid, day: null, previousDay: next });
    const final = (await alice.request(book, { lessonid, day: null, previousDay: next })).data;
    assert.ok(final.dates.every(slot => !slot.students.length));
});

test('a full slot never costs a student their existing reservation', async t => {
    const { classroom } = await fixture(t);
    const { teacher, alice, bob, classid, subjectid } = await classroom();
    const { data: lessonid } = await teacher.request('classes/lessons/add', {
        classid, subjectid, date, time: '09:00', title: 'Geometry', isExam: true, isScheduled: true,
    });
    const next = day.replace('T09', 'T10');
    const dates = [day, next].map((time, index) => ({ day: time, students: [index ? bob.member : alice.member], availability: 1 }));
    await teacher.request('classes/scheduled/add', { lessonid, dates, lock: false, exclude: [] });
    await alice.request('classes/scheduled/update', { lessonid, previousDay: day, day: next }, 409);
    assert.deepEqual((await teacher.request('classes/scheduled/get', { lessonid })).data.dates, dates);
});

test('older four-group invitation codes retain limits, teacher checks and expiry', async t => {
    const { classroom, service, add } = await fixture(t);
    const { classid, teacher, bob } = await classroom();
    const guest = await add('new');
    const code = '1234-5678-90AB-CDEF';
    const old = { targetid: classid, author: teacher.member, joinAs: 'teacher', for: 'class', reserved: [],
        used: 0, maxUsage: 1, code, addedAt: new Date().toISOString() };
    await service.records.put('invitations', code, { data: old, public: false }, { revision: 0 });
    await guest.request('invitation/update', { code }, 403);
    await amend(service, 'invitations', code, data => ({ ...data, joinAs: 'student' }));
    await bob.request('invitation/update', { code }, 409);
    assert.equal((await get(service, 'invitations', code)).data.used, 0);
    assert.equal((await guest.request('invitation/get', { code: code.toLowerCase() })).data.joinAs, 'student');
    await guest.request('invitation/update', { code });
    await guest.request('invitation/update', { code });
    assert.equal((await get(service, 'invitations', code)).data.used, 1);
    await amend(service, 'invitations', code, data => ({ ...data, addedAt: new Date(0).toISOString() }));
    await guest.request('invitation/get', { code }, 404);
    await guest.request('invitation/get', { code: code + '-1234' }, 400);
});

test('weekly schedules use class subjects, reject overlaps and never replace a newer revision', async t => {
    const { classroom } = await fixture(t);
    const { teacher, alice, classid, subjectid } = await classroom();
    const { data: group } = await teacher.request('classes/get', { classid });
    const first = { startTime: '08:00:00', endTime: '09:00:00', subjects: [subjectid] };
    const next = { startTime: '09:00', endTime: '10:00', subjects: [subjectid, subjectid] };
    const change = hours => ({ classid, _mutation: randomUUID(), _revision: group._revision, schedule: [{ day: 2, hours }] });
    await alice.request('classes/update', change([first]), 403);
    await teacher.request('classes/update', change([first, { ...next, startTime: '08:59' }]), 400);
    await teacher.request('classes/update', change([{ ...first, subjects: [classid] }]), 400);
    const saved = await teacher.request('classes/update', change([next, first]));
    assert.equal(saved.data.schedule[0].hours[0].startTime, '08:00:00');
    assert.deepEqual(saved.data.schedule[0].hours[1].subjects, [subjectid]);
    await teacher.request('classes/update', change([]), 409);
    assert.equal((await alice.request('classes/get', { classid })).data.schedule[0].hours.length, 2);
});

test('only teachers can save standard periods and a week in one revision', async t => {
    const { classroom } = await fixture(t);
    const { teacher, alice, classid, subjectid } = await classroom();
    const read = async actor => (await actor.request('classes/get', { classid })).data;
    const initial = await read(teacher);
    assert.deepEqual(initial.standardPeriods, []);
    const first = { startTime: '08:00', endTime: '08:55', days: [1, 2, 4] };
    const next = { startTime: '09:00', endTime: '09:55', days: [1, 2, 3] };
    const schedule = [{ day: 1, hours: [{ startTime: '08:00', endTime: '08:55', subjects: [subjectid] }] }];
    const save = standardPeriods => ({
        classid, _mutation: randomUUID(), _revision: initial._revision, schedule, standardPeriods,
    });
    const path = 'classes/update';
    await alice.request(path, save([first]), 403);
    for (const invalid of [
        [{ ...first, days: [] }], [{ ...first, days: [7] }], [{ ...first, days: [1, 1] }],
        [{ ...first, startTime: '25:01' }], [{ ...first, endTime: first.startTime }],
        [first, { ...next, startTime: '08:54' }], [first, { ...first, days: [3] }],
    ]) await teacher.request(path, save(invalid), 400);
    assert.equal((await read(teacher))._revision, initial._revision);

    const other = { startTime: '08:15', endTime: '09:15', days: [0] };
    const saved = await teacher.request(path, save([next, first, other]));
    assert.deepEqual(saved.data.standardPeriods, [first, other, next]);
    assert.deepEqual((await read(teacher)).standardPeriods, [first, other, next]);
    assert.equal((await read(alice)).standardPeriods, undefined);
    assert.deepEqual((await read(alice)).schedule[0].hours, schedule[0].hours);
    await teacher.request(path, save([]), 409);

    // Clearing the template never removes a published class.
    const cleared = await teacher.request(path, { classid, _revision: saved.revision, standardPeriods: [] });
    assert.deepEqual(cleared.data.standardPeriods, []);
    assert.deepEqual(cleared.data.schedule[0].hours, schedule[0].hours);
});

test('class materials keep one live revision in the register and the resource library', async t => {
    const { classroom, add, service } = await fixture(t);
    const { teacher, alice, classid, subjectid } = await classroom();
    const outsider = await add('outsider');
    const fields = { classid, title: 'Examples', type: 'link', url: 'https://example.test/one' };
    const route = 'classes/materials/';
    const list = async () => {
        const page = await alice.request('resources/list', { classid });
        assert.equal(page.classMaterials, true);
        return page.resources;
    };
    const subjects = async () => (await alice.request(route + 'get', { subjectid })).data;
    await alice.request(route + 'add', fields, 403);
    await outsider.request(route + 'get', { classid }, 403);
    await teacher.request(route + 'add', { ...fields, url: 'https://user@example.test/' }, 400);
    const { data: first } = await teacher.request(route + 'add', fields);
    const second = { ...fields, subjectid, title: 'The full name of this subject resource is longer than fifty characters',
        _mutation: randomUUID(), url: 'https://example.test/two' };
    const { data: materialid } = await teacher.request(route + 'add', second);
    assert.equal((await teacher.request(route + 'add', second)).data, materialid);
    assert.deepEqual((await alice.request(route + 'get', { classid })).data.map(row => row._id), [first, materialid]);
    assert.deepEqual((await subjects()).map(row => row._id), [materialid]);
    await alice.request(route + 'get', { subjectid, materialid: first }, 404);
    const before = (await list()).find(row => row.id === materialid);
    assert.equal(before.url, second.url);
    assert.equal(before.subjectid, subjectid);
    const lookup = { classid, resourceId: materialid };
    const summary = await alice.request('resources/list', { ...lookup, summary: true });
    assert.equal(summary.resources.length, 1);
    assert.deepEqual(Object.keys(summary.resources[0]).sort(), ['addedAt', 'description', 'id', 'subjectid', 'title']);
    assert.equal(summary.resources[0].title, second.title);
    await outsider.request('resources/list', lookup, 403);
    await alice.request('resources/list', { ...lookup, resourceId: [materialid] }, 400);
    assert.equal((await list()).length, 2);

    // Reproduce an old migrated snapshot. Edits and removal must never
    // show its previous URL or silently overwrite a more recent edit.
    await amend(service, 'resources-' + classid, materialid, () => ({ ...second, migrated: true }));
    const url = 'https://example.test/revised';
    const updated = await teacher.request(route + 'update', { materialid, url, _revision: before.revision });
    const current = (await list()).find(row => row.id === materialid);
    assert.equal(current.url, url);
    assert.equal(current.revision, updated.revision);
    assert.equal(current._mutation, undefined);
    const removal = { classid, id: materialid, revision: current.revision };
    await teacher.request('resources/delete', { ...removal, revision: before.revision }, 409);
    await alice.request('resources/delete', removal, 403);
    await teacher.request('resources/delete', removal);
    await alice.request('resources/list', lookup, 404);
    assert.deepEqual(await subjects(), []);
    assert.deepEqual((await list()).map(row => row.id), [first]);
    await alice.request(route + 'get', { materialid }, 404);
    const trash = (await teacher.request('classes/trash', { classid })).data;
    const removed = trash.find(row => row.id === materialid);
    assert.equal(removed.kind, 'materials');
    await teacher.request(route + 'restore', { materialid, _revision: removed._revision });
    assert.equal((await list()).find(row => row.id === materialid).url, url);
    const restored = (await subjects())[0];
    await teacher.request(route + 'delete', { materialid, _revision: restored._revision });
    assert.deepEqual((await list()).map(row => row.id), [first]);
    await amend(service, 'classes', classid, data => ({ ...data, material: [] }));
    assert.deepEqual(await list(), []);
});
