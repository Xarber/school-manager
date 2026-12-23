const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { fixture } = require('./testApi');

test('only the author can access a private idea and change the observed version', async t => {
    const { add, service } = await fixture(t);
    const author = await add('writer');
    const admin = await add('manager', 'admin');
    const at = new Date().toISOString();
    const state = { status: 'pending', reference: '', version: '' };
    const idea = {
        id: randomUUID(), ...state, title: 'Quieter study timer', description: '', steps: '',
        category: 'feature', priority: 'normal', created: at, updated: at, history: [{ ...state, at }],
    };
    const invalid = { ...idea, status: 'implemented', history: [{ ...state, status: 'implemented', at }] };
    await author.request('ideas/save', { idea: invalid, revision: 0 }, 400);
    const saved = await author.request('ideas/save', { idea, revision: 0 });
    assert.equal(saved.revision, 1);
    assert.deepEqual((await author.request('ideas', null)).data, [{ idea, revision: 1 }]);
    assert.deepEqual((await admin.request('ideas', null)).data, []);
    assert.deepEqual((await service.records.list('developer-ideas')).records, []);
    await admin.request('ideas/remove', { id: idea.id, revision: 1 }, 404);
    await author.request('ideas/save', { idea, revision: 0 }, 409);
    await author.request('ideas/remove', { id: idea.id, revision: 0 }, 409);
    await author.request('ideas/remove', { id: idea.id, revision: 1 });
    assert.deepEqual((await author.request('ideas', null)).data, []);
});
