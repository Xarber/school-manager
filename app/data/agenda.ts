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
        const dates = schedule?.dates.slice().sort((a, b) => Date.parse(a.day) - Date.parse(b.day)) || [];
        const slot = dates.find(day => day.students.includes(source.member));
        const future = dates.filter(day => Date.parse(day.day) > now);
        const available = future.find(day => day.availability === -1 || day.students.length < day.availability);
        // Keep a reservation visible even after it started. Without one,
        // follow the remaining choices instead of an obsolete first date.
        const next = slot || (!source.teacher && available) || future[0] || dates.at(-1);
        items.push({
            id: lesson._id, title: lesson.title, description: lesson.description, kind: lesson.isExam ? "exam" : "lesson",
            date: next ? new Date(next.day) : schoolDate(lesson.date + "T" + lesson.time),
            subjectid: subject?._id ?? "", subject: subject?.name, completed: false,
            scheduled: lesson.scheduled, booked: !!slot,
            ...(schedule && !source.teacher && { openSeat: !!(!slot && available && schedule.allowed && !schedule.lock) }),
            ...(schedule && source.teacher && { teachingTimes: dates.map(entry => entry.day) }),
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
    return items.flatMap(item => item.teachingTimes?.length
        ? item.teachingTimes.map(day => ({ ...item, date: new Date(day) })) : [item])
        .sort((a, b) => a.date.getTime() - b.date.getTime());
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
    return items.filter(item => {
        if (filter.subjectid && item.subjectid !== filter.subjectid) return false;
        const day = dayKey(item.date);
        if (filter.period === "today" && day !== start) return false;
        if (filter.period === "week" && (day < start || day > end)) return false;
        if (filter.period === "date" && day !== filter.day) return false;
        if (!terms.length) return true;
        const text = normalizeText([item.title, item.description, item.subject, day, timeKey(item.date)].join(" "));
        return terms.every(term => text.includes(term));
    });
}
