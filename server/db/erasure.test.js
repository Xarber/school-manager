// SPDX-License-Identifier: AGPL-3.0-only
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { fixture } = require('./testApi');
const { fileStore } = require('./testContainer');
const { get, create, amend } = require('./records');
const { publish } = require('./chatMedia');
const { hash } = require('./xcenter');

process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.MANAGED_ERASURE = 'true';

async function setup(t) {
    const { classroom, service, add } = await fixture(t);
    const group = await classroom();
    const admin = await add('office', 'admin');
    const other = await add('other', 'admin');
    service.files = fileStore();
    const directory = async kind => (await admin.request('management/directory', { kind })).data;
    const archive = async (kind, id) => {
        const { revision } = await get(service, kind, id);
        await admin.request('management/action', { kind, id, revision, action: 'archive' });
        const entry = (await directory(kind)).find(item => item.id === id);
        assert.equal(entry.canErase, true);
        return { kind, id, name: entry.name, revision: entry.revision };
    };
    return { ...group, service, admin, other, directory, archive };
}

const review = 'management/erase/review';
const begin = 'management/erase/begin';
const advance = 'management/erase/continue';

async function finish(admin, target, progress) {
    for (let step = 0; step < 15; step++) {
        progress = await admin.request(advance, { ...target, revision: progress.revision });
        if (progress.complete) return;
    }
    assert.fail('Cleanup never reached the final sweep');
}

test('erasure requires an archived target, current admin, exact name and a fresh approval', async t => {
    const { admin, other, teacher, service, classid, archive } = await setup(t);
    const kind = 'classes';
    const current = await get(service, kind, classid);
    await admin.request(review, { kind, id: classid, revision: current.revision }, 409);
    const entry = await archive(kind, classid);
    await teacher.request(review, entry, 403);
    await admin.request(review, { ...entry, kind: 'accounts' }, 400);
    await admin.request(advance, entry, 409);
    const { token } = await admin.request(review, entry);
    const approved = { ...entry, token };
    await other.request(begin, approved, 409);
    await admin.request(begin, { ...approved, name: 'Another class' }, 409);
    await amend(service, 'erase-approvals', hash(token), data => ({ ...data, expiresAt: 1 }));
    await admin.request(begin, approved, 409);
    const fresh = await admin.request(review, entry);
    await admin.request('management/action', { ...entry, action: 'restore' });
    await admin.request(begin, { ...entry, token: fresh.token }, 409);
    assert.equal((await get(service, kind, classid)).data.archived, false);
});

test('class cleanup follows ownership across pages, keeps family links and never revives archived work', async t => {
    const { admin, teacher, service, classid, subjectid, archive, directory } = await setup(t);
    const keep = 'another';
    await create(service, 'family-links', 'link', { classes: [classid, keep], status: 'active' });
    await create(service, 'comunications', 'notice', { classid, title: 'Private' });
    await create(service, 'subjects', 'outside', { classid: keep });
    await create(service, 'responses-outside', 'leave', { message: 'Unrelated' });
    for (let i = 0; i < 17; i++) await create(service, 'responses-notice', 'r' + i, { message: 'Sensitive' });
    for (const bucket of ['class-posts-', 'class-chat-', 'attendance-', 'grades-', 'resources-']) {
        await create(service, bucket + classid, 'child', { text: 'Class only' });
        await create(service, bucket + keep, 'child', { text: 'Keep' });
    }
    const before = [...teacher.client.store];
    const target = await archive('classes', classid);
    const preview = await admin.request(review, target);
    assert.ok(preview.records >= 25);
    assert.doesNotMatch(JSON.stringify(preview), /Sensitive|Class only/);
    const approved = { ...target, token: preview.token };
    const locked = await admin.request(begin, approved);
    await admin.request(begin, approved, 409);
    const active = { ...target, revision: locked.revision };
    await teacher.request(advance, active, 403);
    await admin.request('management/action', { ...active, action: 'restore' }, 409);
    await teacher.request('classes/restore', { classid, _revision: locked.revision }, 403);
    const step = await admin.request(advance, active);
    assert.equal(step.complete, false);
    await admin.request(advance, active, 409);
    assert.equal((await directory('classes'))[0].erasing, true);
    await finish(admin, target, step);
    assert.deepEqual(await directory('classes'), []);
    assert.deepEqual((await get(service, 'family-links', 'link')).data.classes, [keep]);
    assert.deepEqual([...teacher.client.store], before);
    assert.ok(service.store.has('responses-outside/leave'));
    assert.ok(service.store.has('subjects/outside'));
    assert.ok(!service.store.has('subjects/' + subjectid));
    const remaining = [...service.store.keys()];
    assert.equal(remaining.filter(key => key.includes('-another/child')).length, 5);
    assert.ok(!remaining.some(key => key.startsWith('responses-notice/') || key.startsWith('invitations/')));
    const retired = await get(service, 'classes', classid);
    assert.equal(retired.data.erased, true);
    assert.equal(retired.data.name, undefined);
    await admin.request('management/action', { ...target, revision: retired.revision, action: 'restore' }, 409);
});

test('school removal resumes after file storage fails without removing other memberships', async t => {
    const { admin, service, archive, directory } = await setup(t);
    const { id } = await admin.request('schools/create', { name: 'Sample', domain: 'school.example' });
    await create(service, 'school-memberships', 'student', { schoolId: id });
    await create(service, 'school-memberships', 'elsewhere', { schoolId: 'other' });
    await create(service, 'school-challenges', 'challenge', { schoolId: id });
    await create(service, 'school-verifications', 'badge', { school: id });
    await create(service, 'school-badges', 'personal', { school: id });
    await create(service, 'school-transfers', 'move', { schoolId: id });
    await create(service, 'school-transfers', 'other', { schoolId: 'other' });
    await create(service, 'school-people-' + id, 'person', {});
    await create(service, 'events-' + id, 'event', { title: 'Event' });
    await publish(service, 'school-chat-' + id, 'album', {
        media: [{ name: 'sample.txt', mimetype: 'text/plain', size: 4, alt: '' }],
    }, [{ buffer: Buffer.from('test') }], async () => {});
    const target = await archive('schools', id);
    const { files, token } = await admin.request(review, target);
    assert.equal(files, 1);
    const locked = await admin.request(begin, { ...target, token });
    const restore = service.files.delete;
    service.files.delete = async () => { throw Object.assign(new Error('Offline'), { status: 429 }); };
    await admin.request(advance, { ...target, revision: locked.revision }, 429);
    assert.equal(service.files.bytes.size, 1);
    assert.ok((await directory('schools'))[0].erasing);
    service.files.delete = restore;
    await finish(admin, target, locked);
    assert.equal(service.files.bytes.size, 0);
    assert.deepEqual(await directory('schools'), []);
    assert.ok(service.store.has('school-memberships/elsewhere'));
    assert.ok(service.store.has('school-transfers/other'));
    for (const key of ['school-memberships/student', 'school-challenges/challenge', 'school-verifications/badge',
        'school-badges/personal', 'school-transfers/move',
        'school-people-' + id + '/person', 'events-' + id + '/event', 'school-chat-' + id + '/album']) {
        assert.ok(!service.store.has(key), key);
    }
    assert.ok(![...service.store.keys()].some(key => /^chat-(attachments|upload-cleanup)\//.test(key)));
});
