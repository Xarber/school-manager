const assert = require('node:assert/strict');
const test = require('node:test');
const { fixture } = require('./testApi');
const { phaseFor, mayBook, advance } = require('./bookingPolicy');

const date = '2099-01-08';
const day = date + 'T09:00:00.000Z';
const lesson = { date, time: '09:00', title: 'Geometry', isExam: true, isScheduled: true };
const dates = [{ day, students: [], availability: 3 }];

async function roster(t) {
    const { classroom } = await fixture(t);
    const group = await classroom();
    const { teacher, classid, alice } = group;
    const set = async students => {
        const { _revision } = await teacher.request('classes/priority/get', { classid });
        return teacher.request('classes/priority/update', { classid, students, _revision });
    };
    await set([alice.member]);
    return { ...group, set };
}

test('priority is class specific, private and revision checked', async t => {
    const { teacher, alice, bob, classid } = await roster(t);
    const state = await teacher.request('classes/priority/get', { classid });
    assert.deepEqual(state.students, [alice.member]);
    for (const actor of [alice, bob]) {
        await actor.request('classes/priority/get', { classid }, 403);
        await actor.request('classes/priority/update', { classid, students: [], _revision: state._revision }, 403);
    }
    for (const actor of [teacher, alice, bob]) {
        const { data } = await actor.request('classes/get', { classid });
        assert.ok(!('priorityStudents' in data));
    }
    const change = { classid, students: [], _revision: state._revision };
    await teacher.request('classes/priority/update', { ...change, students: [teacher.member] }, 400);
    await teacher.request('classes/priority/update', change);
    await teacher.request('classes/priority/update', change, 409);
});

test('exclusive homework, lessons and exams are checked on all reads, bookings and grade issuance', async t => {
    const { teacher, alice, bob, classid, subjectid, set } = await roster(t);
    const base = { classid, subjectid, priorityOnly: true };
    const { data: homeworkid } = await teacher.request('classes/homework/add', { ...base, title: 'Proof', dueDate: day });
    const { data: lessonid } = await teacher.request('classes/lessons/add', { ...base, ...lesson });
    const { data: seminar } = await teacher.request('classes/lessons/add', { ...base, ...lesson, isExam: false });
    await teacher.request('classes/lessons/add', { ...base, ...lesson, audience: [bob.member] }, 400);
    const save = { lessonid, dates, lock: false, exclude: [] };
    await teacher.request('classes/scheduled/add', { ...save, dates: [{ ...dates[0], students: [bob.member] }] }, 400);
    await teacher.request('classes/scheduled/add', save);
    const own = await alice.request('classes/homework/get', { homeworkid });
    assert.equal(own.onlineOnly, true);
    assert.ok(!('priorityOnly' in own.data) && !('audience' in own.data));
    const subject = (await alice.request('classes/subjects/get', { subjectid })).data;
    assert.deepEqual(subject.homework, [homeworkid]);
    assert.deepEqual(subject.lessons, [lessonid, seminar]);
    const grade = { classid, subjectid, userid: bob.member, title: 'Result', grade: 9, type: 'written' };
    await teacher.request('classes/grades/add', { ...grade, homeworkid }, 400);
    await teacher.request('classes/grades/add', { ...grade, examid: lessonid }, 400);
    const denied = async actor => {
        await actor.request('classes/homework/get', { homeworkid }, 404);
        await actor.request('classes/lessons/get', { lessonid: seminar }, 404);
        await actor.request('classes/scheduled/get', { lessonid }, 404);
        await actor.request('classes/scheduled/update', { lessonid, day }, 404);
        for (const kind of ['lessons', 'homework']) {
            assert.deepEqual((await actor.request('classes/' + kind + '/get', { subjectid })).data, []);
            assert.deepEqual((await actor.request('classes/subjects/get', { subjectid })).data[kind], []);
        }
    };
    await denied(bob);
    await set([]);
    await denied(alice);
    await teacher.request('classes/lessons/add', { ...base, ...lesson }, 400);
});

