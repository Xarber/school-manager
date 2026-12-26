const { get, requireValue } = require('./records');
const { readPrivate } = require('./privateData');

function isAdministrator(req) {
    return Boolean(req.provider && !req.user.parent && req.provider.principal.data.role === 'admin');
}

function administrator(req) {
    requireValue(isAdministrator(req), 403, 'Administrator access is required.');
}

function schoolStaff(req, data, member) {
    // School role and membership are stored separately. A concurrent
    // suspension must win over an appointment left in an older roster.
    return isAdministrator(req) || Boolean(member && !member.data.disabled &&
        (data.administrators.includes(req.provider.principal.id) || data.administrators.includes(req.provider.subject)));
}

async function schoolById(req, id) {
    requireValue(typeof id === 'string' && /^[a-f0-9]{64}$/.test(id));
    const school = await get(req.provider.service, 'schools', id);
    requireValue(!school.data.archived, 404, 'School unavailable.');
    return school;
}

async function schoolAccess(req, id, staffOnly = false) {
    requireValue(req.provider && !req.user.parent, 403);
    const school = await schoolById(req, id);
    // Administrative control of the directory does not confer access to
    // student conversations, attendance or private school records.
    const member = await readPrivate(req.provider.service, 'school-people-' + id, req.provider.principal.id);
    const staff = schoolStaff(req, school.data, member);
    const authorized = member && !member.data.disabled;
    requireValue(staffOnly ? staff : authorized, 403, 'Verify your school membership.');
    return { school, staff, member };
}

module.exports = { administrator, isAdministrator, schoolStaff, schoolAccess, schoolById };
