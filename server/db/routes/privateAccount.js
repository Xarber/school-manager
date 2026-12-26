const express = require('express');
const { z } = require('zod');
const { UserData } = require('../models/User');
const { validateIdentity } = require('../xcenter');
const { sessionsFor, revokeSession } = require('../providerSessions');
const { clearCookie } = require('../webSession');
const { assignments, grantFor, leaveRed } = require('../themeAssignments');
const { defaultSettings } = require('../principals');
const { readPrivate, preferences } = require('../privateData');
const { endpoint, ensure, get, all, replace, identifier, checkRevision, requireValue, stamped } = require('../records');

const router = express.Router();
const syncSchema = z.object({ settings: z.boolean(), planner: z.boolean(), study: z.boolean() }).strict();
const defaults = { settings: true, planner: true, study: true };

const accent = z.string().regex(/^(#[0-9a-f]{6})?$/i);
const savedTheme = z.object({
    name: z.string().trim().min(1).max(36).regex(/^[^\p{Cc}\p{Cf}]+$/u),
    theme: z.enum(['system', 'light', 'dark', 'schoolmanager']),
    accent, tintBackground: z.boolean(),
}).strict();
const savedThemes = z.array(savedTheme).max(12).refine(rows =>
    new Set(rows.map(item => item.name.normalize('NFC').toLowerCase())).size === rows.length);

async function syncOptions(client) {
    const record = await readPrivate(client, 'account', 'sync');
    return record ? syncSchema.parse(record.data) : defaults;
}

router.post('/account/get', endpoint(async req => {
    const { client, principal, subject, service } = req.provider;
    const person = principal.data;
    const [identity, user, options, themes] = await Promise.all([
        client.userInfo(), get(client, 'account', 'personal'), syncOptions(client), assignments(service),
    ]);
    requireValue(validateIdentity(identity).sub === subject, 403);
    const settings = options.settings ? await preferences(client, defaultSettings()) : null;
    const member = req.user.userinfo_id;
    const classes = [];
    // The user's list is a set of bookmarks. Only the roster can confer access.
    for (const id of user.data.classes) {
        const cls = await readPrivate(service, 'classes', identifier(id));
        if (cls && !cls.data.archived && (cls.data.teachers.includes(member) || cls.data.students.includes(member))) {
            classes.push(id);
        }
    }
    const selected = settings?.data.activeClassId;
    const activeClassId = (selected === 'oflclsid' || classes.includes(selected)) ? selected : classes[0] || '';
    // Older builds exposed the hidden palettes as ordinary preferences.
    // Preserve the saved record, but never turn it into an assignment.
    const preferred = settings?.data.theme;
    const theme = ['rainbow', 'redgradient'].includes(preferred) ? 'system' : preferred || 'system';
    return { data: {
        themeGrant: grantFor(themes, principal.id),
        _id: person.userDataId, userid: person.userid, _revision: settings?.revision ?? 0,
        name: [identity.given_name, identity.family_name].join(' '),
        userInfo: { _id: person.userInfoId, userid: person.userid, role: person.role, name: identity.given_name,
            surname: identity.family_name, email: identity.email, username: identity.preferred_username },
        birthday: user.data.birthday, grades: user.data.grades || [], classes,
        completedhomework: settings?.data.completedhomework || user.data.completedhomework || [],
        settings: { ...defaultSettings(), ...settings?.data, theme, activeClassId, lastEdit: undefined, completedhomework: undefined },
        syncOptions: options, addedAt: person.addedAt, editedAt: settings?.data.editedAt || user.data.editedAt,
    } };
}));

router.post('/account/theme/leave', endpoint(leaveRed));

router.post('/account/update', endpoint(async req => {
    const { client, principal } = req.provider;
    requireValue((await syncOptions(client)).settings, 403, 'Preferences sync is off.');
    const current = await preferences(client, defaultSettings());
    if (!checkRevision(current, req.body, principal.id)) return { revision: current.revision };
    const settings = z.object({
        theme: z.enum(['system', 'light', 'dark', 'schoolmanager', 'exams']).optional(),
        accent: accent.optional(),
        savedThemes: savedThemes.optional(),
        tintBackground: z.boolean().optional(),
    }).passthrough().parse(req.body.settings);
    // Keep an older device from erasing newer appearance preferences.
    settings.accent ??= current.data.accent;
    settings.tintBackground ??= current.data.tintBackground;
    settings.savedThemes ??= current.data.savedThemes;
    const user = new UserData({ userid: req.user.userid, settings, addedAt: principal.data.addedAt, editedAt: Date.now() });
    await user.validate();
    const completed = z.array(z.string().max(120)).max(1500).optional().parse(req.body.completedhomework);
    const next = {
        ...JSON.parse(JSON.stringify(user.settings)), completedhomework: completed ?? current.data.completedhomework ?? [],
        ...stamped(current.data, req.body, principal.id),
    };
    const saved = await replace(client, 'preferences', current, next);
    return { revision: saved.revision };
}));

router.get('/account/overview', endpoint(async req => {
    requireValue(req.provider.accountTotals === true, 403, 'Account totals unavailable.');
    const { storage, connectedApps } = await req.provider.client.accountOverview();
    requireValue([storage.used, storage.capacity, connectedApps].every(value =>
        Number.isSafeInteger(value) && value >= 0), 503);
    return { data: { storage: { used: storage.used, capacity: storage.capacity }, connectedApps } };
}));

router.get('/account/sync', endpoint(async req => {
    const record = await readPrivate(req.provider.client, 'account', 'sync');
    return { data: record?.data || defaults, revision: record?.revision || 0 };
}));

router.post('/account/sync', endpoint(async req => {
    const { client } = req.provider;
    const options = syncSchema.parse(req.body.data);
    const result = await client.records.put('account', 'sync', { public: false, data: options },
        { revision: z.number().int().nonnegative().parse(req.body.revision) });
    return { data: options, revision: result.revision };
}));

router.post('/debug/get', endpoint(async req => {
    const record = await readPrivate(req.provider.client, 'account', 'diagnostics');
    return { data: record?.data || { firstLaunch: false, launchCount: 0 } };
}));

router.post('/debug/update', endpoint(async req => {
    const { client } = req.provider;
    const current = await ensure(client, 'account', 'diagnostics', () => ({}));
    const metrics = z.object({
        firstLaunch: z.boolean(), firstLaunchDate: z.string().max(100), lastLaunchDate: z.string().max(100),
        launchCount: z.number().int().nonnegative(), appVersion: z.string().max(50),
    }).partial().parse(req.body);
    const saved = await replace(client, 'account', current, { ...current.data, ...metrics });
    return { data: saved.data };
}));

router.post('/account/sessions', endpoint(async req => ({ data: await sessionsFor(req) })));
router.post('/account/sessions/revoke', endpoint(async (req, res) => {
    const current = req.session.tokenId === req.body.sessionId;
    const revoked = await revokeSession(req, identifier(req.body.sessionId));
    if (current) clearCookie(req, res);
    return { current, revoked };
}));

const personal = z.object({
    id: z.string().uuid(), category: z.enum(['planner', 'study']),
    kind: z.enum(['homework', 'exam', 'goal', 'session', 'exercise', 'summary']),
    title: z.string().trim().min(1).max(120), description: z.string().max(20000).default(''),
    classid: z.string().max(120), subjectid: z.string().max(120),
    date: z.iso.datetime(), completed: z.boolean().default(false), removed: z.boolean().default(false),
    minutes: z.number().int().min(0).max(1440).optional(), progress: z.number().min(0).max(100).optional(),
    target: z.number().min(0).max(10000).optional(),
}).refine(value => ['homework', 'exam', 'goal'].includes(value.kind) === (value.category === 'planner'));

async function personalCollection(req) {
    const category = z.enum(['planner', 'study']).parse(req.body.category);
    requireValue((await syncOptions(req.provider.client))[category], 403, 'Sync for this category is off.');
    return 'personal-' + category;
}

router.post('/personal/list', endpoint(async req => {
    const entries = await all(req.provider.client, await personalCollection(req));
    return { data: entries.map(entry => ({ ...personal.parse(entry.data), _revision: entry.revision })) };
}));

router.post('/personal/get', endpoint(async req => {
    const entry = await get(req.provider.client, await personalCollection(req), req.body.id);
    return { data: { ...personal.parse(entry.data), _revision: entry.revision } };
}));

router.post('/personal/update', endpoint(async req => {
    const data = personal.parse(req.body);
    const collection = await personalCollection(req);
    const { client, principal } = req.provider;
    const current = await readPrivate(client, collection, data.id) || { id: data.id, revision: 0, data: {} };
    // A previous response may have been lost. Replay the accepted record,
    // never the caller's possibly changed copy of the same mutation.
    if (!checkRevision(current, req.body, principal.id)) {
        return { data: personal.parse(current.data), revision: current.revision };
    }
    const saved = await replace(client, collection, current, { ...data, ...stamped(current.data, req.body, principal.id) });
    return { data, revision: saved.revision };
}));

module.exports = { router, syncOptions };