test('the first booking opens general access early and a cancellation does not close it', async t => {
    const { teacher, alice, bob, classid, subjectid } = await roster(t);
    const { data: lessonid } = await teacher.request('classes/lessons/add', { ...lesson, classid, subjectid });
    const save = 'classes/scheduled/add';
    const book = 'classes/scheduled/update';
    const read = 'classes/scheduled/get';
    const initial = { lessonid, dates, lock: false, exclude: [], campaign: { opensAt: day.replace('T09', 'T08') } };
    const { data } = await teacher.request(save, initial);
    assert.equal(data.phase, 'scheduled');
    await alice.request(book, { lessonid, day }, 403);
    await bob.request(book, { lessonid, day }, 403);
    const opensAt = new Date(Date.now() - 10_000).toISOString();
    await teacher.request(save, { ...data, lessonid, campaign: { opensAt, priorityReminderMinutes: 1 } }, 400);
    const open = await teacher.request(save, { ...data, lessonid, campaign: { opensAt } });
    assert.equal(open.data.phase, 'priority');
    const waiting = (await bob.request(read, { lessonid })).data;
    assert.equal(waiting.allowed, false);
    assert.ok(waiting.next > Date.now());
    for (const key of ['phase', 'campaign', 'coordinator', 'priorityStudents']) assert.ok(!(key in waiting));
    await bob.request(book, { lessonid, day, allowed: true, phase: 'general' }, 403);
    await alice.request(book, { lessonid, day });
    assert.equal((await bob.request(read, { lessonid })).data.allowed, true);
    await alice.request(book, { lessonid, day: null, previousDay: day });
    await bob.request(book, { lessonid, day });
    await alice.request(book, { lessonid, day });
    const complete = (await teacher.request(read, { lessonid })).data;
    assert.equal(complete.phase, 'complete');
    assert.equal(complete.awaiting, 0);
    const { data: current } = await teacher.request('classes/lessons/get', { lessonid });
    await teacher.request('classes/lessons/update', { lessonid, _revision: current._revision, hidden: true });
    await alice.request(read, { lessonid }, 404);
    await bob.request(book, { lessonid, day: null, previousDay: day }, 404);
    const hidden = (await teacher.request(read, { lessonid })).data;
    assert.equal(hidden.phase, 'hidden');
    assert.deepEqual(hidden.dates[0].students, [bob.member, alice.member]);
});

test('time boundaries, excluded students, viewers, locks and priority-only visibility', () => {
    const group = { students: ['a', 'b', 'c'], priorityStudents: ['a', 'c', 'viewer'] };
    const campaign = { opensAt: new Date(10_000).toISOString(), priorityWindowMinutes: 5 };
    const schedule = { dates, exclude: ['c'], campaign };
    const before = phaseFor(schedule, lesson, group, 9999);
    assert.equal(before.phase, 'scheduled');
    assert.deepEqual(before.eligible, ['a', 'b']);
    const first = phaseFor(schedule, lesson, group, 10_000);
    assert.equal(mayBook(first, 'a', group), true);
    assert.equal(mayBook(first, 'b', group), false);
    assert.equal(mayBook(first, 'viewer', group), false);
    assert.equal(mayBook(first, 'c', group), false);
    assert.equal(phaseFor(schedule, lesson, group, 309999).phase, 'priority');
    assert.equal(phaseFor(schedule, lesson, group, 310000).phase, 'general');
    const exclusive = phaseFor(schedule, { ...lesson, priorityOnly: true }, group, 310000);
    assert.equal(mayBook(exclusive, 'b', group), false);
    const paused = { ...schedule, lock: true };
    assert.equal(phaseFor(paused, lesson, group, 320000).phase, 'locked');
    assert.equal(phaseFor(paused, { ...lesson, hidden: true }, group, 320000).phase, 'hidden');
    assert.equal(advance(paused, lesson, group, 320000).generalAt, undefined);
    const except = { ...schedule, exclude: ['a', 'c'] };
    assert.equal(advance(except, lesson, group, 10000).generalAt, 10000);
});

