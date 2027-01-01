import { dayKey, onDay, schoolDate, timeKey } from "@/utils/schoolDates";
import type { HomeworkData, LessonData, SubjectData, WeekSchedule } from "./datamanager";
import type { Draft } from "./personal";
import type { Schedule } from "./examSeats";

type Reference = string | { _id: string };
export const refId = (value: Reference) => typeof value === "string" ? value : value._id;

export type Activity = {
    id: string;
    kind: "homework" | "exam" | "lesson" | "goal" | "session";
    title: string;
    description: string;
    date: Date;
    subjectid: string;
    subject?: string;
    personal?: Draft;
    completed: boolean;
    scheduled?: boolean;
    booked?: boolean;
    openSeat?: boolean;
    teachingTimes?: string[];
};

type Sources = {
    classid: string;
    member: string;
    teacher?: boolean;
    subjects: SubjectData[];
    homework: HomeworkData[];
    completed: Reference[];
    lessons: LessonData[];
    schedules: Record<string, Schedule>;
    personal: Draft[];
};

// A clock tick changes a seat choice only after a start time passes.
// Rebuild the index when schedules change, including cancellations.
export function examStartAt(schedules: Sources["schedules"]) {
    const starts: number[] = [];
    for (const schedule of Object.values(schedules)) {
        for (const slot of schedule.dates) {
            const time = Date.parse(slot.day);
            if (Number.isFinite(time)) starts.push(time);
        }
    }
    starts.sort((a, b) => a - b);
    return (now: number) => {
        const next = boundary(starts, start => start <= now);
        return starts[next - 1] ?? -Infinity;
    };
}

export function assembleAgenda(source: Sources, now = Date.now()) {
    const subjects = new Map<string, SubjectData>();
    const parents = new Map<string, SubjectData>();
    const completed = new Set(source.completed.map(refId));
    for (const subject of source.subjects) {
        subjects.set(subject._id, subject);
        for (const item of [...subject.homework, ...subject.lessons]) parents.set(refId(item), subject);
    }
    const items: Activity[] = [];
    for (const task of source.homework) {
        const subject = parents.get(task._id);
        items.push({
            id: task._id, title: task.title, description: task.description, kind: "homework",
            date: schoolDate(task.dueDate), subjectid: subject?._id ?? "", subject: subject?.name,
            completed: task.completed ?? completed.has(task._id),
        });
    }
    for (const lesson of source.lessons) {
        const subject = parents.get(lesson._id);
        const schedule = lesson.scheduled ? source.schedules[lesson._id] : undefined;
        const dates = schedule?.dates.slice().sort((a, b) => Date.parse(a.day) - Date.parse(b.day));
        const slot = dates?.find(day => day.students.includes(source.member));
        const future = dates?.filter(day => Date.parse(day.day) > now);
        const available = future?.find(day => day.availability === -1 || day.students.length < day.availability);
        // Keep a reservation visible even after it started. Without one,
        // follow the remaining choices instead of an obsolete first date.
        const next = slot || (!source.teacher && available) || future?.[0] || dates?.at(-1);
        items.push({
            id: lesson._id, title: lesson.title, description: lesson.description, kind: lesson.isExam ? "exam" : "lesson",
            date: next ? new Date(next.day) : schoolDate(lesson.date + "T" + lesson.time),
            subjectid: subject?._id ?? "", subject: subject?.name, completed: false,
            scheduled: lesson.scheduled, booked: !!slot,
            ...(schedule && !source.teacher && { openSeat: !!(!slot && available && schedule.allowed && !schedule.lock) }),
            ...(dates && source.teacher && { teachingTimes: dates.map(entry => entry.day) }),
        });
    }
    for (const entry of source.personal) {
        if (entry.removed || (entry.classid && entry.classid !== source.classid)) continue;
        if (entry.kind === "exercise" || entry.kind === "summary") continue;
        items.push({
            id: entry.id, kind: entry.kind, title: entry.title, description: entry.description,
            date: new Date(entry.date), subjectid: entry.subjectid, subject: subjects.get(entry.subjectid)?.name,
            personal: entry, completed: entry.completed,
        });
    }
    return items.filter(item => Number.isFinite(item.date.getTime()))
        .sort((a, b) => a.date.getTime() - b.date.getTime() || a.id.localeCompare(b.id));
}

