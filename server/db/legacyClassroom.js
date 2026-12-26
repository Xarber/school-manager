// SPDX-License-Identifier: AGPL-3.0-only
// Old installations keep their existing account and session. When a class
// moves, delegate only its original operations to the new classroom routes.
// No private container, new account feature or staff role is granted here.
const express = require('express');
const { Class } = require('./models/Class');
const { Subject } = require('./models/Subject');
const { Grade } = require('./models/Grade');
const { Invitation } = require('./models/Invitation');
const { UserData, UserInfo } = require('./models/User');
const { parallel } = require('./legacyRollout');
const { validLegacyRead } = require('./legacyMigration');
const { readPrivate } = require('./privateData');
const { ensure, requireValue, RequestError } = require('./records');
const { hash } = require('./xcenter');

const classroom = express.Router();
classroom.use(require('./routes/classes/registry').router);
classroom.use('/classes', require('./routes/classes/trash'));
classroom.use('/classes/scheduled', require('./routes/classes/bookings').router);
classroom.use('/classes', require('./routes/classes/register').router);
classroom.use('/invitation', require('./routes/classes/access'));
classroom.use((req, res) => res.sendStatus(404));

const operations = /^\/(users|invitation|classes(?:\/(?:subjects|lessons|scheduled|grades|homework|materials|comunications(?:\/responses)?))?)\/(add|get|update|delete)\/?$/i;
const fields = {
    classes: 'classid', subjects: 'subjectid', lessons: 'lessonid', scheduled: 'lessonid',
    grades: 'gradeid', homework: 'homeworkid', materials: 'materialid', comunications: 'comunicationid',
};

// An older editor may omit the revision it read. Only reuse the version
// actually returned to that session, never the latest version on the server.
// A restart or eviction requires the editor to reload before it can save.
const receipts = new Map();
function readReceipt(req, kind, action, id, classid) {
    const prefix = hash(req.user.session_id) + '/' + kind + '/';
    if (id && req.body._revision === undefined && (action !== 'get')) {
        const previous = receipts.get(prefix + id);
        if (previous?.classid === classid) req.body._revision = previous.revision;
    }
    req.rememberLegacyRead = function remember(row) {
        if (Array.isArray(row)) return row.forEach(remember);
        if (Array.isArray(row.data)) return remember(row.data);
        const item = kind === 'scheduled' ? id : row._id;
        if (!item || !Number.isSafeInteger(row._revision)) return;
        receipts.set(prefix + item, { classid, revision: row._revision });
        if (receipts.size > 4096) receipts.delete(receipts.keys().next().value);
    };
}

// Child-only routes existed before the client supplied a class ID. Resolve
// the authoritative parent first, and reject contradictory request fields.
async function parentFor(service, kind, id) {
    if (kind === 'scheduled') kind = 'lessons';
    const copy = await readPrivate(service, kind, id);
    if (copy) return copy.data.classid;
    const field = kind === 'materials' ? 'material' : kind;
    let group = await Class.findOne({ [field]: id }).select('_id').lean();
    if (!group && ['lessons', 'homework', 'materials'].includes(kind)) {
        const subject = await Subject.findOne({ [field]: id }).select('_id').lean();
        if (subject) group = await Class.findOne({ subjects: subject._id }).select('_id').lean();
    }
    return group && String(group._id);
}

async function target(req, service, kind, id) {
    const body = req.body;
    if (kind === 'invitation') {
        if (req.path.toLowerCase().replace(/\/$/, '') === '/invitation/add') return body.targetid;
        requireValue(typeof body.code === 'string' && /^[a-z0-9_-]{1,64}$/i.test(body.code));
        const code = body.code.toUpperCase();
        const active = await readPrivate(service, 'invitations', code);
        if (active) return active.data.targetid;
        const previous = await Invitation.findOne({ code }).select('targetid').lean();
        return previous && String(previous.targetid);
    }

    let classid = body.classid;
    const check = owner => {
        if (!owner) return;
        requireValue(!classid || owner === classid, 403);
        classid = owner;
    };
    if (kind === 'grades' && id) {
        const grade = await Grade.findById(id).select('class').lean();
        check(grade ? String(grade.class) : receipts.get(hash(req.user.session_id) + '/grades/' + id)?.classid);
    } else if (id && kind !== 'classes') {
        check(await parentFor(service, kind, id));
    }
    if (body.subjectid && kind !== 'subjects') check(await parentFor(service, 'subjects', body.subjectid));
    if (kind === 'grades' && body.examid) check(await parentFor(service, 'lessons', body.examid));
    if (kind === 'grades' && body.homeworkid) check(await parentFor(service, 'homework', body.homeworkid));
    return classid;
}

