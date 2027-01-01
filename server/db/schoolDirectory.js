// SPDX-License-Identifier: AGPL-3.0-only
const { randomUUID } = require('node:crypto');
const { hash } = require('./xcenter');
const { all, ensure, get, replace, requireValue } = require('./records');
const { readPrivate } = require('./privateData');
const { administrator, isAdministrator, schoolById, schoolStaff } = require('./schoolAccess');
const { people } = require('./schoolEnrollment');

const reports = 'school-domain-reports';
const month = 30 * 24 * 60 * 60_000;
const pendingReports = new WeakMap();

function reportDomain({ app, provider }, domain) {
    // A class often submits one missing domain together. Only the anonymous
    // write is identical. Resolve the school independently on every request.
    if (!pendingReports.has(app)) pendingReports.set(app, new Map());
    const pending = pendingReports.get(app);
    if (!pending.has(domain)) {
        const write = saveReport(provider.service, domain).finally(() => pending.delete(domain));
        pending.set(domain, write);
    }
    return pending.get(domain);
}

async function saveReport(service, domain) {
    // One record per domain even if a whole class tries to join. Keep
    // names, addresses, account IDs and mail challenges out of this inbox.
    const now = Date.now();
    const id = hash(domain);
    const fresh = () => ({ domain, reportedAt: now, expiresAt: now + month, requestId: randomUUID() });
    const report = await ensure(service, reports, id, fresh);
    if (report.data.expiresAt <= now) {
        try {
            await replace(service, reports, report, fresh());
        } catch (error) {
            if (![409, 412].includes(error.status)) throw error;
            // Another report or the expiry sweep won the conditional write.
            await ensure(service, reports, id, fresh);
        }
    }
}

async function dismissDomain(req) {
    administrator(req);
    const report = await get(req.provider.service, reports, req.body.id);
    requireValue(report.revision === req.body.revision && report.data.requestId === req.body.requestId
        && !report.data.dismissed && report.data.expiresAt > Date.now(), 409);
    // Keep only a temporary suppression marker. Another submission cannot
    // put this domain straight back at the top of the administrator inbox.
    await replace(req.provider.service, reports, report, { dismissed: true, expiresAt: report.data.expiresAt });
}

async function entry(req, school) {
    const { id, data } = school;
    const { service, principal } = req.provider;
    const member = await readPrivate(service, people(school), principal.id);
    const joined = Boolean(member && !member.data.disabled);
    return {
        id, name: data.name, domain: data.domain, city: data.city,
        joined, staff: schoolStaff(req, data, member),
        suspended: member?.data.disabled === true && !member.data.released,
        canPublish: joined && data.administrators.includes(principal.id),
    };
}

async function memberships(req) {
    const { client, service } = req.provider;
    // Private records are an index, never proof. Check the live roster for
    // every entry, including ones left behind by a transfer or erasure.
    const schools = [];
    for (const { id } of await all(client, 'schools')) {
        if (!/^[a-f0-9]{64}$/.test(id)) continue;
        const school = await readPrivate(service, 'schools', id);
        if (!school || school.data.archived) continue;
        const item = await entry(req, school);
        if (item.joined) schools.push(item);
    }
    return schools;
}

async function directory(req) {
    const { view, schoolId } = req.query;
    const { service } = req.provider;
    const admin = isAdministrator(req);
    if (view === 'office') administrator(req);
    else requireValue(view === undefined || view === 'mine');

    if (schoolId !== undefined) {
        const item = await entry(req, await schoolById(req, schoolId));
        const visible = view !== 'mine' || item.joined || item.suspended;
        return { admin, schools: visible ? [item] : [] };
    }
    if (view === 'mine') return { admin, schools: await memberships(req) };

    // Older builds still select an institution before entering an email.
    // They never receive requests from the administrator inbox.
    const records = await all(service, 'schools');
    const active = records.filter(record => !record.data.archived);
    if (!view) return { admin, schools: await Promise.all(active.map(school => entry(req, school))) };

    const known = new Set(records.map(record => record.id));
    const pending = (await all(service, reports))
        .filter(({ id, data }) => !known.has(id) && !data.dismissed && data.expiresAt > Date.now())
        .sort((a, b) => b.data.reportedAt - a.data.reportedAt)
        .map(({ id, revision, data }) => ({ id, revision, domain: data.domain, requestId: data.requestId }));
    const schools = active.map(({ id, data }) => ({
        id, name: data.name, domain: data.domain, city: data.city,
        staff: true, joined: false, canPublish: false,
    }));
    return { admin, schools, reports: pending };
}

module.exports = { directory, reportDomain, dismissDomain };
