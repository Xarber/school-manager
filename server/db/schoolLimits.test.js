// SPDX-License-Identifier: AGPL-3.0-only
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { fixture } = require('./testApi');
const { container } = require('./testContainer');
const { get } = require('./records');
const { hash } = require('./xcenter');
const { limit, schoolEmailLimit } = require('./middleware/limits');
const { reportDomain } = require('./schoolDirectory');

process.env.JWT_SECRET = randomBytes(32).toString('hex');

function exercise(t, middleware) {
    let now = Date.now();
    t.mock.method(Date, 'now', () => now);
    const app = {};
    function request(user, ip = '192.0.2.1') {
        let retry;
        const status = middleware({ app, user, ip }, {
            set(key, value) { assert.equal(key, 'Retry-After'); retry = Number(value); },
            status(code) { return { json: () => code }; },
            sendStatus(code) { return code; },
        }, () => 200);
        return [status, retry];
    }
    return { request, advance(seconds) { now += seconds * 1000; } };
}

test('only first attempts can use extra classroom capacity, with the same hourly ceiling', t => {
    const { request, advance } = exercise(t, schoolEmailLimit(req => req.user));
    const admit = user => assert.deepEqual(request(user), [200, undefined]);
    for (let i = 0; i < 30; i++) admit(i);
    assert.deepEqual(request(0), [429, 900]);
    for (let i = 30; i < 60; i++) admit(i);
    advance(899.5);
    assert.deepEqual(request(60), [429, 1]);
    advance(0.5);
    for (let i = 0; i < 60; i++) admit(i);
    advance(900);
    assert.deepEqual(request(61), [429, 1800]);
    assert.deepEqual(request(61, '192.0.2.2'), [200, undefined]);
    advance(1800);
    admit(61);
});

test('account attempts count across networks and recover after fifteen minutes', t => {
    const { request, advance } = exercise(t, schoolEmailLimit(req => req.user));
    for (let i = 1; i <= 5; i++) assert.equal(request('one', '192.0.2.' + i)[0], 200);
    assert.deepEqual(request('one', '192.0.2.6'), [429, 900]);
    advance(900);
    assert.equal(request('one')[0], 200);
});

test('full counters keep active entries, release expired ones and retain renewed limits', t => {
    const { request, advance } = exercise(t, limit(2, 60_000, req => req.user));
    // Renew an old key before cleanup. It must not hide earlier expirations.
    for (let i = 0; i < 4096; i++) assert.equal(request(i)[0], 200);
    advance(60);
    assert.equal(request(0)[0], 200);
    for (let i = 1; i < 50_000; i++) assert.equal(request(i)[0], 200);
    assert.deepEqual(request(50_000), [429, undefined]);
    assert.equal(request(0)[0], 200);
    assert.deepEqual(request(0), [429, 60]);
    advance(60);
    assert.equal(request(50_000)[0], 200);
    assert.equal(request(0)[0], 200);
});

async function sharedClass(t) {
    const api = await fixture(t);
    const admin = await api.add('office', 'admin');
    const students = await Promise.all(Array.from({ length: 32 }, (_, i) => api.add('student' + i)));
    return { ...api, admin, students };
}

test('a class on one network can verify its addresses without sharing memberships', async t => {
    const { admin, students, mailbox } = await sharedClass(t);
    const domain = 'school.example';
    const { id: schoolId } = await admin.request('schools/create', { name: 'Example School', domain });
    const address = student => student.subject + '@' + domain;
    const sent = await Promise.all(students.map(student => student.request('schools/email', { email: address(student) })));
    assert.ok(sent.every(result => result.schoolId === schoolId && result.expiresIn === 300));
    assert.equal(mailbox.length, students.length);

    await Promise.all(students.map(async student => {
        const email = address(student);
        const mail = mailbox.find(item => item.to === email);
        const otp = mail.text.match(/\b\d{6}\b/)[0];
        assert.ok(mail.html.includes(otp));
        const mine = () => student.request('schools?view=mine', null);
        assert.deepEqual((await mine()).schools, []);
        await student.request('schools/enroll', { email, otp, schoolId });
        assert.deepEqual((await mine()).schools.map(school => school.id), [schoolId]);
        assert.equal((await get(student.client, 'schools', schoolId)).data.email, email);
    }));
});

test('one class at an unlisted school sees the same warning and sends one anonymous report', async t => {
    const { admin, students, mailbox, service } = await sharedClass(t);
    const domain = 'new.school.example';
    const requests = students.map(student => student.request('schools/email', { email: student.subject + '@' + domain }));
    const replies = await Promise.all(requests);
    assert.ok(replies.every(reply => reply.missing && reply.domain === domain));
    assert.equal(mailbox.length, 0);
    const { reports } = await admin.request('schools?view=office', null);
    assert.deepEqual(reports.map(report => report.domain), [domain]);
    const report = await get(service, 'school-domain-reports', hash(domain));
    assert.equal(report.revision, 1);
    assert.deepEqual(Object.keys(report.data).sort(), ['domain', 'expiresAt', 'reportedAt', 'requestId']);
});

test('only overlapping reports in the same application share a storage operation', async t => {
    const app = {};
    const service = container();
    const other = container();
    const domain = 'new.school.example';
    const reads = t.mock.method(service.records, 'get');
    const writes = t.mock.method(service.records, 'put');
    const submit = name => reportDomain({ app, provider: { service } }, name);
    await Promise.all([
        ...Array.from({ length: 32 }, () => submit(domain)),
        reportDomain({ app: {}, provider: { service: other } }, domain),
    ]);
    assert.equal(reads.mock.callCount(), 1);
    assert.equal(writes.mock.callCount(), 1);
    assert.equal(service.store.size, 1);
    assert.equal(other.store.size, 1);

    await Promise.all([submit(domain), submit('another.example')]);
    assert.equal(reads.mock.callCount(), 3);
    assert.equal(writes.mock.callCount(), 2);
    assert.equal(service.store.size, 2);
});

test('a failed report warns every caller and a retry reaches storage', async t => {
    const service = container();
    const app = {};
    const submit = () => reportDomain({ app, provider: { service } }, 'school.example');
    const writes = t.mock.method(service.records, 'put');
    writes.mock.mockImplementationOnce(async () => { throw new Error('Inbox unavailable'); });
    await Promise.all([assert.rejects(submit(), /Inbox unavailable/), assert.rejects(submit(), /Inbox unavailable/)]);
    assert.equal(writes.mock.callCount(), 1);
    assert.equal(service.store.size, 0);
    await submit();
    assert.equal(writes.mock.callCount(), 2);
    assert.equal(service.store.size, 1);
});

test('changing accounts or using an older client cannot increase the allowance for one mailbox', async t => {
    const { add, mailbox } = await fixture(t);
    const admin = await add('office', 'admin');
    const { id: schoolId } = await admin.request('schools/create', { name: 'Sample', domain: 'school.example' });
    const email = 'same@school.example';
    for (let i = 0; i < 4; i++) {
        const student = await add('student' + i);
        const input = i % 2 ? { schoolId, email: email.toUpperCase() } : { email };
        await student.request('schools/email', input, i < 3 ? 200 : 429);
    }
    assert.equal(mailbox.length, 3);
});
