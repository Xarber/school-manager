const { get, identifier, replace, requireValue, versioned } = require('./records');
const { readPrivate } = require('./privateData');
const { canViewLesson, visibleLesson } = require('./examAudience');
const { memberName } = require('./principals');

// A bookmark can outlive membership. Keep the saved list intact for
// restoration, and only select a classroom the user can still open.
async function classSelection(service, member, bookmarks, selected, { legacy = false } = {}) {
    const ids = [...new Set(bookmarks.map(identifier))];
    const classes = [];
    for (let start = 0; start < ids.length; start += 4) {
        const page = ids.slice(start, start + 4);
        const visible = await Promise.all(page.map(async id => {
            const root = await readPrivate(service, 'classes', id);
            // Only the original client has classes that have not moved yet.
            if (!root) return legacy;
            const { archived, teachers, students } = root.data;
            return !archived && (teachers.includes(member) || students.includes(member));
        }));
        classes.push(...page.filter((_, index) => visible[index]));
    }
    const keep = selected === 'oflclsid' || classes.includes(selected) || (legacy && !selected);
    return { classes, activeClassId: keep ? selected || '' : classes[0] || '' };
}

async function membership(req, classid, teacherOnly = false) {
    const { provider, user } = req;
    const familyRead = provider?.legacyBookmark && !teacherOnly && req.path.endsWith('/get');
    requireValue(provider && (!user.parent || familyRead), 403);
    const root = await get(provider.service, 'classes', classid);
    const teacher = !user.parent && root.data.teachers.includes(user.userinfo_id);
    requireValue(!root.data.archived && (teacher || (!teacherOnly && root.data.students.includes(user.userinfo_id))),
        403, 'You no longer have access to this class.');
    return { root, teacher };
}

async function itemAccess(req, kind, id, teacherOnly = false, archived = false) {
    const service = req.provider.service;
    const item = await get(service, kind, id);
    const { root, teacher } = await membership(req, item.data.classid, teacherOnly);
    let parent = root;
    if (item.data.subjectid) {
        requireValue(root.data.subjects.includes(item.data.subjectid), 404);
        parent = await get(service, 'subjects', item.data.subjectid);
        requireValue(!parent.data.archived && parent.data.classid === root.id, 404);
    }
    if (kind === 'materials') {
        requireValue(!req.body.classid || req.body.classid === root.id, 404);
        requireValue(!req.body.subjectid || req.body.subjectid === item.data.subjectid, 404);
    }
    const relation = kind === 'materials' ? 'material' : kind;
    requireValue(Boolean(item.data.archived) === archived && (!archived || teacher)
        && parent.data[relation]?.includes(id), 404, 'Item no longer belongs to this class.');
    if (kind === 'lessons' || kind === 'homework') {
        requireValue(canViewLesson(item.data, req.user.userinfo_id, teacher, root.data.priorityStudents), 404);
    }
    return { item, teacher, parent, root };
}

// A deletion changes just the child's revision. Keeping its original link
// allows recovery, and a partial network write cannot orphan a class record.
async function children(service, parent, kind) {
    const relation = kind === 'materials' ? 'material' : kind;
    const ids = parent.data[relation] || [];
    const records = [];
    const subject = parent.data.classid ? parent.id : null;
    const classid = parent.data.classid || parent.id;
    for (let start = 0; start < ids.length; start += 8) {
        const batch = await Promise.all(ids.slice(start, start + 8).map(id => readPrivate(service, kind, identifier(id))));
        for (const record of batch) {
            if (record?.data.classid === classid && (record.data.subjectid || null) === subject) records.push(record);
        }
    }
    return records;
}

async function visibleIds(req, parent, kind, teacher, root) {
    const rows = await children(req.provider.service, parent, kind);
    return rows.filter(({ data }) => !data.archived && (
        !['lessons', 'homework'].includes(kind)
        || canViewLesson(data, req.user.userinfo_id, teacher, root.data.priorityStudents)
    )).map(item => item.id);
}

async function present(req, record, kind, teacher) {
    const service = req.provider.service;
    const { lastEdit, createdWith, administration, priorityStudents, ...data } = versioned(record);
    if (kind === 'lessons' || kind === 'homework') return visibleLesson(data, teacher);
    if (kind === 'subjects' || kind === 'classes') {
        const root = kind === 'classes' || teacher ? record : (await membership(req, data.classid)).root;
        data.lessons = await visibleIds(req, record, 'lessons', teacher, root);
        data.homework = await visibleIds(req, record, 'homework', teacher, root);
        data.material = await visibleIds(req, record, 'materials', teacher, root);
    }
    if (kind === 'classes') {
        // An empty array also tells new clients this server supports planning.
        if (teacher) data.standardPeriods ??= [];
        else delete data.standardPeriods;
        data.subjects = await visibleIds(req, record, 'subjects', teacher, record);
        data.comunications = await visibleIds(req, record, 'comunications', teacher, record);
        const names = async ids => Promise.all(ids.map(id => memberName(service, id)));
        [data.teachers, data.students] = await Promise.all([names(data.teachers), names(data.students)]);
    }
    return data;
}

function setArchived(service, kind, item, archived) {
    const now = Date.now();
    return replace(service, kind, item, {
        ...item.data, archived, removedAt: archived ? now : null, editedAt: now,
    });
}

module.exports = { membership, classSelection, itemAccess, present, children, setArchived };
