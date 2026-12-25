// SPDX-License-Identifier: AGPL-3.0-only
const { randomUUID } = require('node:crypto');
const { readPrivate } = require('./privateData');
const { get, replace, requireValue } = require('./records');
const { administrator } = require('./schoolAccess');

// One conditional write covers both the unique Rainbow assignment and the
// optional Red grants. Neither a display name nor account preferences confer
// access. The caller only ever receives their own grant.
async function assignments(service) {
    return await readPrivate(service, 'appearance', 'assignments') || {
        id: 'assignments', revision: 0, data: { rainbow: null, red: {} },
    };
}

function grantFor(record, id) {
    const { rainbow, red } = record.data;
    if (rainbow === id) return { name: 'rainbow' };
    return Object.hasOwn(red, id) ? { name: 'redgradient', id: red[id] } : null;
}

function recordChange(req, record, data, target, action) {
    const { principal, service } = req.provider;
    const change = { actor: principal.id, target, action, at: Date.now() };
    return replace(service, 'appearance', record, { ...data, lastChange: change });
}

async function assignTheme(req) {
    administrator(req);
    const { service } = req.provider;
    const { id, revision, themeRevision, theme } = req.body;
    requireValue([null, 'rainbow', 'redgradient'].includes(theme));
    const account = await get(service, 'principals', id);
    requireValue(account.data.ready && (!theme || !account.data.disabled), 403);
    const record = await assignments(service);
    requireValue(account.revision === revision && record.revision === themeRevision, 409);
    const current = grantFor(record, id)?.name || null;
    if (current === theme) return;
    if (theme === 'rainbow') requireValue(!record.data.rainbow, 409,
        'Remove the existing Rainbow assignment first.', 'RAINBOW_IN_USE');

    const data = record.data;
    if (data.rainbow === id) data.rainbow = null;
    delete data.red[id];
    if (theme === 'rainbow') data.rainbow = id;
    if (theme === 'redgradient') data.red[id] = randomUUID();
    await recordChange(req, record, data, id, theme || 'clear');
}

// A delayed opt-out can revoke only the same Red grant. It cannot change
// Rainbow, revoke another user's color, or cancel a later reassignment.
async function leaveRed(req) {
    const { service, principal } = req.provider;
    const record = await assignments(service);
    const grant = grantFor(record, principal.id);
    requireValue(grant?.name !== 'rainbow', 403);
    if (!grant || grant.id !== req.body.id) return;
    delete record.data.red[principal.id];
    await recordChange(req, record, record.data, principal.id, 'decline');
}

module.exports = { assignments, grantFor, assignTheme, leaveRed };
