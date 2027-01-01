const mongoose = require('mongoose');
const { Account } = require('./models/Account');
const { UserData, UserInfo } = require('./models/User');
const { Debug } = require('./models/Debug');
const { hash } = require('./xcenter');
const { readPrivate, preferences } = require('./privateData');
const { amend, ensure, get, requireValue, objectId } = require('./records');

const issuer = 'https://id.xcenter.it';
const principalId = subject => hash(issuer + ':' + process.env.XCENTER_CLIENT_ID + ':' + subject);
const json = value => JSON.parse(JSON.stringify(value));

function hasLegacyDatabase() {
    return mongoose.connection.readyState === 1;
}

// The original account is a source, never the source of truth for a
// new X-Center user. A matching email only prompts explicit verification.
async function legacySource(identity, accountId) {
    if (!hasLegacyDatabase()) {
        requireValue(!accountId && !process.env.MONGODB_URI, 503, 'Legacy account checks are unavailable.');
        return null;
    }
    const account = accountId ? await Account.findById(accountId).lean()
        : await Account.findOne({ xcenterIssuer: issuer, xcenterSubject: identity.sub }).lean();
    if (!account) {
        requireValue(!accountId, 403, 'Verify your legacy account again.');
        const email = identity.email.toLowerCase().replace(/[.*+?^\x24{}()|[\]\\]/g, '\\$&');
        requireValue(!await UserInfo.exists({ email: new RegExp('^' + email + '$', 'i') }),
            409, 'Choose Migrate an existing School Manager account to keep your data.', 'LEGACY_REQUIRED');
        return null;
    }
    requireValue(account.active && !account.locked && (!account.xcenterSubject
        || (account.xcenterSubject === identity.sub && account.xcenterIssuer === issuer)), 403, 'Account unavailable.');
    const filter = { userid: account.userid };
    const [info, user, debug] = await Promise.all([
        UserInfo.findOne(filter).lean(), UserData.findOne(filter).lean(), Debug.findOne(filter).lean(),
    ]);
    requireValue(info && user && debug && String(user.userInfo) === String(info._id), 409, 'Account needs repair.');
    // Older versions automatically assigned “teacher” during registration.
    // Preserve existing teaching assignments without turning that default
    // into staff approval for a student who never taught a class.
    if (info.role === 'teacher') {
        const { Class } = require('./models/Class');
        if (!await Class.exists({ teachers: info._id })) info.role = 'student';
    }
    return json({ account, info, user, debug });
}

function defaultSettings() {
    return json(new UserData({ settings: {} }).settings);
}

async function importOwner(client, principal, legacy) {
    // The old database defaults to English. A new account should keep
    // the language of the device that opened the sign-in screen.
    const defaults = legacy?.user.settings || { ...defaultSettings(), language: 'system' };
    await preferences(client, defaults);
    const origin = legacy?.user;
    await ensure(client, 'account', 'personal', () => ({
        schema: 1, birthday: origin?.birthday || '', completedhomework: origin?.completedhomework || [],
        grades: origin?.grades || [], classes: origin?.classes || [],
        addedAt: principal.addedAt, editedAt: Date.now(),
    }));
    if (legacy) {
        await ensure(client, 'account', 'diagnostics', () => ({
            firstLaunch: legacy.debug.firstLaunch, firstLaunchDate: legacy.debug.firstLaunchDate || '',
            lastLaunchDate: legacy.debug.lastLaunchDate || '', launchCount: legacy.debug.launchCount || 0,
            appVersion: legacy.debug.appVersion || '', editedAt: legacy.debug.editedAt,
        }));
    }
}

async function accountFor(service, client, identity, accountId, findSource = legacySource) {
    const id = principalId(identity.sub);
    const current = await readPrivate(service, 'principals', id);
    if (current) {
        requireValue(!accountId || current.data.accountId === accountId, 409, 'This identity already belongs to another account.');
        requireValue(!current.data.disabled, 403, 'Account unavailable.');
    }
    const legacy = current?.data.ready ? null : await findSource(identity, current?.data.legacyId || accountId);
    // A competing claimant must not leave a second, unusable principal if
    // an existing owner has already started or completed this migration.
    if (legacy && !current) {
        const existing = await readPrivate(service, 'legacy-owners', legacy.account._id);
        requireValue(!existing || existing.data.principal === id, 409, 'This School Manager account has already been migrated.');
    }
    const actor = await ensure(service, 'principals', id, () => ({
        accountId: legacy?.account._id || objectId(), userInfoId: legacy?.info._id || objectId(),
        userDataId: legacy?.user._id || objectId(), debugId: legacy?.debug._id || objectId(),
        userid: legacy?.account.userid || 'xid_' + id,
        role: (process.env.SCHOOL_ADMIN_SUBJECTS || '').split(',').map(item => item.trim()).includes(identity.sub)
            ? 'admin' : legacy?.info.role || 'student', addedAt: legacy?.account.addedAt || new Date().toISOString(),
        legacyId: legacy?.account._id || null, disabled: false, ready: false,
    }));
    const person = actor.data;
    requireValue(!person.disabled && (!accountId || person.accountId === accountId), 409, 'Account link changed.');

    if (person.legacyId) {
        // Only one principal may own a legacy ID. A racing or interrupted
        // operation cannot obtain a session until both directions agree.
        const claim = await ensure(service, 'legacy-owners', person.legacyId, () => ({ principal: id }));
        requireValue(claim.data.principal === id, 409, 'This School Manager account has already been migrated.');
        if (!person.ready) requireValue(legacy?.account._id === person.legacyId, 409, 'Verify the legacy account again.');
    }

    if (!person.ready) {
        await importOwner(client, person, legacy);
        if (legacy) {
            const { importClasses } = require('./importClasses');
            const classes = await importClasses(service, legacy);
            await amend(client, 'account', 'personal', data => ({
                ...data, classes: [...new Set([...data.classes, ...classes])],
            }));
        }
    }

    const names = { name: identity.given_name, surname: identity.family_name, username: identity.preferred_username };
    const card = await ensure(service, 'members', person.userInfoId, () => ({ ...names, principal: id }));
    requireValue(!card.data.principal || card.data.principal === id, 409, 'This directory entry is already linked.');
    if (card.data.principal !== id || Object.keys(names).some(key => card.data[key] !== names[key])) {
        await amend(service, 'members', person.userInfoId, previous => {
            requireValue(!previous.principal || previous.principal === id, 409);
            return { ...names, principal: id };
        });
    }
    if (person.ready) return actor;
    return amend(service, 'principals', id, previous => ({ ...previous, ready: true }));
}

async function memberName(service, id) {
    const { data } = await get(service, 'members', id);
    return { _id: id, name: data.name, surname: data.surname, username: data.username };
}

module.exports = { principalId, accountFor, legacySource, memberName, hasLegacyDatabase, defaultSettings };