test('creating a scheduled lesson publishes the validated slots together', async t => {
    const { teacher, classid, subjectid, alice, bob } = await roster(t);
    const campaign = { opensAt: new Date(Date.now() - 10_000).toISOString() };
    const booking = { dates, exclude: [], lock: false, campaign };
    const fields = { classid, subjectid, ...lesson };
    const add = 'classes/lessons/add';
    await teacher.request(add, { ...fields, booking: { ...booking, dates: [] } }, 400);
    await teacher.request(add, { ...fields, booking: { ...booking, dates: [...dates, ...dates] } }, 400);
    await teacher.request(add, { ...fields, booking: { ...booking, campaign: { opensAt: day } } }, 400);
    assert.deepEqual((await teacher.request('classes/subjects/get', { subjectid })).data.lessons, []);
    const { data: lessonid } = await teacher.request(add, { ...fields, booking });
    const details = (await alice.request('classes/lessons/get', { lessonid })).data;
    const schedule = (await alice.request('classes/scheduled/get', { lessonid })).data;
    assert.equal(details.schedule, schedule._id);
    assert.equal(schedule.allowed, true);
    assert.deepEqual(schedule.dates, dates);
    await bob.request('classes/scheduled/update', { lessonid, day }, 403);
    await alice.request('classes/scheduled/update', { lessonid, day });
    await bob.request('classes/scheduled/update', { lessonid, day });
});

test('hiding the exam or removing priority preserves current seats while blocking new ineligible moves', async t => {
    const { teacher, alice, bob, classid, subjectid, set } = await roster(t);
    const later = day.replace('T09', 'T11');
    const slots = [day, later].map(value => ({ day: value, students: [], availability: 1 }));
    const booking = { dates: slots, lock: false, exclude: [] };
    const { data: lessonid } = await teacher.request('classes/lessons/add', {
        ...lesson, classid, subjectid, priorityOnly: true, booking,
    });
    const read = 'classes/scheduled/get';
    const save = 'classes/scheduled/add';
    const current = (await teacher.request('classes/lessons/get', { lessonid })).data;
    await alice.request('classes/scheduled/update', { lessonid, day });
    await teacher.request('classes/lessons/update', { lessonid, _revision: current._revision, hidden: true });
    const hidden = (await teacher.request(read, { lessonid })).data;
    assert.equal(hidden.phase, 'hidden');
    const { data: paused } = await teacher.request(save, { ...hidden, lessonid, lock: true });
    assert.equal(paused.total, 1);
    assert.deepEqual(paused.dates[0].students, [alice.member]);
    await set([bob.member]);
    await alice.request(read, { lessonid }, 404);
    const { data: reopened } = await teacher.request(save, { ...paused, lessonid, lock: false });
    assert.equal(reopened.awaiting, 1);
    await teacher.request(save, { ...reopened, lessonid,
        dates: [slots[0], { ...slots[1], students: [alice.member] }] }, 400);
    const { data: cleared } = await teacher.request(save, { ...reopened, lessonid, dates: slots });
    assert.equal(cleared.dates[0].students.length, 0);
});

test('schedule revisions cannot introduce an impossible opening or revive a finished exam', async t => {
    const { teacher, classid, subjectid, alice } = await roster(t);
    const { data: lessonid } = await teacher.request('classes/lessons/add', { ...lesson, classid, subjectid });
    const save = 'classes/scheduled/add';
    const initial = { lessonid, dates, lock: false, exclude: [] };
    await teacher.request(save, { ...initial, campaign: { opensAt: day } }, 400);
    const ended = [{ day: '2021-08-03T08:30:00.000Z', availability: 1, students: [] }];
    const { data } = await teacher.request(save, { ...initial, dates: ended });
    assert.equal(data.phase, 'ended');
    const { data: student } = await alice.request('classes/scheduled/get', { lessonid });
    assert.equal(student.allowed, false);
    await teacher.request(save, { ...data, lessonid, dates, campaign: { opensAt: day } }, 400);
});

