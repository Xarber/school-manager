const test = require('node:test');
const assert = require('node:assert/strict');
const { fixture } = require('./testApi');

test('new accounts follow the device language until a student chooses one', async t => {
    const { add } = await fixture(t);
    const student = await add('language');
    const profile = async () => (await student.request('account/get')).data;
    const first = await profile();
    assert.equal(first.settings.language, 'system');
    const saved = await student.client.records.get('preferences', 'settings');
    assert.equal(saved.data.language, 'system');

    for (const language of ['it', 'en', 'system']) {
        const current = await profile();
        await student.request('account/update', {
            _revision: current._revision, settings: { ...current.settings, language },
        });
        const selected = await profile();
        assert.equal(selected.settings.language, language);
        await student.request('account/update', { _revision: selected._revision, settings: { theme: 'dark' } });
        assert.equal((await profile()).settings.language, language);
    }
});

test('custom appearance is private, revisioned and survives edits from an older client', async t => {
    const { add } = await fixture(t);
    const owner = await add('appearance');
    const peer = await add('peer');
    const read = async actor => (await actor.request('account/get')).data;
    const initial = await read(owner);
    const edit = { _revision: initial._revision, settings: { ...initial.settings,
        theme: 'schoolmanager', accent: '#aabbcc', tintBackground: true } };
    await owner.request('account/update', edit);
    await owner.request('account/update', edit, 409);
    const after = await read(owner);
    assert.equal(after.settings.theme, 'schoolmanager');
    assert.equal(after.settings.accent, '#aabbcc');
    assert.equal((await read(peer)).settings.accent, '');
    const older = { ...after.settings, theme: 'system' };
    delete older.accent;
    delete older.tintBackground;
    await owner.request('account/update', { _revision: after._revision, settings: older });
    const updated = await read(owner);
    assert.equal(updated.settings.accent, '#aabbcc');
    assert.equal(updated.settings.tintBackground, true);
    for (const patch of [{ accent: 'url(https://example.test/)' }, { accent: '#zzz' }, { tintBackground: 'false' }, { theme: 'unknown' }, { theme: 'rainbow' }, { theme: 'redgradient' }]) {
        await owner.request('account/update', { _revision: updated._revision, settings: { ...updated.settings, ...patch } }, 400);
    }
    assert.equal((await read(owner))._revision, updated._revision);
});

test('only an administrator can assign Rainbow to a single stable principal', async t => {
    const { add } = await fixture(t);
    const admin = await add('admin', 'admin');
    const one = await add('one');
    const two = await add('two', 'teacher');
    const directory = async () => (await admin.request('management/directory', { kind: 'accounts' })).data;
    const accounts = await directory();
    const assign = (id, theme, list = accounts) => ({ ...list.find(row => row.id === id), theme });
    await one.request('management/theme', assign(one.id, 'rainbow'), 403);
    await two.request('management/theme', assign(two.id, 'rainbow'), 403);
    await admin.request('management/theme', assign(two.id, 'other'), 400);
    const race = await Promise.all([one, two].map(actor =>
        admin.request('management/theme', assign(actor.id, 'rainbow'), 0)));
    assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
    const [forced, normal] = race[0].status === 200 ? [one, two] : [two, one];
    const current = await directory();
    const error = await admin.request('management/theme', assign(normal.id, 'rainbow', current), 409);
    assert.equal(error.code, 'RAINBOW_IN_USE');
    const { data } = await forced.request('account/get');
    assert.deepEqual(data.themeGrant, { name: 'rainbow' });
    assert.equal((await normal.request('account/get')).data.themeGrant, null);
    await forced.request('account/theme/leave', {}, 403);
    await forced.request('account/update', { ...data, themeGrant: null, settings: { ...data.settings, theme: 'dark' } });
    assert.deepEqual((await forced.request('account/get')).data.themeGrant, { name: 'rainbow' });
    await admin.request('management/theme', assign(forced.id, null, current));
    const saved = (await forced.request('account/get')).data;
    assert.equal(saved.themeGrant, null);
    assert.equal(saved.settings.theme, 'dark');
});

test('Red can be declined but never self-issued or reapplied by an old preference', async t => {
    const { add } = await fixture(t);
    const admin = await add('admin', 'admin');
    const user = await add('member');
    const peer = await add('other');
    const read = async () => (await user.request('account/get')).data;
    const assign = async () => {
        const [record] = (await admin.request('management/directory', { kind: 'accounts', query: 'member' })).data;
        assert.equal(record.assignedTheme, null);
        await admin.request('management/theme', { ...record, theme: 'redgradient' });
    };
    const original = await user.client.records.get('preferences', 'settings');
    await user.client.records.put('preferences', 'settings', {
        public: false, data: { ...original.data, theme: 'redgradient' },
    }, { revision: original.revision });
    assert.equal((await read()).settings.theme, 'system');
    assert.equal((await read()).themeGrant, null);
    await assign();
    const grant = (await read()).themeGrant;
    assert.equal(grant.name, 'redgradient');
    await peer.request('account/theme/leave', grant);
    assert.deepEqual((await read()).themeGrant, grant);
    await user.request('account/theme/leave', grant);
    await user.request('account/theme/leave', grant);
    assert.equal((await read()).themeGrant, null);
    await assign();
    await user.request('account/theme/leave', grant);
    assert.notEqual((await read()).themeGrant.id, grant.id);
});

test('saved looks stay private and cannot activate restricted themes through preferences', async t => {
    const { add } = await fixture(t);
    const owner = await add('themes');
    const peer = await add('reader');
    const read = async actor => (await actor.request('account/get')).data;
    const initial = await read(owner);
    assert.deepEqual(initial.settings.savedThemes, []);
    const look = { name: 'Evening', theme: 'dark', accent: '#1270ab', tintBackground: true };
    const write = (current, savedThemes, status = 200) => owner.request('account/update', {
        _revision: current._revision, settings: { ...current.settings, savedThemes },
    }, status);
    await write(initial, [look]);
    const saved = await read(owner);
    assert.deepEqual(saved.settings.savedThemes, [look]);
    assert.deepEqual((await read(peer)).settings.savedThemes, []);
    await write(initial, [], 409);
    await write(saved, undefined);
    const after = await read(owner);
    assert.deepEqual(after.settings.savedThemes, [look]);
    for (const patch of [
        { name: '' }, { name: 'x'.repeat(37) }, { name: 'a\nb' }, { name: 'abc\u202ed' },
        { theme: 'exams' }, { theme: 'rainbow' }, { theme: 'redgradient' }, { accent: 'teal' },
        { accent: null }, { tintBackground: 'false' }, { grant: 'test' },
    ]) await write(after, [{ ...look, ...patch }], 400);
    await write(after, [look, { ...look, name: '  EVENING ' }], 400);
    await write(after, Array.from({ length: 13 }, (_, i) => ({ ...look, name: String(i) })), 400);
    assert.deepEqual((await read(owner)).settings.savedThemes, [look]);
    await write(after, []);
    assert.deepEqual((await read(owner)).settings.savedThemes, []);
});
