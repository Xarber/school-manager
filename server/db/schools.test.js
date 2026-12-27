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
