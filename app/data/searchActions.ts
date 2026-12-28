// SPDX-License-Identifier: AGPL-3.0-only
import { normalizeText } from "./agenda";
import type { SubjectData, WeekSchedule } from "./datamanager";
import { timetableSlots } from "./examSlots";
import { addDays, atTime, onDay } from "@/utils/schoolDates";

// Only user-entered queries reach this parser. The model, indexed text
// and imported documents cannot issue commands or supply destinations.
const screens = {
    calendar: ["calendar", "calendario"],
    timetable: ["schedule", "timetable", "school timetable", "orario", "orario scolastico"],
    homework: ["homework", "assignments", "compiti"],
    lessons: ["lessons", "exams", "lezioni", "verifiche"],
    bookings: ["scheduled exams", "oral exams", "interrogazioni programmate", "prenotazioni"],
    grades: ["grades", "marks", "voti"],
    notices: ["notices", "announcements", "comunicazioni"],
    chat: ["chat", "messages", "messaggi", "conversazioni"],
    schools: ["school", "schools", "scuola", "scuole"],
    planner: ["planner", "my planner", "diario", "agenda"],
    appearance: ["appearance", "themes", "theme", "aspetto", "tema", "temi"],
    settings: ["settings", "impostazioni"],
    subjects: ["subjects", "materie"],
    profile: ["profile", "account", "profilo"],
    study: ["study", "study tools", "studio"],
};

export type Screen = keyof typeof screens;
export type TaskKind = "homework" | "exam" | "lesson" | "session" | "goal";
export type TaskDraft = {
    kind: TaskKind;
    title: string;
    description: string;
    subjectid: string;
    when?: Date;
    dayOnly?: boolean;
};

type Intent = { screen: Screen } | { task: TaskDraft } | { invalidDate: true };
type Subject = Pick<SubjectData, "_id" | "name">;

