// SPDX-License-Identifier: AGPL-3.0-only
const { Account } = require('./models/Account');
const { Class } = require('./models/Class');
const { Comunication } = require('./models/Comunication');
const { ComunicationResponse } = require('./models/ComunicationResponse');
const { Debug } = require('./models/Debug');
const { File } = require('./models/File');
const { Grade } = require('./models/Grade');
const { Invitation } = require('./models/Invitation');
const { Lesson } = require('./models/Lesson');
const { ScheduledLesson } = require('./models/Scheduled');
const { School } = require('./models/School');
const { Subject } = require('./models/Subject');
const { UserData, UserInfo } = require('./models/User');
const { requireValue } = require('./records');
const { readPrivate } = require('./privateData');

function checkRoster(condition) {
    requireValue(condition, 409, 'A class membership needs review before linking.', 'LEGACY_REVIEW');
}

// A missing profile is not proof that the person left. If any record can
// still identify or depend on them, require recovery before a transfer.
async function hasDependents(ids) {
    const member = { $in: ids };
    const matches = await Promise.all([
        Account.exists({ _id: member }),
        Debug.exists({ _id: member }),
        UserData.exists({ $or: [{ _id: member }, { userInfo: member }] }),
        Class.exists({ teachers: member }),
        School.exists({ $or: [{ admins: member }, { teachers: member }, { students: member }] }),
        Subject.exists({ teacher: member }),
        Lesson.exists({ teacher: member }),
        ScheduledLesson.exists({ $or: [{ 'dates.students': member }, { exclude: member }] }),
        Grade.exists({ user: member }),
        Comunication.exists({ sender: member }),
        ComunicationResponse.exists({ user: member }),
        Invitation.exists({ author: member }),
        File.exists({ author: member }),
    ]);
    return matches.some(Boolean);
}

async function unresolvedStudents(groups, service) {
    const ids = [...new Set(groups.flatMap(group => [...group.students, ...group.teachers]).map(String))];
    if (!ids.length) return [];
    const people = await UserInfo.find({ _id: { $in: ids } }).select('_id').lean();
    const known = new Set(people.map(person => String(person._id)));
    const missing = ids.filter(id => !known.has(id)).sort();
    if (!missing.length) return [];

    // Never invent a teacher, transfer their privileges or manufacture a
    // profile for a dangling reference. Only hold unowned student IDs.
    const exists = id => known.has(String(id));
    for (const group of groups) {
        checkRoster(group.teachers.every(exists));
        if (!group.students.every(exists)) checkRoster(group.teachers.length > 0);
    }
    checkRoster(!await hasDependents(missing));
    if (service) {
        for (const id of missing) checkRoster(!await readPrivate(service, 'members', id));
    }
    return missing;
}

module.exports = { unresolvedStudents, checkRoster };
