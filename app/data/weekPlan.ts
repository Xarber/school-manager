// SPDX-License-Identifier: AGPL-3.0-only
import type { ScheduleHour, StandardPeriod, WeekSchedule } from "./datamanager";
import { amendWeek, nextPeriod } from "@/utils/periods";

export type Weekday = WeekSchedule["day"];
export type Assignments = Record<string, string>;
type Span = Pick<ScheduleHour, "startTime" | "endTime">;

export const weekdays = [1, 2, 3, 4, 5, 6, 0] as const;
export const periodKey = (hour: Span) => hour.startTime.slice(0, 5) + " – " + hour.endTime.slice(0, 5);
export const slotKey = (day: Weekday, hour: Span) => day + "/" + periodKey(hour);

export function ordered(periods: StandardPeriod[]) {
    return [...periods].sort((a, b) => periodKey(a).localeCompare(periodKey(b)));
}

export function readPeriods(week: WeekSchedule[]) {
    const times = new Map<string, StandardPeriod>();
    for (const { day, hours } of week) {
        for (const hour of hours) {
            const key = periodKey(hour);
            const row = times.get(key) || {
                startTime: hour.startTime.slice(0, 5), endTime: hour.endTime.slice(0, 5), days: [],
            };
            if (!row.days.includes(day)) row.days.push(day);
            times.set(key, row);
        }
    }
    return ordered([...times.values()]);
}

export function newPeriod(periods: StandardPeriod[]): StandardPeriod {
    const time = periods.length ? nextPeriod(periods.map(period => ({ ...period, subjects: [] })))
        : { startTime: "08:00", endTime: "09:00" };
    return { ...time, days: periods.at(-1)?.days ?? [1, 2, 3, 4, 5] };
}

export function templateProblem(rows: StandardPeriod[]) {
    const unique = new Set<string>();
    const days = new Map<Weekday, StandardPeriod[]>();
    for (const row of ordered(rows)) {
        const { days: selected, startTime, endTime } = row;
        if (!selected.length) return "chooseDays";
        if (startTime >= endTime || ![startTime, endTime].every(time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time))) return "invalidTime";
        if (unique.has(periodKey(row))) return "duplicate";
        unique.add(periodKey(row));
        for (const day of selected) {
            const earlier = days.get(day) || [];
            if (!weekdays.includes(day)) return "chooseDays";
            if (earlier.length >= 40) return "tooMany";
            if (earlier.some(hour => hour.endTime > startTime)) return "overlap";
            days.set(day, [...earlier, row]);
        }
    }
    return null;
}

export function occupied(week: WeekSchedule[], day: Weekday, period: Span) {
    return week.find(entry => entry.day === day)?.hours.find(hour =>
        hour.startTime.slice(0, 5) < period.endTime && hour.endTime.slice(0, 5) > period.startTime);
}

export function assign(draft: Assignments, slot: string, subject: string) {
    const next = { ...draft };
    if (subject && draft[slot] !== subject) next[slot] = subject;
    else delete next[slot];
    return next;
}

// Templates are reusable blanks. Only explicitly chosen empty cells become
// real periods, and one conflict cancels the entire save.
export function planWeek(week: WeekSchedule[], periods: StandardPeriod[], draft: Assignments, subjects: string[]) {
    const error = templateProblem(periods);
    if (error) return { error };
    let schedule = week;
    let applied = 0;
    for (const period of periods) {
        for (const day of period.days) {
            const subject = draft[slotKey(day, period)];
            if (!subject) continue;
            if (!subjects.includes(subject)) return { error: "changed" };
            const { startTime, endTime } = period;
            const update = amendWeek(schedule, day, { startTime, endTime, subjects: [subject] });
            if (!update.schedule) return { error: "changed" };
            if (update.schedule.some(entry => entry.hours.length > 40)) return { error: "tooMany" };
            schedule = update.schedule;
            applied++;
        }
    }
    if (applied !== Object.keys(draft).length) return { error: "changed" };
    return { schedule, standardPeriods: ordered(periods) };
}