// The register needs one row per campaign. A teacher's calendar needs
// every period, including a second exam in the same subject on one day.
export function calendarActivities(items: Activity[]) {
    // The usual student agenda is already chronological and contains a
    // single entry per activity. Only teaching calendars need expansion.
    if (items.every((item, index) => !item.teachingTimes?.length &&
        (!index || items[index - 1].date.getTime() <= item.date.getTime()))) return items;
    return items.flatMap(item => item.teachingTimes?.length
        ? item.teachingTimes.map(day => ({ ...item, date: new Date(day) })) : [item])
        .filter(item => Number.isFinite(item.date.getTime()))
        .sort((a, b) => a.date.getTime() - b.date.getTime());
}

// Find the first item outside a sorted prefix. A calendar day includes
// midnight, while a booking at the current instant has already started.
function boundary<T>(items: T[], before: (item: T) => boolean) {
    let start = 0;
    let end = items.length;
    while (start < end) {
        const middle = Math.floor((start + end) / 2);
        if (before(items[middle])) start = middle + 1;
        else end = middle;
    }
    return start;
}

function firstAt(items: Activity[], instant: number) {
    return boundary(items, item => item.date.getTime() < instant);
}

function midnight(day: Date, offset = 0) {
    return new Date(day.getFullYear(), day.getMonth(), day.getDate() + offset).getTime();
}

// Both ends are local school days, including the last Sunday on the grid.
// The agenda and sample class both keep the activities in date order.
export function activitiesOn(items: Activity[], first: Date, last = first) {
    return items.slice(firstAt(items, midnight(first)), firstAt(items, midnight(last, 1)));
}

// The register starts today, followed by earlier work in reverse order.
// Only copy the requested page, even when years of earlier work match.
export function registerWindow(items: Activity[], day: Date, limit: number) {
    const split = firstAt(items, midnight(day));
    const rows = items.slice(split, split + limit);
    for (let index = split - 1; index >= 0 && rows.length < limit; index--) rows.push(items[index]);
    return rows;
}

export function homeHighlights(items: Activity[], now: number) {
    const afterTomorrow = midnight(new Date(now), 2);
    const invitations: Activity[] = [];
    const exams: Activity[] = [];
    const overdue: Activity[] = [];
    let lateCount = 0;
    let inviteCount = 0;
    for (const item of items) {
        if (item.completed) continue;
        const time = item.date.getTime();
        if (item.openSeat && time > now) {
            inviteCount++;
            if (invitations.length < 3) invitations.push(item);
        } else if (item.kind === "exam" && !item.openSeat && time >= afterTomorrow && exams.length < 3) {
            exams.push(item);
        } else if (item.kind === "homework" && time < now) {
            lateCount++;
            overdue.unshift(item);
            if (overdue.length > 3) overdue.pop();
        }
    }
    return { invitations, inviteCount, exams, overdue, lateCount };
}

export function periodsOn(day: string, week: WeekSchedule[], subjects: Pick<SubjectData, "_id" | "name">[]) {
    const date = onDay(new Date(2000, 0, 1, 12), day);
    if (!date) return [];
    const periods = week.find(item => item.day === date.getDay())?.hours ?? [];
    const names = new Map(subjects.map(item => [item._id, item.name]));
    return periods.map(period => ({
        start: period.startTime.slice(0, 5), end: period.endTime.slice(0, 5),
        names: period.subjects.map(item => names.get(refId(item))).filter(Boolean) as string[],
    })).sort((a, b) => a.start.localeCompare(b.start));
}

export const periods = ["all", "today", "week", "date"] as const;
export type TimeFilter = typeof periods[number];
export type ActivityFilter = {
    query: string;
    subjectid: string;
    period: TimeFilter;
    day: string;
};

export function normalizeText(value: string) {
    return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

export function filterActivities(items: Activity[], filter: ActivityFilter, now: Date) {
    const start = dayKey(now);
    const last = new Date(now.getTime());
    last.setDate(last.getDate() + 6);
    const end = dayKey(last);
    const terms = normalizeText(filter.query).split(/\s+/).filter(Boolean);
    if (!filter.subjectid && filter.period === "all" && !terms.length) return items;
    return items.filter(item => {
        if (filter.subjectid && item.subjectid !== filter.subjectid) return false;
        if (filter.period === "all" && !terms.length) return true;
        const day = dayKey(item.date);
        if (filter.period === "today" && day !== start) return false;
        if (filter.period === "week" && (day < start || day > end)) return false;
        if (filter.period === "date" && day !== filter.day) return false;
        if (!terms.length) return true;
        const text = normalizeText([item.title, item.description, item.subject, day, timeKey(item.date)].join(" "));
        return terms.every(term => text.includes(term));
    });
}
