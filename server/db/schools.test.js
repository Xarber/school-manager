const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID, createHash } = require('node:crypto');
const { fixture } = require('./testApi');
const { hash } = require('./xcenter');
const { amend, get } = require('./records');

process.env.JWT_SECRET = randomBytes(32).toString('hex');

async function enrollment(t) {
    const api = await fixture(t);
    const admin = await api.add('office', 'admin');
    const student = await api.add('student');
    const input = { name: 'Example School', city: 'Test City', domain: 'school.example' };
    await student.request('schools/create', input, 403);
    const { id: schoolId } = await admin.request('schools/create', input);
    const email = 'first@school.example';
    async function verify(actor, address = email) {
        await actor.request('schools/email', { schoolId, email: address });
        const code = api.mailbox.at(-1).text.match(/\b\d{6}\b/)[0];
        await actor.request('schools/verify-email', { schoolId, email: address, otp: '000000' }, 403);
        await actor.request('schools/verify-email', { schoolId, email: address, otp: code });
        await actor.request('schools/verify-email', { schoolId, email: address, otp: code }, 403);
    }
    const qr = () => admin.request('schools/verification-code', { schoolId });
    return { ...api, admin, student, schoolId, verify, qr, email };
}

test('institutional challenge and one-minute QR are both required and cannot be shared', async t => {
    const { add, student, schoolId, verify, qr, email, service } = await enrollment(t);
    const peer = await add('other');
    await student.request('schools/email', { schoolId, email: 'user@school.example.other' }, 400);
    await student.request('schools/verification-code', { schoolId }, 403);
    const expired = await qr();
    assert.equal(expired.expiresIn, 60);
    assert.match(expired.qr, /^data:image\/png;base64,/);
    await student.request('schools/join', { schoolId, code: expired.code }, 403);
    await verify(student);
    await amend(service, 'school-verifications', hash(expired.code), data => ({ ...data, expiresAt: Date.now() - 1 }));
    await student.request('schools/join', { schoolId, code: expired.code }, 403);
    const { code } = await qr();
    await student.request('schools/join', { schoolId, code });
    assert.equal((await get(student.client, 'schools', schoolId)).data.email, email);
    assert.ok(!JSON.stringify([...service.store]).includes(email));
    await verify(peer, email.toUpperCase());
    await peer.request('schools/join', { schoolId, code }, 403);
    await peer.request('schools/join', { schoolId, code: (await qr()).code }, 409);
    assert.equal((await peer.request('schools', null)).schools[0].joined, false);
});

test('calendar submissions are retryable without overriding changes or reviving archived events', async t => {
    const { student, schoolId, verify, qr, admin } = await enrollment(t);
    await verify(student);
    await student.request('schools/join', { schoolId, code: (await qr()).code });
    const events = async () => (await student.request('schools/events', { schoolId })).data;
    const submit = 'schools/event/submit';
    const event = { schoolId, title: 'Field trip', date: '2027-01-08T10:00:00.000Z', revision: 0, _mutation: randomUUID() };
    await student.request(submit, event, 403);
    const [member] = (await admin.request('schools/members', { schoolId })).data;
    const actor = { schoolId, id: member.id, revision: member.revision };
    await admin.request('schools/member', { ...actor, action: 'appoint' });
    await student.request(submit, { ...event, remove: true }, 400);
    await student.request(submit, { ...event, _mutation: undefined }, 400);
    const replies = await Promise.all([student.request(submit, event), student.request(submit, event)]);
    assert.ok(replies.every(item => item.receipt === event._mutation));
    await student.request(submit, { ...event, title: 'Meeting' }, 409);
    const rows = await events();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].calendarReceipt, undefined);
    const edit = { ...event, id: rows[0].id, revision: rows[0]._revision, location: 'Gate', _mutation: randomUUID() };
    assert.equal((await student.request(submit, edit)).receipt, edit._mutation);
    assert.equal((await student.request(submit, edit)).receipt, edit._mutation);
    await student.request(submit, { ...edit, location: 'Office' }, 409);
    await student.request(submit, event, 409);
    const [current] = await events();
    assert.equal(current.location, 'Gate');
    assert.equal(current._revision, 2);
    const feed = await student.request('chat/messages', { kind: 'school', target: schoolId, includeEvents: true });
    assert.equal(feed.events.length, 1);
    assert.equal(feed.events[0].event.location, 'Gate');
    assert.ok(!JSON.stringify(feed).includes('calendarReceipt'));
    await student.request('schools/event', { ...edit, location: 'Station', revision: 2 });
    await student.request(submit, edit, 409);
    await student.request('schools/event', { schoolId, id: edit.id, revision: 3, remove: true });
    await student.request(submit, event, 409);
    assert.deepEqual(await events(), []);
    await admin.request('schools/member', { ...actor, action: 'remove' });
    await student.request(submit, { ...event, _mutation: randomUUID() }, 403);
});

