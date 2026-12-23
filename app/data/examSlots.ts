import type { WeekSchedule } from "./datamanager";
import type { Campaign, Slot } from "./examSeats";
import { addDays, atTime, dayKey } from "@/utils/schoolDates";

export function timetableSlots(week: WeekSchedule[], subjectid: string, start: Date, end: Date,
    existing: Slot[], now: number) {
    const slots = new Set<number>();
    const taken = new Set(existing.map(slot => Date.parse(slot.day)));
    const day = new Date(start.getTime());
    day.setHours(12, 0, 0, 0);
    const last = dayKey(end);
    if (!subjectid || !Number.isFinite(day.getTime()) || !Number.isFinite(end.getTime())
        || last < dayKey(day) || last > dayKey(addDays(day, 90))) return [];
    // Step by local calendar day. Adding 24 hours would move a 9 AM class
    // across a daylight-saving boundary. Ignore nonexistent local times.
    for (let cursor = day; dayKey(cursor) <= last; cursor = addDays(cursor, 1)) {
        const periods = week.find(entry => entry.day === cursor.getDay())?.hours || [];
        for (const period of periods) {
            if (!period.subjects.some(subject => (typeof subject === "string" ? subject : subject._id) === subjectid)) continue;
            const candidate = atTime(cursor, period.startTime.slice(0, 5));
            if (!candidate || candidate.getTime() <= now || taken.has(candidate.getTime())) continue;
            slots.add(candidate.getTime());
        }
    }
    return [...slots].sort((a, b) => a - b).map(stamp => new Date(stamp).toISOString());
}

export function addSlots(existing: Slot[], selected: string[], availability: number) {
    const fresh = selected.map(day => ({ day, availability, students: [] }));
    return [...existing, ...fresh].sort((a, b) => Date.parse(a.day) - Date.parse(b.day));
}

export function defaultCampaign(now: Date): Campaign {
    return {
        opensAt: now.toISOString(), priorityWindowMinutes: 180, preNoticeMinutes: 60,
        priorityReminderMinutes: 60, regularReminderMinutes: 180, notifyCoordinator: false,
    };
}

export function validCampaign(rules: Campaign | null, dates: Slot[]) {
    if (!rules) return true;
    const opens = Date.parse(rules.opensAt);
    const minutes = [rules.priorityWindowMinutes, rules.preNoticeMinutes,
        rules.priorityReminderMinutes, rules.regularReminderMinutes];
    return Number.isFinite(opens) && dates.some(slot => Date.parse(slot.day) > opens)
        && minutes.every(value => Number.isSafeInteger(value) && value >= 0 && value <= 10080)
        && minutes.slice(2).every(value => value === 0 || value >= 5);
}