const create = /^(?:(?:please|puoi|per favore|can you)\s+)?(?:add|new|create|plan|schedule|set|aggiungi|aggiungere|inserisci|crea|pianifica|programma|nuov[oa])\s+(?:(?:this|the|my|a|an|quest[oaie]|un|una|il|la|i|lo|le)\s+|un['’])?(homework|assignment|compit[io]|exam|test|verifica|interrogazione|lesson|lezione|study session|sessione di studio|goal|obiettivo)(?=$|\s|:|-)/iu;
const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const giorni = ["domenica", "lunedi", "martedi", "mercoledi", "giovedi", "venerdi", "sabato"];
const dateToken = /(?:^|\s)(?:(?:for|by|on|due|per|entro|il|di)\s+)?(today|tomorrow|oggi|domani|monday|tuesday|wednesday|thursday|friday|saturday|sunday|luned[ìi]|marted[ìi]|mercoled[ìi]|gioved[ìi]|venerd[ìi]|sabato|domenica|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})(?=\s|[,:.?]|$)/iu;
const timeToken = /(?:^|\s)(?:(?:at|alle|ore)\s+)?(\d{1,2}:\d{2})(?:\s*(am|pm))?(?=\s|[,:.?]|$)/iu;

function kindOf(noun: string): TaskKind {
    if (/^(lesson|lezione)$/i.test(noun)) return "lesson";
    if (/^(exam|test|verifica|interrogazione)$/i.test(noun)) return "exam";
    if (/^(goal|obiettivo)$/i.test(noun)) return "goal";
    if (/^(study session|sessione di studio)$/i.test(noun)) return "session";
    return "homework";
}

function parseDay(input: string, now: Date) {
    const value = normalizeText(input);
    if (value === "today" || value === "oggi") return now;
    if (value === "tomorrow" || value === "domani") return addDays(now, 1);
    const weekday = Math.max(weekdays.indexOf(value), giorni.indexOf(value));
    if (weekday >= 0) return addDays(now, (7 + weekday - now.getDay()) % 7 || 7);
    if (value.includes("/")) {
        const [day, month, year] = value.split("/");
        return onDay(now, [year, month.padStart(2, "0"), day.padStart(2, "0")].join("-"));
    }
    return onDay(now, value);
}

function parseTime(input: string, suffix?: string) {
    const [hour, minute] = input.split(":").map(Number);
    if (minute > 59 || (suffix ? hour < 1 || hour > 12 : hour > 23)) return null;
    const value = suffix ? (hour % 12) + (suffix.toLowerCase() === "pm" ? 12 : 0) : hour;
    return String(value).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

function subjectIn(text: string, subjects: Subject[]) {
    const matches = [];
    for (const subject of subjects) {
        const name = subject.name.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (!name) continue;
        const match = new RegExp("(?:^|\\s)(?:(?:for|in|di|per)\\s+)?" + name + "(?=[:,-]|$)", "iu").exec(text);
        if (match) matches.push({ subject, match });
    }
    // Never guess between two classes with the same subject name.
    return matches.length === 1 ? matches[0] : undefined;
}

export function searchAction(query: string, subjects: Subject[], now: Date): Intent | null {
    const input = query.trim().replace(/\s+/g, " ");
    if (!input || input.length > 120) return null;
    const command = create.exec(input);
    if (!command) {
        const name = normalizeText(input).replace(/^(open|show|view|go to|apri|mostra|vedi|vai a)\s+/, "")
            .replace(/^(?:(?:the|il|la|le|lo|i)\s+|l['’])/, "");
        const screen = (Object.keys(screens) as Screen[]).find(key => screens[key].includes(name));
        return screen ? { screen } : null;
    }

    let text = input.slice(command[0].length).trim();
    // A colon separates scheduling words from the title. Keep a clock
    // such as 13:15 intact, and never interpret words inside the title.
    const divider = /:(?!\d{2}(?:\s*(?:am|pm))?(?:$|[\s,:.?]))/i.exec(text);
    const heading = divider ? text.slice(divider.index + 1).trim() : "";
    if (divider) text = text.slice(0, divider.index).trim();
    const day = dateToken.exec(text);
    const time = timeToken.exec(text);
    const noon = new Date(now.getTime());
    noon.setHours(12, 0, 0, 0);
    const date = day ? parseDay(day[1], noon) : now;
    if (!date) return { invalidDate: true };
    let when: Date | undefined;
    if (day || time) {
        const clock = time ? parseTime(time[1], time[2]) : "09:00";
        const value = clock && atTime(date, clock);
        if (!value) return { invalidDate: true };
        when = !day && value <= now ? addDays(value, 1) : value;
    }
    if (day) text = text.replace(day[0], "");
    if (time) text = text.replace(time[0], "");
    text = text.trim().replace(/\s+:/g, ":");
    const match = subjectIn(text, subjects);
    if (match) text = text.replace(match.match[0], "");
    const rest = text.replace(/^[\s:,-]+|[\s:,-]+$/g, "").trim();
    const title = [rest, heading].filter(Boolean).join(": ");
    return { task: {
        kind: kindOf(command[1]), subjectid: match?.subject._id || (subjects.length === 1 ? subjects[0]._id : ""),
        title, description: "", when, dayOnly: !!day && !time,
    } };
}

// Resolve the timetable only at review time, once the subject is known.
// Keep a named day even when there are no remaining lessons on that day.
export function draftDate(task: TaskDraft, week: WeekSchedule[], now: Date) {
    if (task.when && !task.dayOnly) return task.when;
    if (task.subjectid && (task.kind === "homework" || task.kind === "exam" || task.kind === "lesson")) {
        const [next] = timetableSlots(week, task.subjectid, task.when || now, task.when || addDays(now, 27), [], now.getTime());
        if (next) return new Date(next);
    }
    if (task.when) return task.when;
    const next = new Date(now.getTime());
    next.setMinutes(0, 0, 0);
    next.setHours(next.getHours() + 1);
    return next;
}

export type Destination = "class" | "personal";

export function destinations(kind: TaskKind, teacher: boolean, local: boolean): Destination[] {
    if (kind === "session" || kind === "goal") return ["personal"];
    if (local) return ["class"];
    if (kind === "lesson") return teacher ? ["class"] : [];
    return teacher ? ["personal", "class"] : ["personal"];
}

export function assignmentText(task: Pick<TaskDraft, "title" | "description">) {
    // Teacher headings allow 50 characters. Retain the full original
    // above the notes, leaving enough room for a closing surrogate pair.
    const { title, description } = task;
    if (title.length <= 50) return { title, description };
    return {
        title: title.slice(0, 49).replace(/[\uD800-\uDBFF]$/, "").trimEnd() + "…",
        description: [title, description].filter(Boolean).join("\n\n"),
    };
}
