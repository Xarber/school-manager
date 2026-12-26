// SPDX-License-Identifier: AGPL-3.0-only
// During the transition a shared class can move only when both generations
// of the app can use the same authoritative classroom and access checks.
const { randomUUID } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');
const { hash } = require('./xcenter');
const { Account } = require('./models/Account');
const { UserInfo, UserData } = require('./models/User');
const { Class } = require('./models/Class');
const { Invitation } = require('./models/Invitation');
const { readPrivate } = require('./privateData');
const { unresolvedStudents } = require('./legacyRoster');
const { ensure, amend, requireValue, RequestError } = require('./records');

const parallel = () => Boolean(process.env.XCENTER_DATABASE_KEY && process.env.LEGACY_ROLLOUT === 'parallel');
const bridge = () => parallel() && process.env.LEGACY_SHARED_CLASSES === 'bridge';
const busy = 'A class update or transfer is in progress. Try again shortly.';
const shared = 'Keep using your existing account until the class can move together.';

async function canMove(accountId, service) {
    if (!parallel()) return;
    const source = await Account.findById(accountId).select('userid').lean();
    requireValue(source, 403, 'Verify your legacy account again.');
    const [info, user] = await Promise.all([
        UserInfo.findOne({ userid: source.userid }).select('_id').lean(),
        UserData.findOne({ userid: source.userid }).select('userInfo classes').lean(),
    ]);
    requireValue(info && user && String(user.userInfo) === String(info._id), 409, 'Account needs repair.');
    const groups = await Class.find({
        $or: [{ teachers: info._id }, { students: info._id }, { _id: { $in: user.classes || [] } }],
    }).select('teachers students').sort({ _id: 1 }).lean();

    if (bridge()) {
        // Keep only a digest in the transaction. A change to the roster
        // while the browser is away must be reviewed on the next attempt.
        const missing = await unresolvedStudents(groups, service);
        const roster = groups.map(group => [group._id, group.teachers, group.students]);
        // Keep in-flight grants for intact classes compatible. A recovered
        // profile changes the digest even if the roster arrays did not move.
        return hash(JSON.stringify(missing.length ? [roster, missing] : roster));
    }

    for (const group of groups) {
        const members = [...group.students, ...group.teachers];
        requireValue(members.length && members.every(id => String(id) === String(info._id)), 409, shared, 'LEGACY_SHARED');
    }
    const ids = groups.map(group => group._id);
    requireValue(!ids.length || !await Invitation.exists({ for: 'class', targetid: { $in: ids } }), 409, shared, 'LEGACY_SHARED');
}

// Old writes can overlap. A handoff must see all earlier edits, including a
// classmate who already redeemed an invitation but is still joining the list.
// The private revision check works across overlapping Render deployments.
async function reserve(service, account, kind, now = Date.now()) {
    const key = randomUUID();
    const bucket = 'legacy-activity';
    const name = 'requests';
    await ensure(service, bucket, name, () => ({ active: [] }));
    await amend(service, bucket, name, previous => {
        const active = previous.active.filter(item => item.until > now);
        // A shared handoff also waits for a classmate editing through an
        // older client. Those requests can name only a lesson or a grade.
        const conflict = active.some(item => item.kind === 'bridge' || kind === 'bridge'
            || ((kind === 'transfer' || item.kind === 'transfer')
                && (item.account === account || item.kind === 'join' || kind === 'join')));
        requireValue(!conflict && active.length < 128, 409, busy, 'LEGACY_BUSY');
        active.push({ key, account, kind, until: now + 15 * 60_000 });
        return { active };
    }, 8);
    return async () => {
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                // A lost receipt can mean the lease is already gone. Read
                // the current revision and remove only this request's key.
                await amend(service, bucket, name, previous => {
                    if (!previous.active.some(item => item.key === key)) return null;
                    return { ...previous, active: previous.active.filter(item => item.key !== key) };
                }, 8);
                return;
            } catch (error) {
                if (attempt || !(error instanceof TypeError || error.status >= 500)) break;
                await sleep(500);
            }
        }
        // A stopped process or a longer outage still has a finite lease.
        console.warn('Legacy operation will expire on its own.');
    };
}

async function transfer(service, accountId, run, roster) {
    if (!accountId || !parallel()) return run();
    const release = await reserve(service, accountId, bridge() ? 'bridge' : 'transfer');
    try {
        const current = await canMove(accountId, service);
        if (roster !== undefined) requireValue(roster === current, 409, shared, 'LEGACY_SHARED');
        return await run();
    } finally {
        await release();
    }
}

async function legacyWrite(req, res, next) {
    if (!process.env.XCENTER_DATABASE_KEY) return next();
    if (!parallel()) return res.status(403).json({ error: 'Link X-Center ID before changing records.' });
    if (!req.user || req.provider || req.user.parent) return res.sendStatus(403);
    try {
        const service = { records: await req.app.locals.identity.serviceRecords() };
        const account = req.user.account_id;
        const joining = /^\/api\/invitation\/update\/?$/i.test(req.path);
        const release = await reserve(service, account, joining ? 'join' : 'write');
        // A prematurely closed socket does not prove that the database write
        // stopped. In that case the lease remains until its deadline.
        res.once('finish', release);
        const owner = await readPrivate(service, 'legacy-owners', account);
        if (owner) return res.status(401).json({ code: 'SESSION_EXPIRED' });
        return next();
    } catch (error) {
        if (error instanceof RequestError) return res.status(error.status).json({ code: error.code, error: error.message });
        next(error);
    }
}

module.exports = { parallel, bridge, canMove, transfer, legacyWrite, reserve };
