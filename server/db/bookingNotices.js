const { phaseFor } = require('./bookingPolicy');

const minute = 60_000;
const day = 24 * 60 * minute;

// Return only the most recent applicable notice for this member. A worker
// catching up after downtime must never replay a backlog of old reminders.
function bookingNotice(schedule, lesson, group, member, now) {
    const rules = schedule.campaign;
    if (!rules || schedule.archived || lesson.archived || group.archived || !lesson.scheduled
        || !lesson.isExam || lesson.schedule !== schedule._id) return;
    const state = phaseFor(schedule, lesson, group, now);
    if (['hidden', 'locked'].includes(state.phase)) return;
    const future = schedule.dates.filter(slot => Date.parse(slot.day) > now);
    if (!future.length) return;
    const opening = Date.parse(rules.opensAt);
    const deadline = opening + rules.priorityWindowMinutes * minute;
    const priority = group.priorityStudents || [];
    const hasWindow = deadline > opening && state.eligible.some(id => priority.includes(id));
    const early = !state.first.length && Math.max(opening, schedule.editedAt || opening);
    const general = hasWindow ? Math.min(schedule.generalAt || early || deadline, deadline) : opening;

    const notice = (kind, at) => {
        if (!Number.isFinite(at) || at > now || now >= at + day) return;
        return { kind, at, event: [schedule._id, opening, kind, at].join(':') };
    };
    if (rules.notifyCoordinator && schedule.coordinator === member && group.teachers.includes(member)) {
        if (state.phase === 'complete') return notice('complete', Math.max(opening, schedule.editedAt));
        if (hasWindow && state.phase === 'general') return notice('opened', general);
        return;
    }
    if (!state.waiting.includes(member)) return;
    if (!future.some(slot => slot.availability === -1 || slot.students.length < slot.availability)) return;
    if (state.phase === 'scheduled') {
        return notice('soon', opening - rules.preNoticeMinutes * minute);
    }
    const first = priority.includes(member);
    if (state.phase === 'priority' && !first) return notice('waiting', opening);
    const start = first ? opening : general;
    const interval = (first ? rules.priorityReminderMinutes : rules.regularReminderMinutes) * minute;
    if (!interval || now < start + interval) return notice('ready', start);
    return notice('reminder', start + Math.floor((now - start) / interval) * interval);
}

module.exports = { bookingNotice, minute, day };
