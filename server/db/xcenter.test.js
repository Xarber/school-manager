const { test } = require('node:test');
const assert = require('node:assert/strict');
const { seal, unseal, hash, validateIdentity } = require('./xcenter');
const { readPrivate, updatePrivate, preferences } = require('./privateData');
const { institutionalEmail, normalizeDomain } = require('./routes/schools');
const { fileType } = require('./routes/resources');

process.env.JWT_SECRET = 'isolated-test-only-key';

test('login credentials remain authenticated and encrypted', () => {
    const credentials = { refresh_token: 'test-token', verifier: 'test-proof' };
    const sealed = seal(credentials);
    assert.ok(!sealed.includes(credentials.refresh_token));
    assert.deepEqual(unseal(sealed), credentials);
    assert.notEqual(seal(credentials), sealed);
    const [iv, tag, body] = sealed.split('.');
    const modified = Buffer.from(body, 'base64url');
    modified[0] ^= 1;
    assert.throws(() => unseal([iv, tag, modified.toString('base64url')].join('.')));
});

test('profile must be complete and email must be verified', () => {
    const profile = { sub: 'test-subject', preferred_username: 'student', given_name: 'Test', family_name: 'Student',
        email: 'test@example.test', email_verified: true };
    assert.equal(validateIdentity(profile), profile);
    for (const claim of Object.keys(profile)) {
        assert.throws(() => validateIdentity({ ...profile, [claim]: undefined }));
    }
    assert.throws(() => validateIdentity({ ...profile, email_verified: false }));
    assert.notEqual(hash('other account'), hash(profile.sub));
});

test('institutional email must be verified and exactly match the school domain', () => {
    const domain = normalizeDomain(' EXAMPLE.EDU ');
    assert.equal(domain, 'example.edu');
    assert.equal(normalizeDomain('https://example.edu'), '');
    assert.equal(institutionalEmail({ email: 'Test@EXAMPLE.EDU', email_verified: true }, domain), 'test@example.edu');
    for (const email of ['a@sub.example.edu', 'a@example.edu.attacker.test', 'a@attacker.test', 'a@@example.edu']) {
        assert.equal(institutionalEmail({ email, email_verified: true }, domain), null);
    }
    assert.equal(institutionalEmail({ email: 'a@example.edu', email_verified: false }, domain), null);
});

test('file detection uses bytes and rejects disguised scripts', () => {
    assert.equal(fileType(Buffer.from('%PDF-1.7')), 'application/pdf');
    assert.equal(fileType(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), 'image/png');
    assert.equal(fileType(Buffer.from([255, 216, 255])), 'image/jpeg');
    assert.equal(fileType(Buffer.from('<script>')), null);
    assert.equal(fileType(Buffer.alloc(0)), null);
});

function fakeContainer() {
    const records = new Map();
    const api = {
        async get(collection, id) {
            const record = records.get(collection + '/' + id);
            if (!record) throw Object.assign(new Error('Missing'), { status: 404 });
            return record;
        },
        async put(collection, id, body, options) {
            const key = collection + '/' + id;
            assert.equal(body.public, false);
            const revision = records.get(key)?.revision ?? 0;
            if (revision !== options.revision) throw Object.assign(new Error('Conflict'), { status: 409 });
            const record = { id, ...body, revision: revision + 1 };
            records.set(key, record);
            return record;
        },
    };
    return { records: api };
}

test('private preference initialization is account scoped and never overwrites a newer record', async () => {
    const a = fakeContainer(), b = fakeContainer();
    const first = await preferences(a, { theme: 'dark' });
    const second = await preferences(b, { theme: 'light' });
    assert.equal(first.data.theme, 'dark');
    assert.equal(second.data.theme, 'light');
    await updatePrivate(a, 'preferences', 'settings', { theme: 'system' }, first);
    assert.equal((await preferences(a, { theme: 'light' })).data.theme, 'system');
    await assert.rejects(() => updatePrivate(a, 'preferences', 'settings', { theme: 'light' }, first),
        { status: 409 });
    assert.equal((await readPrivate(b, 'preferences', 'settings')).data.theme, 'light');
});

test('only fresh primary legacy verification permits permanent account linking', () => {
    const { canStartLegacyLink, migrationWindow } = require('./legacyMigration');
    const now = 1_000_000;
    const account = { account_id: 'school-account-id', parent: false };
    const recent = { legacyProofAt: new Date(now - 1000) };

    assert.equal(canStartLegacyLink(account, recent, now), true);
    assert.equal(canStartLegacyLink({ ...account, parent: true }, recent, now), false);
    assert.equal(canStartLegacyLink(account, { ...recent, xcenter: true }, now), false);
    assert.equal(canStartLegacyLink(account, { ...recent, revokedAt: new Date(now) }, now), false);
    assert.equal(canStartLegacyLink(account, { legacyProofAt: new Date(now - migrationWindow) }, now), false);
    assert.equal(canStartLegacyLink(account, {}, now), false);
    assert.equal(canStartLegacyLink(null, recent, now), false);
});

test('restricted exams accept only class recipients and hide the recipient list from students', () => {
    const { validateAudience, canViewLesson, visibleLesson } = require('./examAudience');
    const first = '64f000000000000000000001';
    const second = '64f000000000000000000002';
    assert.deepEqual(validateAudience([first], [first, second], true), [first]);
    assert.equal(validateAudience([first], [second], true), null);
    assert.equal(validateAudience([first], [first], false), null);
    const exam = { title: 'Exam', audience: [first] };
    assert.equal(canViewLesson(exam, first, false), true);
    assert.equal(canViewLesson(exam, second, false), false);
    assert.equal(canViewLesson(exam, second, true), true);
    assert.deepEqual(visibleLesson(exam, false), { title: 'Exam' });
    assert.equal(canViewLesson({ title: 'Legacy exam' }, second, false), true);
});
