const { isObjectIdOrHexString } = require('mongoose');

function validateAudience(values, students, selectable = true) {
    if (!Array.isArray(values) || values.length > students.length || (!selectable && values.length)) return null;
    const members = new Set(students.map(String));
    if (values.some(id => typeof id !== 'string' || !isObjectIdOrHexString(id) || !members.has(id))) return null;
    return [...new Set(values)];
}

// Restricted assignments and bookings follow current class membership.
function inAudience(lesson, userid, priority = []) {
    if (lesson.priorityOnly && !priority.includes(userid)) return false;
    const audience = lesson.audience || [];
    return !audience.length || audience.some(id => String(id) === String(userid));
}

function canViewLesson(lesson, userid, teacher, priority) {
    return teacher || (!lesson.hidden && inAudience(lesson, userid, priority));
}

function visibleLesson(lesson, teacher) {
    if (teacher) return lesson;
    const { audience, priorityOnly, hidden, ...visible } = lesson;
    return visible;
}

function needsLiveAccess(item) {
    return Boolean(item.hidden || item.priorityOnly || item.audience?.length);
}

module.exports = { inAudience, needsLiveAccess, validateAudience, canViewLesson, visibleLesson };
