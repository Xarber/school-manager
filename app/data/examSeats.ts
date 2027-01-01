export type Slot = { day: string; availability: number; students: (string | 1)[] };
export type Campaign = {
    opensAt: string;
    priorityWindowMinutes: number;
    preNoticeMinutes: number;
    priorityReminderMinutes: number;
    regularReminderMinutes: number;
    notifyCoordinator: boolean;
};
export type Schedule = {
    _revision: number;
    dates: Slot[];
    lock: boolean;
    exclude: string[];
    campaign?: Campaign | null;
    allowed?: boolean;
    phase?: "hidden" | "locked" | "ended" | "scheduled" | "priority" | "complete" | "general";
    next?: number;
    total?: number;
    awaiting?: number;
    classRevision?: number;
    lessonRevision?: number;
    requestRevision?: number;
    fillCandidates?: string[];
};

// Only an ordinary, student-facing timetable can authorize an offline
// request. Never save the roster, priority rules or a teacher's schedule.
export function canRequest(schedule: Schedule | undefined, revision?: number) {
    return !!schedule && !!revision && schedule.requestRevision === revision && schedule._revision > 0 &&
        schedule.classRevision === undefined && typeof schedule.allowed === "boolean";
}

export function requestedSeat(schedule: Schedule, lessonid: string, revision: number | undefined, self: string, day: string | null) {
    if (!canRequest(schedule, revision) || !schedule.allowed || schedule.lock || schedule.exclude.includes(self)) return;
    const previousDay = schedule.dates.find(slot => slot.students.includes(self))?.day;
    if (day === null && !previousDay) return;
    if (day && !schedule.dates.some(slot => slot.day === day && remainingSeats(slot) > 0)) return;
    return { lessonid, _revision: schedule._revision, lessonRevision: revision, previousDay, day };
}

export function capacity(input: string) {
    if (!input.trim()) return -1;
    if (!/^[1-9]\d{0,2}$/.test(input.trim())) return null;
    const value = Number(input);
    return value <= 300 ? value : null;
}

export function remainingSeats(slot: Slot) {
    return slot.availability === -1 ? Infinity : Math.max(0, slot.availability - slot.students.length);
}

// A teacher's roster and swap picker both ask about every student.
// Read the reservations once, skipping anonymous seats in student views.
export function assignedSlots(dates: Slot[]) {
    const assigned = new Map<string, Slot>();
    for (const slot of dates) {
        for (const id of slot.students) {
            if (typeof id === "string" && !assigned.has(id)) assigned.set(id, slot);
        }
    }
    return assigned;
}

// Teacher changes are saved in one revision, including moves between slots.
export function assignSeat(schedule: Schedule, student: string, day: string | null) {
    const target = schedule.dates.find(slot => slot.day === day);
    if (day && (!target || (!remainingSeats(target) && !target.students.includes(student))
        || schedule.exclude.includes(student))) return null;
    const dates = schedule.dates.map(slot => {
        const students = slot.students.filter(id => id !== student);
        if (slot.day === day) students.push(student);
        return { ...slot, students };
    });
    return { ...schedule, dates };
}

export function slotTime(value: string, locale: string) {
    return new Date(value).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
}

export function slotOptions(days: string[], locale: string) {
    if (!days.length) return [];
    // Keep the formatter local to this list so a new time zone or language
    // takes effect when the editor opens again.
    const format = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
    return days.map(value => ({ value, title: format.format(new Date(value)) }));
}