test('school events, documents, forms and feed require membership independent of app administration', async t => {
    const { student, schoolId, verify, qr, admin } = await enrollment(t);
    await verify(student);
    await student.request('schools/join', { schoolId, code: (await qr()).code });
    const event = { schoolId, title: 'Field trip', date: '2027-01-08T10:00:00.000Z', revision: 0 };
    await student.request('schools/event', event, 403);
    const [member] = (await admin.request('schools/members', { schoolId })).data;
    await admin.request('schools/member', { schoolId, id: member.id, revision: member.revision, action: 'appoint' });
    await student.request('schools/event', event);
    assert.equal((await student.request('schools/events', { schoolId })).data[0].title, event.title);
    const form = { schoolId, title: 'Permission form', category: 'form', url: 'https://school.example/doc.pdf' };
    await student.request('resources/link', form);
    const [resource] = (await student.request('resources/list', { schoolId })).resources;
    assert.equal(resource.category, 'form');
    await admin.request('resources/list', { schoolId }, 403);
    await student.request('chat/send', { kind: 'school', target: schoolId, id: randomUUID(), text: 'Meet at the gate.' });
    await admin.request('chat/messages', { kind: 'school', target: schoolId }, 403);
    await admin.request('schools/member', { schoolId, id: member.id, revision: member.revision, action: 'remove' });
    await admin.request('schools/member', { schoolId, id: member.id, revision: member.revision, action: 'disable' });
    await student.request('chat/messages', { kind: 'school', target: schoolId }, 403);
    await student.request('schools/events', { schoolId }, 403);
    await student.request('resources/list', { schoolId }, 403);
    const [school] = (await student.request('schools?schoolId=' + schoolId, null)).schools;
    assert.ok(school.suspended && !school.joined && !school.staff && !school.canPublish);
    assert.equal((await admin.request('schools', null)).schools[0].suspended, false);
    await student.request('schools/email', { schoolId, email: 'first@school.example' }, 403);

    const [disabled] = (await admin.request('schools/members', { schoolId })).data;
    await admin.request('schools/member', { schoolId, id: disabled.id, revision: disabled.revision, action: 'enable' });
    assert.equal((await student.request('schools/events', { schoolId })).data[0].title, event.title);
    await student.request('schools/event', event, 403);
});

test('a suspended staff member cannot use an old office role or an unexpired school code', async t => {
    const { add, student, schoolId, verify, qr, admin, service } = await enrollment(t);
    await verify(student);
    await student.request('schools/join', { schoolId, code: (await qr()).code });
    const [member] = (await admin.request('schools/members', { schoolId })).data;
    await admin.request('schools/member', { schoolId, id: member.id, revision: member.revision, action: 'appoint' });
    const other = await add('other');
    await verify(other, 'second@school.example');
    const { code } = await student.request('schools/verification-code', { schoolId });
    const ticket = await get(service, 'school-verifications', hash(code));
    // Model two concurrent changes to the school and the membership record.
    await amend(service, 'school-people-' + schoolId, member.id, data => ({ ...data, disabled: true }));
    await student.request('schools/members', { schoolId }, 403);
    await student.request('schools/verification-code', { schoolId }, 403);
    await other.request('schools/join', { schoolId, code }, 403);
    assert.deepEqual(await get(service, 'school-verifications', hash(code)), ticket);
});

// A single plain text page with a genuine cross-reference table.
function worksheet() {
    const content = 'BT /F1 14 Tf 50 170 Td (A test about minerals.) Tj ET';
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
        '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ];
    let pdf = '%PDF-1.4\n';
    let index = 'xref\n0 6\n0000000000 65535 f \n';
    for (const [i, object] of objects.entries()) {
        index += String(pdf.length).padStart(10, '0') + ' 00000 n \n';
        pdf += (i + 1) + ' 0 obj\n' + object + '\nendobj\n';
    }
    return pdf + index + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + pdf.length + '\n%%EOF';
}

