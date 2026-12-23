const { get, requireValue, versioned } = require('./records');
const { canViewLesson, visibleLesson } = require('./examAudience');
const { memberName } = require('./principals');

async function membership(req, classid, teacherOnly = false) {
    const { provider, user } = req;
    requireValue(provider && !user.parent, 403);
    const root = await get(provider.service, 'classes', classid);
    const teacher = root.data.teachers.includes(user.userinfo_id);
    requireValue(!root.data.archived && (teacher || (!teacherOnly && root.data.students.includes(user.userinfo_id))),
        403, 'You no longer have access to this class.');
    return { root, teacher };
}

async function itemAccess(req, kind, id, teacherOnly = false) {
    const service = req.provider.service;
    const item = await get(service, kind, id);
    const { root, teacher } = await membership(req, item.data.classid, teacherOnly);
    let parent = root;
    if (item.data.subjectid) {
        requireValue(root.data.subjects.includes(item.data.subjectid), 404);
        parent = await get(service, 'subjects', item.data.subjectid);
        requireValue(parent.data.classid === root.id, 404);
    }
    const relation = kind === 'materials' ? 'material' : kind;
    requireValue(!item.data.archived && parent.data[relation]?.includes(id), 404, 'Item no longer belongs to this class.');
    if (kind === 'lessons' || kind === 'homework') {
        requireValue(canViewLesson(item.data, req.user.userinfo_id, teacher, root.data.priorityStudents), 404);
    }
    return { item, teacher, parent, root };
}

async function visibleIds(req, kind, ids = [], teacher, root, parent) {
    if (teacher || !ids.length) return ids;
    const visible = [];
    // Bound fan-out when reopening classes with a long lesson history.
    for (let start = 0; start < ids.length; start += 8) {
        const batch = await Promise.all(ids.slice(start, start + 8).map(async id => {
            try {
                const { data } = await get(req.provider.service, kind, id);
                if (data.archived || data.classid !== root.id || (parent && data.subjectid !== parent)) return;
                if (canViewLesson(data, req.user.userinfo_id, false, root.data.priorityStudents)) return id;
            } catch (error) {
                if (error.status !== 404) throw error;
            }
        }));
        visible.push(...batch.filter(Boolean));
    }
    return visible;
}

async function present(req, record, kind, teacher) {
    const service = req.provider.service;
    const { lastEdit, administration, priorityStudents, ...data } = versioned(record);
    if (kind === 'lessons' || kind === 'homework') return visibleLesson(data, teacher);
    if (!teacher && (kind === 'subjects' || kind === 'classes')) {
        const root = kind === 'classes' ? record : (await membership(req, data.classid)).root;
        const parent = kind === 'subjects' ? record.id : null;
        data.lessons = await visibleIds(req, 'lessons', data.lessons, teacher, root, parent);
        data.homework = await visibleIds(req, 'homework', data.homework, teacher, root, parent);
    }
    if (kind === 'classes') {
        const names = async ids => Promise.all(ids.map(id => memberName(service, id)));
        [data.teachers, data.students] = await Promise.all([names(data.teachers), names(data.students)]);
    }
    return data;
}

module.exports = { membership, itemAccess, present };
