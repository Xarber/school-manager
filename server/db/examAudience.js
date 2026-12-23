const { isObjectIdOrHexString } = require('mongoose');

function validateAudience(values, students, selectable = true) {
    if (!Array.isArray(values) || values.length > students.length || (!selectable && values.length)) return null;
    const members = new Set(students.map(String));
    if (values.some(id => typeof id !== 'string' || !isObjectIdOrHexString(id) || !members.has(id))) return null;
    return [...new Set(values)];
}

// Restricted assignments and bookings follow current class membership.
function canViewLesson(lesson, userid, teacher, priority = []) {
    if (teacher) return true;
    if (lesson.hidden || (lesson.priorityOnly && !priority.includes(userid))) return false;
    const audience = lesson.audience || [];
    return !audience.length || audience.some(id => String(id) === String(userid));
}

function visibleLesson(lesson, teacher) {
    if (teacher) return lesson;
    const { audience, priorityOnly, hidden, ...visible } = lesson;
    return visible;
}

function needsLiveAccess(item) {
    return Boolean(item.hidden || item.priorityOnly || item.audience?.length);
}

module.exports = { needsLiveAccess, validateAudience, canViewLesson, visibleLesson };