test('managed uploads stay independent of legacy clients and retries cannot restore removed files or links', async t => {
    const { classroom, service, base } = await fixture(t);
    const { teacher, alice, classid } = await classroom();
    const previous = new Map(['ALLOW_UPLOADS', 'RESOURCE_UPLOADS', 'CHAT_UPLOADS'].map(key => [key, process.env[key]]));
    t.after(() => {
        for (const [key, value] of previous) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    process.env.ALLOW_UPLOADS = 'false';
    process.env.CHAT_UPLOADS = 'false';
    process.env.RESOURCE_UPLOADS = 'false';
    const payload = worksheet();
    const nonce = randomUUID();
    const upload = (subject, name = 'Città.pdf', title = 'Visit') => {
        const body = new FormData();
        body.append('classid', classid);
        body.append('title', title);
        body.append('_mutation', nonce);
        body.append('file', new Blob([payload], { type: 'application/pdf' }), name);
        return fetch(base + '/api/resources/file', { method: 'POST', headers: { 'X-Test-Account': subject }, body });
    };
    assert.equal((await upload(teacher.subject)).status, 403);
    assert.equal((await teacher.request('resources/list', { classid })).maxBytes, 0);
    process.env.RESOURCE_UPLOADS = 'true';
    const flags = await (await fetch(base + '/connectiontest')).json();
    assert.equal(flags.uploadsEnabled, false);
    assert.equal(flags.chatUploadsEnabled, false);
    assert.equal(flags.resourceUploadsEnabled, true);
    assert.ok((await teacher.request('resources/list', { classid })).maxBytes > 0);
    assert.equal((await upload(teacher.subject, 'School.jpg')).status, 400);
    assert.equal((await upload(alice.subject)).status, 403);
    let writes = 0;
    let removed = 0;
    service.files = {
        transfers: { start: async () => ({ id: 'staged' }) },
        get: async id => ({ id, size: Buffer.byteLength(payload), sha256: createHash('sha256').update(payload).digest('hex') }),
        uploadChunks: async () => { writes++; return { id: 'private-copy' }; },
        delete: async id => { assert.equal(id, 'private-copy'); removed++; },
    };
    const first = await upload(teacher.subject);
    assert.equal(first.status, 200);
    const { id } = await first.json();
    assert.equal((await (await upload(teacher.subject)).json()).id, id);
    assert.equal((await upload(teacher.subject, 'Città.pdf', 'Changed')).status, 409);
    const list = await alice.request('resources/list', { classid });
    assert.equal(list.resources[0].name, 'Città.pdf');
    assert.equal(list.resources[0].fileId, undefined);
    await teacher.request('resources/delete', { classid, id, revision: 1 });
    assert.equal((await upload(teacher.subject)).status, 409);
    assert.equal(writes, 1);
    assert.equal(removed, 1);
    const receipt = await get(service, 'resources-' + classid, id);
    assert.deepEqual(receipt.data, { removing: true, retired: true, previousRevision: 1 });
    await alice.request('resources/list', { classid, resourceId: id }, 404);
    await alice.request('resources/text', { classid, id, revision: receipt.revision }, 404);
    const link = { classid, title: 'Source', url: 'https://school.example/visit', _mutation: randomUUID() };
    const result = await teacher.request('resources/link', link);
    assert.equal((await teacher.request('resources/link', link)).id, result.id);
    await teacher.request('resources/delete', { classid, id: result.id, revision: 1 });
    await teacher.request('resources/link', link, 409);
    assert.deepEqual((await alice.request('resources/list', { classid })).resources, []);
});

test('class document round trip, content check, read permissions and stale deletion', async t => {
    const { classroom, service, base, add } = await fixture(t);
    const { teacher, alice, classid } = await classroom();
    const outsider = await add('external');
    process.env.ALLOW_UPLOADS = 'true';
    let bytes;
    service.files = {
        transfers: { start: async () => ({ id: 'transfer-id' }) },
        get: async id => ({ id, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }),
        async uploadChunks(file, read) {
            bytes = Buffer.from(read(0, file.size), 'base64');
            return { id: 'file-id' };
        },
        download: async () => new Response(bytes),
        delete: async () => { bytes = null; },
    };
    const upload = (subject, content) => {
        const body = new FormData();
        body.append('classid', classid);
        body.append('title', 'Worksheet');
        body.append('file', new Blob([content], { type: 'application/pdf' }), 'sample.pdf');
        return fetch(base + '/api/resources/file', { method: 'POST', headers: { 'X-Test-Account': subject }, body });
    };
    const pdf = worksheet();
    assert.equal((await upload(alice.subject, pdf)).status, 403);
    assert.equal((await upload(teacher.subject, 'script')).status, 400);
    const saved = await upload(teacher.subject, pdf);
    assert.equal(saved.status, 200);
    const { id } = await saved.json();
    const path = base + '/api/resources/' + classid + '/' + id + '/download';
    const download = subject => fetch(path, { headers: { 'X-Test-Account': subject } });
    assert.equal((await download(outsider.subject)).status, 403);
    assert.equal(await (await download(alice.subject)).text(), pdf);
    const params = { classid, id, revision: 1 };
    await outsider.request('resources/text', params, 403);
    await alice.request('resources/text', { ...params, revision: 2 }, 409);
    const result = await alice.request('resources/text', params);
    assert.equal(result.text, 'A test about minerals.');
    assert.equal(result.truncated, false);
    bytes[20] ^= 1;
    await alice.request('resources/text', params, 409);
    await teacher.request('resources/delete', { classid, id, revision: 0 }, 409);
    await teacher.request('resources/delete', { classid, id, revision: 1 });
    assert.equal(bytes, null);
    await alice.request('resources/text', params, 404);
    const bad = await (await upload(teacher.subject, '%PDF-1.7 invalid')).json();
    await alice.request('resources/text', { ...params, id: bad.id }, 422);
});

test('an interrupted private school write keeps the feed closed and only the original proof can resume', async t => {
    const { student, schoolId, verify, qr, service, add, email } = await enrollment(t);
    const peer = await add('other');
    await verify(student);
    const { code } = await qr();
    const request = { schoolId, code };
    const put = student.client.records.put;
    let attempts = 0;
    student.client.records.put = async (...args) => {
        if (args[0] !== 'schools') return put(...args);
        if (++attempts === 1) throw Object.assign(new Error('Temporarily unavailable'), { status: 429 });
        const receipt = await put(...args);
        if (attempts === 2) throw Object.assign(new Error('Lost receipt'), { status: 429 });
        return receipt;
    };

    await student.request('schools/join', request, 429);
    assert.equal((await student.request('schools', null)).schools[0].joined, false);
    await student.request('chat/messages', { kind: 'school', target: schoolId }, 403);
    await verify(peer, 'other@school.example');
    await peer.request('schools/join', request, 403);
    await student.request('schools/join', request, 429);
    const privateCopy = await get(student.client, 'schools', schoolId);
    assert.equal(privateCopy.data.email, email);
    await student.request('schools/events', { schoolId }, 403);
    await student.request('schools/join', request);
    assert.equal((await get(student.client, 'schools', schoolId)).revision, privateCopy.revision);
    assert.equal((await student.request('schools', null)).schools[0].joined, true);
    assert.ok(!JSON.stringify([...service.store]).includes(email));
    await student.request('schools/join', request, 403);
});

test('a fresh email challenge and an expired badge cannot resume a previous admission', async t => {
    const { student, schoolId, verify, qr, service } = await enrollment(t);
    const put = student.client.records.put;
    student.client.records.put = async (...args) => {
        if (args[0] === 'schools') throw Object.assign(new Error('Offline'), { status: 429 });
        return put(...args);
    };
    await verify(student);
    const first = await qr();
    await student.request('schools/join', { schoolId, code: first.code }, 429);
    await verify(student);
    await student.request('schools/join', { schoolId, code: first.code }, 403);
    const second = await qr();
    await student.request('schools/join', { schoolId, code: second.code }, 429);
    student.client.records.put = put;
    await amend(service, 'school-verifications', hash(second.code), data => ({ ...data, expiresAt: Date.now() - 1 }));
    await student.request('schools/join', { schoolId, code: second.code }, 403);
    await student.request('schools/events', { schoolId }, 403);
    await student.request('schools/join', { schoolId, code: (await qr()).code });
});
