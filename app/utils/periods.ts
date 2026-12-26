import type { ScheduleHour, StandardPeriod, WeekSchedule } from "@/data/datamanager";

type Original = Pick<ScheduleHour, "startTime" | "endTime">;

export function samePeriod(hour: ScheduleHour, original?: Original) {
    return hour.startTime === original?.startTime && hour.endTime === original.endTime;
}

function minutes(time: string) {
    const [hour, minute] = time.split(":").map(Number);
    return hour * 60 + minute;
}

function clock(value: number) {
    return String(Math.floor(value / 60)).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0");
}

// Suggest the next free hour, including a gap between existing periods.
// Preserve the stored string as the edit key for legacy HH:mm:ss values.
export function nextPeriod(hours: ScheduleHour[]) {
    const spans = hours.map(hour => [minutes(hour.startTime), minutes(hour.endTime)])
        .filter(([start, end]) => start >= 0 && end <= 1439 && end > start)
        .sort(([a], [b]) => a - b);
    for (const first of [spans[0]?.[0] ?? 9 * 60, 0]) {
        let start = first;
        for (const [from, to] of spans) {
            if (start + 60 <= from) break;
            start = Math.max(start, to);
        }
        if (start + 60 <= 1439) return { startTime: clock(start), endTime: clock(start + 60) };
    }
    return { startTime: "09:00", endTime: "10:00" };
}

export function amendWeek(week: WeekSchedule[], day: WeekSchedule["day"], next: ScheduleHour | null, original?: Original) {
    const current = week.find(entry => entry.day === day);
    const previous = current?.hours ?? [];
    if (original && previous.filter(hour => samePeriod(hour, original)).length !== 1) return { error: "periodChanged" };
    const hours = previous.filter(hour => !samePeriod(hour, original));
    if (next) {
        if (!next.subjects.length || ![next.startTime, next.endTime].every(time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time))
            || next.startTime >= next.endTime) return { error: "invalidDate" };
        if (hours.some(hour => next.startTime < hour.endTime.slice(0, 5) && next.endTime > hour.startTime.slice(0, 5))) {
            return { error: "periodOverlap" };
        }
        hours.push(next);
        hours.sort((a, b) => a.startTime.localeCompare(b.startTime));
    }
    const updated = { day, hours, addedAt: current?.addedAt ?? new Date().toISOString(), editedAt: Date.now() };
    return { schedule: current ? week.map(entry => entry.day === day ? updated : entry) : [...week, updated] };
}

// Validate the whole selection before saving. One overlap must not leave
// Monday updated while Thursday is still showing an older timetable.
export function addPeriods(week: WeekSchedule[], days: WeekSchedule["day"][], period: ScheduleHour) {
    let schedule = week;
    if (!days.length) return { error: "invalidDate" };
    for (const day of new Set(days)) {
        const next = amendWeek(schedule, day, period);
        if (!next.schedule) return { error: next.error, conflict: day };
        schedule = next.schedule;
    }
    return { schedule };
}

// Offer times already in use on another day. Legacy seconds are not
// meaningful for school periods, and may vary between stored entries.
export function familiarTimes(week: WeekSchedule[], day: WeekSchedule["day"], templates: StandardPeriod[] = []) {
    const busy = week.find(entry => entry.day === day)?.hours ?? [];
    const choices = new Map<string, Original>();
    const standard = templates.filter(period => period.days.includes(day));
    for (const period of [...standard, ...week.flatMap(entry => entry.hours)]) {
        const startTime = period.startTime.slice(0, 5);
        const endTime = period.endTime.slice(0, 5);
        if (startTime >= endTime || busy.some(slot =>
            startTime < slot.endTime.slice(0, 5) && endTime > slot.startTime.slice(0, 5))) continue;
        choices.set(startTime + "-" + endTime, { startTime, endTime });
    }
    return [...choices.values()].sort((a, b) => a.startTime.localeCompare(b.startTime));
}