async function movedClass(service, classid, member) {
    if (!classid) return null;
    const root = await readPrivate(service, 'classes', classid);
    if (root) return root;
    const marker = await readPrivate(service, 'legacy-classes', classid);
    if (!marker) return null;
    // A previous import stopped after staging some children. A current
    // member may finish the existing copy, never start an unsolicited one.
    requireValue(!marker.data.published, 503, 'This class needs recovery.');
    const source = await Class.findOne({ _id: classid, $or: [{ teachers: member }, { students: member }] }).lean();
    requireValue(source, 403);
    return require('./importClasses').importClass(service, JSON.parse(JSON.stringify(source)));
}

// The previous grade book also has an all-classes view. Select one source
// per class. In particular, never return an archived or revoked grade by
// reading its older copy from the original database.
async function ownGrades(service, user) {
    const member = user.userinfo_id;
    const profile = await UserData.findOne({ _id: user.userdata_id, userInfo: member }).select('classes').lean();
    requireValue(profile, 403);
    const results = [];
    for (const id of new Set(profile.classes.map(String))) {
        const root = await movedClass(service, id, member);
        if (root) {
            if (!root.data.archived && root.data.students.includes(member)) {
                const { visibleGrades } = require('./routes/classes/register');
                results.push(...await visibleGrades(service, id, member));
            }
        } else if (await Class.exists({ _id: id, students: member })) {
            results.push(...await Grade.find({ user: member, class: id }).lean());
        }
    }
    return results;
}

async function legacyClassroom(req, res, next) {
    if (!parallel() || req.method !== 'POST') return next();
    const match = operations.exec(req.path);
    if (!match) return next();
    const [section, child] = match[1].toLowerCase().split('/');
    const kind = child || section;
    const action = match[2].toLowerCase();
    if (kind === 'classes' && action === 'add') return next();

    try {
        requireValue(validLegacyRead(req.body));
        const service = { records: await req.app.locals.identity.serviceRecords() };
        const member = req.user.userinfo_id;
        const id = fields[kind] && req.body[fields[kind]];
        const classid = await target(req, service, kind, id);
        if (kind === 'grades' && action === 'get' && !classid && req.body.userid === member) {
            return res.json({ success: true, data: await ownGrades(service, req.user) });
        }
        const root = await movedClass(service, classid, member);
        if (!root) return next();
        requireValue(root.data.migratedAt && !root.data.archived, 403);
        const joining = kind === 'invitation' && ['get', 'update'].includes(action);
        const teacher = root.data.teachers.includes(member);
        requireValue(joining || teacher || root.data.students.includes(member), 403);
        requireValue(!req.user.parent || action === 'get', 403);

        const info = await UserInfo.findById(member).select('name surname role').lean();
        requireValue(info, 403);
        const role = info.role === 'teacher' && (teacher || await Class.exists({ teachers: member })) ? 'teacher' : 'student';
        const legacyMember = () => ensure(service, 'members', member, () => ({ name: info.name, surname: info.surname }));
        const legacyBookmark = async id => {
            requireValue(id === classid, 403);
            const updated = await UserData.updateOne({ _id: req.user.userdata_id, userInfo: member },
                { $addToSet: { classes: id } });
            requireValue(updated.matchedCount, 409);
        };
        req.provider = { service, legacyMember, legacyBookmark, principal: { id: 'legacy-' + member, data: { role, userInfoId: member } } };
        if (kind !== 'invitation') req.body.classid = classid;
        if (fields[kind]) readReceipt(req, kind, action, id, classid);
        return classroom(req, res, next);
    } catch (error) {
        if (error instanceof RequestError) return res.status(error.status).json({ error: error.message });
        next(error);
    }
}

module.exports = { legacyClassroom, movedClass };
