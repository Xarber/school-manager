const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { fixture } = require('./testApi');
const { create, all, get, amend } = require('./records');
const { tick } = require('./pushWorker');
const { bookingNotice, day, minute } = require('./bookingNotices');
const { ticketStatus, payload } = require('./pushTransport');
const { supportedEndpoint } = require('./routes/notifications');

process.env.SCHOOL_PUSH_ENABLED = 'true';
process.env.JWT_SECRET = randomBytes(32).toString('hex');

function address() {
    return { type: 'expo', token: 'ExpoPushToken[' + randomUUID() + ']' };
}

async function register(service, actor, route = address(), locale = 'en') {
    actor.session = { tokenId: randomUUID(), xcenter: true };
    await create(service, 'sessions-' + actor.id, actor.session.tokenId, {
        expiry: Date.now() + 4 * day, createdAt: Date.now(),
    });
    const result = await actor.request('notifications/subscribe', { address: route, locale });
    assert.equal(result.subscribed, true);
    assert.ok(!JSON.stringify(result).includes(route.token));
    return route.token;
}

function inbox() {
    const sent = [];
    return {
        sent, send: async (target, message) => {
            sent.push({ token: target.token, message });
            return { sent: true };
        },
    };
}

test('notification addresses stay sealed and bound to the current user and session', async t => {
    const { add, service } = await fixture(t);
    const first = await add('first');
    const second = await add('second');
    await first.request('notifications', null, 403);
    const route = address();
    await register(service, first, route);
    const [target] = await all(service, 'push-targets');
    assert.ok(!JSON.stringify(target).includes(route.token));
    assert.equal((await all(first.client, 'notification-consent')).length, 1);
    assert.equal((await first.request('notifications', null)).subscribed, true);
    await first.request('notifications/subscribe', { address: route, locale: 'en' });
    assert.equal((await get(service, 'push-targets', target.id)).revision, target.revision);
    await first.request('notifications/subscribe', { address: { type: 'expo', token: 'invalid' }, locale: 'it' }, 400);
    await first.request('notifications/subscribe', { address: route, locale: 'xx' }, 400);
    await register(service, second, route, 'it');
    assert.equal((await first.request('notifications', null)).subscribed, false);
    await first.request('notifications/unsubscribe');
    assert.equal((await second.request('notifications', null)).subscribed, true);
    await second.request('notifications/unsubscribe');
    await second.request('notifications/unsubscribe');
    assert.equal((await all(service, 'push-targets')).length, 0);
    await second.request('notifications/subscribe', { address: route, locale: 'it', rotate: true }, 409);
});

test('delivery accepts only known Web Push hosts and never includes classroom identifiers', () => {
    for (const value of ['http://fcm.googleapis.com/fcm/send/testing', 'https://localhost/device/push',
        'https://fcm.googleapis.com.evil.test/fcm/send/invalid', 'https://user@web.push.apple.com/testing/1234',
        'https://web.push.apple.com:4444/testexample', 'https://[::1]/internal', 'bad url']) {
        assert.equal(supportedEndpoint(value), false);
    }
    assert.equal(supportedEndpoint('https://updates.push.services.mozilla.com/wpush/v2/subscription'), true);
    assert.deepEqual(ticketStatus({ status: 'ok', id: 'ticket' }), { receipt: 'ticket' });
    assert.deepEqual(ticketStatus({ status: 'ok' }), { sent: true });
    assert.deepEqual(ticketStatus({ status: 'error', details: { error: 'DeviceNotRegistered' } }), { gone: true });
    assert.deepEqual(ticketStatus({ status: 'error', details: { error: 'MessageRateExceeded' } }), { retry: true });
    assert.deepEqual(payload('ready', 'it').data, { screen: 'registry' });
});

