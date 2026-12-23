const { z } = require('zod');
const { inAudience } = require('./examAudience');

const minutes = z.number().int().min(0).max(10080);
const reminder = z.union([z.literal(0), z.number().int().min(5).max(10080)]);
const campaign = z.object({
    opensAt: z.iso.datetime(),
    priorityWindowMinutes: minutes.default(180),
    preNoticeMinutes: minutes.default(60),
    priorityReminderMinutes: reminder.default(60),
    regularReminderMinutes: reminder.default(180),
    notifyCoordinator: z.boolean().default(false),
});

// The server's clock is authoritative. Booking must still work when a
// notification worker is offline or delivery has been delayed.
function phaseFor(schedule, lesson, group, now = Date.now()) {
    const { campaign: rules, exclude, dates } = schedule;
    const priority = group.priorityStudents || [];
    const eligible = group.students.filter(id => !exclude.includes(id) && inAudience(lesson, id, priority));
    const seated = new Set(dates.flatMap(slot => slot.students));
    const waiting = eligible.filter(id => !seated.has(id));
    const first = waiting.filter(id => priority.includes(id));
    const opens = rules && Date.parse(rules.opensAt);
    const deadline = rules && opens + rules.priorityWindowMinutes * 60_000;
    const result = { eligible, waiting, first, phase: 'general' };
    if (lesson.hidden) return { ...result, phase: 'hidden' };
    if (schedule.lock || schedule.archived) return { ...result, phase: 'locked' };
    if (!dates.some(slot => Date.parse(slot.day) > now)) return { ...result, phase: 'ended' };
    if (rules && now < opens) return { ...result, phase: 'scheduled', next: opens };
    if (rules && first.length && !schedule.generalAt && now < deadline) {
        return { ...result, phase: 'priority', next: deadline };
    }
    if (eligible.length && !waiting.length) result.phase = 'complete';
    return result;
}

function mayBook(state, student, group) {
    if (!state.eligible.includes(student)) return false;
    if (state.phase === 'priority') return group.priorityStudents?.includes(student) === true;
    return state.phase === 'general' || state.phase === 'complete';
}

// Once the window has opened to everyone a cancellation must not shut
// other students out. Only an explicit reschedule starts a new window.
function advance(schedule, lesson, group, now = Date.now()) {
    if (!schedule.campaign || schedule.generalAt) return schedule;
    const { phase } = phaseFor(schedule, lesson, group, now);
    if (phase === 'general' || phase === 'complete') return { ...schedule, generalAt: now };
    return schedule;
}

module.exports = { campaign, phaseFor, mayBook, advance };
