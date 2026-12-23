const test = require('node:test');
const assert = require('node:assert/strict');
const { fixture } = require('./testApi');

test('custom appearance is private, revisioned and survives edits from an older client', async t => {
    const { add } = await fixture(t);
    const owner = await add('appearance');
    const peer = await add('peer');
    const read = async actor => (await actor.request('account/get')).data;
    const initial = await read(owner);
    const edit = { _revision: initial._revision, settings: { ...initial.settings,
        theme: 'rainbow', accent: '#aabbcc', tintBackground: true } };
    await owner.request('account/update', edit);
    await owner.request('account/update', edit, 409);
    const after = await read(owner);
    assert.equal(after.settings.theme, 'rainbow');
    assert.equal(after.settings.accent, '#aabbcc');
    assert.equal((await read(peer)).settings.accent, '');
    const older = { ...after.settings, theme: 'system' };
    delete older.accent;
    delete older.tintBackground;
    await owner.request('account/update', { _revision: after._revision, settings: older });
    const updated = await read(owner);
    assert.equal(updated.settings.accent, '#aabbcc');
    assert.equal(updated.settings.tintBackground, true);
    for (const patch of [{ accent: 'url(https://example.test/)' }, { accent: '#zzz' }, { tintBackground: 'false' }, { theme: 'unknown' }]) {
        await owner.request('account/update', { _revision: updated._revision, settings: { ...updated.settings, ...patch } }, 400);
    }
    assert.equal((await read(owner))._revision, updated._revision);
});