test('pre-notice, priority time, general access, cancellation, exclusions and coordinator rules', () => {
    const start = Date.now() + day;
    const schedule = {
        _id: 'slot', classid: 'class', coordinator: 'teacher', editedAt: start, exclude: ['out'],
        dates: [{ day: new Date(start + 3 * day).toISOString(), availability: 3, students: [] }],
        campaign: { opensAt: new Date(start).toISOString(), priorityWindowMinutes: 45, preNoticeMinutes: 15,
            priorityReminderMinutes: 10, regularReminderMinutes: 30, notifyCoordinator: true },
    };
    const group = { students: ['one', 'two', 'out'], teachers: ['teacher'], priorityStudents: ['one'] };
    const lesson = { scheduled: true, isExam: true, schedule: 'slot' };
    const due = (id, offset) => bookingNotice(schedule, lesson, group, id, start + offset * minute)?.kind;
    assert.equal(due('one', -16), undefined);
    assert.equal(due('one', -15), 'soon');
    assert.equal(due('out', -10), undefined);
    assert.equal(due('one', 0), 'ready');
    assert.equal(due('two', 0), 'waiting');
    assert.equal(due('one', 10), 'reminder');
    assert.equal(due('two', 45), 'ready');
    assert.equal(due('teacher', 45), 'opened');
    assert.equal(due('two', 75), 'reminder');
    assert.equal(due('out', 75), undefined);
    schedule.lock = true;
    assert.equal(due('one', 20), undefined);
    schedule.lock = false;
    lesson.hidden = true;
    assert.equal(due('two', 55), undefined);
    lesson.hidden = false;
    lesson.priorityOnly = true;
    assert.equal(due('two', 45), undefined);
    lesson.priorityOnly = false;
    schedule.dates[0].students = ['one'];
    schedule.generalAt = start + minute;
    assert.equal(due('one', 20), undefined);
    assert.equal(due('two', 2), 'ready');
    schedule.dates[0].students.push('two');
    assert.equal(due('teacher', 3), 'complete');
    schedule.dates[0].students.shift();
    assert.equal(due('one', 20), 'reminder');
    schedule.dates[0].availability = 1;
    assert.equal(due('one', 120), undefined);
    assert.equal(due('teacher', 5000), undefined);
});

test('two simultaneous workers send once and a failed address is cleaned up by receipt', async t => {
    const { service, classroom } = await fixture(t);
    const { teacher, alice, bob, classid, subjectid } = await classroom();
    const first = await register(service, alice);
    await register(service, bob);
    await register(service, teacher);
    const { _revision } = await teacher.request('classes/priority/get', { classid });
    await teacher.request('classes/priority/update', { classid, students: [alice.member], _revision });
    await teacher.request('classes/homework/add', {
        classid, subjectid, priorityOnly: true, title: 'Private content', dueDate: '2099-01-08T09:00:00.000Z',
    });
    const transport = inbox();
    const send = transport.send;
    transport.send = async (...args) => { await send(...args); return { receipt: 'ticket' }; };
    transport.receipt = async id => { assert.equal(id, 'ticket'); return { gone: true }; };
    const now = Date.now();
    await Promise.all([tick(service, transport, now), tick(service, transport, now)]);
    assert.deepEqual(transport.sent, [{ token: first, message: payload('work', 'en') }]);
    assert.ok(!JSON.stringify(transport.sent).includes('Private content'));
    await tick(service, transport, now + 14 * minute);
    assert.equal((await alice.request('notifications', null)).subscribed, true);
    await tick(service, transport, now + 15 * minute);
    assert.equal((await alice.request('notifications', null)).subscribed, false);
    assert.equal((await bob.request('notifications', null)).subscribed, true);
    await tick(service, transport, now + 3 * day);
    assert.equal((await all(service, 'push-work')).length, 0);
    assert.equal((await all(service, 'push-deliveries')).length, 0);
});

test('booking retries are delayed and stop on booking, membership removal or session revocation', async t => {
    const { service, classroom } = await fixture(t);
    const { teacher, alice, bob, classid, subjectid } = await classroom();
    const first = await register(service, alice);
    await register(service, bob);
    const start = Date.now() + 5 * minute;
    const { data: lessonid } = await teacher.request('classes/lessons/add', {
        title: 'Private exam', classid, subjectid, isExam: true, isScheduled: true, date: '2099-01-08', time: '09:00',
        booking: { dates: [{ day: '2099-01-08T09:00:00.000Z', availability: 3, students: [] }], exclude: [], lock: false,
            campaign: { opensAt: new Date(start).toISOString(), regularReminderMinutes: 5 } },
    });
    const attempts = [];
    const transport = { send: async target => {
        attempts.push(target.token);
        if (attempts.length < 3) throw new Error('Temporary outage');
        return { sent: true };
    } };
    await tick(service, transport, start);
    await tick(service, transport, start + 30000);
    assert.equal(attempts.length, 2);
    await amend(service, 'classes', classid, group => ({ ...group, students: [alice.member] }));
    await tick(service, transport, start + minute);
    assert.equal(attempts.length, 3);
    assert.equal(attempts[2], first);
    await amend(service, 'schedules', lessonid, schedule => ({
        ...schedule, dates: [{ ...schedule.dates[0], students: [alice.member] }],
    }));
    await tick(service, transport, start + 5 * minute);
    assert.equal(attempts.length, 3);
    const session = await get(service, 'sessions-' + alice.id, alice.session.tokenId);
    await service.records.delete('sessions-' + alice.id, session.id, { revision: session.revision });
    await tick(service, transport, start + 10 * minute);
    assert.equal((await alice.request('notifications', null)).subscribed, false);
    assert.equal(attempts.length, 3);
});