test('editing classwork keeps bookings and its audience, and rejects stale or destructive changes', async t => {
    const { teacher, classid, subjectid, alice, bob } = await roster(t);
    const booking = { dates, lock: false, exclude: [] };
    const { data: lessonid } = await teacher.request('classes/lessons/add', {
        ...lesson, classid, subjectid, priorityOnly: true, booking,
    });
    const read = 'classes/lessons/get';
    const edit = 'classes/lessons/update';
    await alice.request('classes/scheduled/update', { lessonid, day });
    const { data: current } = await teacher.request(read, { lessonid });
    const change = { lessonid, _revision: current._revision, title: 'Geometry and proof' };
    await alice.request(edit, change, 403);
    const { data } = await teacher.request(edit, change);
    assert.equal(data.priorityOnly, true);
    assert.equal(data.schedule, current.schedule);
    assert.equal(data.title, change.title);
    await teacher.request(edit, change, 409);
    await bob.request(read, { lessonid }, 404);
    await teacher.request(edit, { lessonid, _revision: data._revision, isExam: false }, 409);
    await teacher.request('classes/lessons/delete', { lessonid, _revision: data._revision }, 409);
    const saved = await alice.request('classes/scheduled/get', { lessonid });
    assert.deepEqual(saved.data.dates[0].students, [alice.member]);
    await teacher.request('classes/scheduled/add', {
        lessonid, ...booking, _revision: saved.data._revision, dates: [],
    }, 409);
    await teacher.request('classes/scheduled/delete', { lessonid, _revision: saved.data._revision }, 409);
    await teacher.request('classes/subjects/delete', { subjectid }, 409);
    const canceled = await alice.request('classes/scheduled/update', { lessonid, previousDay: day, day: null });
    await teacher.request('classes/scheduled/delete', { lessonid, _revision: canceled.data._revision });
    assert.equal((await teacher.request(read, { lessonid })).data.scheduled, false);
});

test('teacher proposals recheck the booking phase, roster and each individual seat', async t => {
    const { teacher, alice, bob, classid, subjectid, set } = await roster(t);
    const save = 'classes/scheduled/add';
    const read = 'classes/scheduled/get';
    const seats = [day, day.replace('T09', 'T10')].map(day => ({ day, availability: 1, students: [] }));
    const campaign = { opensAt: new Date(Date.now() - 10_000).toISOString() };
    const { data: lessonid } = await teacher.request('classes/lessons/add', {
        ...lesson, classid, subjectid, booking: { dates: seats, campaign, lock: false, exclude: [] },
    });
    const load = async () => (await teacher.request(read, { lessonid })).data;
    const plan = (previous, review, ids) => ({
        ...previous, lessonid, review,
        dates: seats.map((slot, index) => ({ ...slot, students: ids[index] ? [ids[index]] : [] })),
    });
    const open = await load();
    assert.deepEqual(open.fillCandidates, [alice.member]);
    const publicView = (await bob.request(read, { lessonid })).data;
    for (const field of ['fillCandidates', 'classRevision', 'lessonRevision']) assert.equal(field in publicView, false);
    await bob.request(save, plan(open, 'fill', [bob.member]), 403);
    await teacher.request(save, plan(open, 'fill', [alice.member, bob.member]), 409);
    await set([bob.member]);
    await teacher.request(save, plan(open, 'fill', [alice.member]), 409);
    const fresh = await load();
    assert.deepEqual(fresh.fillCandidates, [bob.member]);
    const { data: first } = await teacher.request(save, plan(fresh, 'fill', [bob.member]));
    assert.deepEqual(first.fillCandidates, [alice.member]);
    const both = plan(first, 'fill', [bob.member, alice.member]);
    const { data: full } = await teacher.request(save, both);
    assert.deepEqual(full.fillCandidates, []);
    const swap = plan(full, 'swap', [alice.member, bob.member]);
    await teacher.request(save, { ...swap, review: 'fill' }, 409);
    await teacher.request(save, plan(full, 'swap', [alice.member]), 409);
    const { data: changed } = await teacher.request(save, swap);
    assert.deepEqual(changed.dates, swap.dates);
    await teacher.request(save, plan(full, 'clear', []), 409);
    assert.deepEqual((await alice.request(read, { lessonid })).data.dates[1].students, [1]);
    const later = plan(changed, 'reschedule', [alice.member, bob.member]);
    later.dates[1].day = '2020-03-16T08:00:00.000Z';
    await teacher.request(save, later, 409);
    later.dates[1].day = day.replace('T09', 'T14');
    const { data: moved } = await teacher.request(save, later);
    assert.deepEqual(moved.dates, later.dates);
    const cleared = { ...moved, review: 'clear', lessonid,
        dates: moved.dates.map((slot, i) => i ? slot : { ...slot, students: [] }) };
    await teacher.request(save, cleared);
    assert.deepEqual((await load()).dates, cleared.dates);
});
