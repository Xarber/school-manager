import type { Activity } from "./agenda";
import { refId } from "./agenda";
import type { SubjectData, WeekSchedule } from "./datamanager";
import { atTime, dayKey, timeKey } from "@/utils/schoolDates";

export type CalendarEntry = {
    key: string;
    title: string;
    start: Date;
    end: Date;
    suggested?: boolean;
};

export function dayEvents(day: Date, entries: Activity[], week: WeekSchedule[], subjects: SubjectData[]) {
    const names = new Map(subjects.map(subject => [subject._id, subject.name]));
    const hours = week.find(period => period.day === day.getDay())?.hours || [];
    const key = dayKey(day);
    const events: CalendarEntry[] = [];
    for (const activity of entries) {
        if (dayKey(activity.date) !== key || (activity.scheduled && !activity.booked && !activity.teachingTimes?.length)) continue;
        const start = activity.date;
        const period = (activity.kind === "lesson" || activity.kind === "exam")
            ? hours.find(hour => hour.startTime.slice(0, 5) === timeKey(start)
                && hour.subjects.some(subject => refId(subject) === activity.subjectid)) : undefined;
        const end = period && atTime(start, period.endTime.slice(0, 5));
        const minutes = activity.kind === "session" ? activity.personal?.minutes : undefined;
        const knownEnd = end && end > start ? end : null;
        events.push({
            key: activity.kind + "-" + activity.id + (activity.teachingTimes ? "-" + start.getTime() : ""),
            title: activity.title, start,
            end: knownEnd || new Date(start.getTime() + (minutes || 30) * 60_000),
            suggested: !knownEnd && !minutes,
        });
    }
    for (const hour of hours) {
        const start = atTime(day, hour.startTime.slice(0, 5));
        const end = atTime(day, hour.endTime.slice(0, 5));
        if (!start || !end || end <= start) continue;
        for (const id of new Set(hour.subjects.map(refId))) {
            const title = names.get(id);
            if (!title || entries.some(activity => activity.subjectid === id && activity.date.getTime() === start.getTime()
                && (activity.kind === "lesson" || activity.kind === "exam" && (!activity.scheduled || activity.booked || activity.teachingTimes?.length)))) continue;
            events.push({ key: key + "-" + timeKey(start) + "-" + id, title, start, end });
        }
    }
    return events.sort((a, b) => a.start.getTime() - b.start.getTime());
}

function escapeText(value: string) {
    return value.replace(/[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f]/g, " ")
        .replace(/([\\;,])/g, "\\$1").replace(/\r\n|\n|\r/g, "\\n");
}

function timestamp(date: Date) {
    return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

// RFC 5545 folds after 75 octets, including continuation whitespace.
// Iterate by code point so accented names and emoji stay intact.
function fold(line: string) {
    let length = 0;
    let output = "";
    for (const symbol of line) {
        const code = symbol.codePointAt(0)!;
        const bytes = code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
        if (length + bytes > 75) {
            output += "\r\n ";
            length = 1;
        }
        output += symbol;
        length += bytes;
    }
    return output;
}

export function calendarFile(item: CalendarEntry, uid: string, created = new Date()) {
    if (!/^[\da-f]{64}$/i.test(uid) || !(item.start < item.end)) throw new Error("Invalid event");
    return [
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//School Manager//Agenda//EN", "BEGIN:VEVENT",
        "UID:" + uid + "@schoolmanager", "DTSTAMP:" + timestamp(created),
        "DTSTART:" + timestamp(item.start), "DTEND:" + timestamp(item.end),
        "SUMMARY:" + escapeText(item.title), "CLASS:PRIVATE", "END:VEVENT", "END:VCALENDAR", "",
    ].map(fold).join("\r\n");
}
