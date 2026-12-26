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
    fillCandidates?: string[];
};

export function capacity(input: string) {
    if (!input.trim()) return -1;
    if (!/^[1-9]\d{0,2}$/.test(input.trim())) return null;
    const value = Number(input);
    return value <= 300 ? value : null;
}

export function remainingSeats(slot: Slot) {
    return slot.availability === -1 ? Infinity : Math.max(0, slot.availability - slot.students.length);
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
