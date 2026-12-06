const { isObjectIdOrHexString } = require('mongoose');

function validateAudience(values, students, isExam) {
    if (!Array.isArray(values) || values.length > students.length || (!isExam && values.length)) return null;
    const members = new Set(students.map(String));
    if (values.some(id => typeof id !== 'string' || !isObjectIdOrHexString(id) || !members.has(id))) return null;
    return [...new Set(values)];
}

function canViewLesson(lesson, userid, teacher) {
    const audience = lesson.audience || [];
    return teacher || !audience.length || audience.some(id => String(id) === String(userid));
}

function visibleLesson(lesson, teacher) {
    if (teacher) return lesson;
    const { audience, ...visible } = lesson;
    return visible;
}

module.exports = { validateAudience, canViewLesson, visibleLesson };
