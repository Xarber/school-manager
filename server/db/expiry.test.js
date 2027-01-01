const assert = require('node:assert/strict');
const test = require('node:test');
const { container } = require('./testContainer');
const { create, replace, get } = require('./records');
const { expirationSweep } = require('./expiry');

test('only expired ephemeral data is swept across pages, preserving records and live sessions', async () => {
    const service = container();
    const now = 100;
    const sweep = expirationSweep();
    const owner = 'a'.repeat(64);
    const sessions = 'sessions-' + owner;
    await create(service, 'principals', owner, { ready: true });
    await create(service, 'classes', 'guest', { expiresAt: now });
    await create(service, 'school-memberships', 'guest', { expiresAt: now });
    for (const bucket of ['login-transactions', 'school-verifications', 'school-badges',
    'school-domain-reports', 'school-transfers', 'school-challenges', 'school-mail-limits',
        'family-invites', sessions]) {
        const key = bucket === sessions ? 'expiry' : bucket === 'school-mail-limits' ? 'reset' : 'expiresAt';
        for (let i = 0; i < 7; i++) await create(service, bucket, 'old-' + i, { [key]: now - i });
        await create(service, bucket, 'live', { [key]: now + 1 });
        await create(service, bucket, 'unrecognized', { [key]: null });
    }
    for (let i = 0; i < 15; i++) await sweep(service.records, now);
    assert.ok(service.store.has('classes/guest') && service.store.has('school-memberships/guest'));
    assert.equal(service.store.size, 21);
    assert.ok(service.store.has('school-transfers/live') && service.store.has('school-transfers/unrecognized'));
    assert.ok(![...service.store.keys()].some(id => id.includes('/old-')));
    assert.ok(service.store.has(sessions + '/live'));
});

test('a concurrent OTP resend survives cleanup of its expired predecessor', async () => {
    const service = container();
    const bucket = 'school-challenges';
    const old = await create(service, bucket, 'sample', { expiresAt: 50 });
    await expirationSweep()({
        ...service.records,
        delete: async (...args) => {
            await replace(service, bucket, old, { expiresAt: 101 });
            return service.records.delete(...args);
        },
    }, 100);
    assert.equal((await get(service, bucket, old.id)).data.expiresAt, 101);
});
