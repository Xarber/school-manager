import type { ScheduleHour, WeekSchedule } from "@/data/datamanager";

type Original = Pick<ScheduleHour, "startTime" | "endTime">;

export function samePeriod(hour: ScheduleHour, original?: Original) {
    return hour.startTime === original?.startTime && hour.endTime === original.endTime;
}

export function amendWeek(week: WeekSchedule[], day: WeekSchedule["day"], next: ScheduleHour | null, original?: Original) {
    const current = week.find(entry => entry.day === day);
    const previous = current?.hours ?? [];
    if (original && !previous.some(hour => samePeriod(hour, original))) return { error: "periodChanged" };
    const hours = previous.filter(hour => !samePeriod(hour, original));
    if (next) {
        if (next.startTime >= next.endTime) return { error: "invalidDate" };
        if (hours.some(hour => next.startTime < hour.endTime && next.endTime > hour.startTime)) {
            return { error: "periodOverlap" };
        }
        hours.push(next);
        hours.sort((a, b) => a.startTime.localeCompare(b.startTime));
    }
    const updated = { day, hours, addedAt: current?.addedAt ?? new Date().toISOString(), editedAt: Date.now() };
    return { schedule: current ? week.map(entry => entry.day === day ? updated : entry) : [...week, updated] };
}
