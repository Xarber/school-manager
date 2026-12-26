// SPDX-License-Identifier: AGPL-3.0-only
import type { Activity } from "@/data/agenda";
import { addDays, dayKey } from "@/utils/schoolDates";

export type MonthProps = {
    day: Date;
    items?: Activity[];
    markers?: { key: string; label: string; color: string }[];
    select: (date: Date) => void;
    calendarId?: number;
    changeMonth?: (month: string) => void;
};

type Category = "homework" | "exam" | "lesson" | "personal";
type Dot = { key: string; color: string; selectedDotColor: string };
type Mark = { dots?: Dot[]; selected?: boolean; selectedColor?: string; accessibilityLabel?: string };

export function monthMarks({ day, items = [], markers = [] }: Pick<MonthProps, "day" | "items" | "markers">,
    theme: { type: "light" | "dark"; primary: string }, label: (date: Date, kinds: Category[]) => string) {
    const marked: Record<string, Mark> = {};
    const colors = theme.type === "light"
        ? { exam: "#b22939", homework: "#145aa4", lesson: "#167556", personal: "#6d43b0" }
        : { exam: "#ff939f", homework: "#9cc9ff", lesson: "#8ce0b8", personal: "#d8baff" };
    const dates = new Map<string, { date: Date; kinds: Set<Category> }>();

    // Group repeated work without reading out assignment names on a shared screen.
    for (const item of items) {
        const key = dayKey(item.date);
        const entry = dates.get(key) || { date: item.date, kinds: new Set<Category>() };
        entry.kinds.add(item.personal || item.kind === "goal" || item.kind === "session" ? "personal" : item.kind);
        dates.set(key, entry);
    }
    for (const [key, { date, kinds }] of dates) {
        marked[key] = {
            dots: [...kinds].map(kind => ({ key: kind, color: colors[kind], selectedDotColor: "#fff" })),
            accessibilityLabel: label(date, [...kinds]),
        };
    }
    for (const { key, label, color } of markers) {
        marked[key] = { dots: [{ key, color, selectedDotColor: "#fff" }], accessibilityLabel: label };
    }
    const selected = dayKey(day);
    marked[selected] = { ...marked[selected], selected: true, selectedColor: theme.primary };
    return marked;
}

const mondayIndex = (day: Date) => (day.getDay() + 6) % 7;

// Use local noon and calendar days. Adding 24 hours can skip or repeat a
// date when the school's time zone switches to or from summer time.
export function calendarWeeks(day: Date) {
    const first = new Date(day.getFullYear(), day.getMonth(), 1, 12);
    const weeks: Date[][] = [];
    let monday = addDays(first, -mondayIndex(first));
    do {
        weeks.push(Array.from({ length: 7 }, (_, index) => addDays(monday, index)));
        monday = addDays(monday, 7);
    } while (monday.getMonth() === day.getMonth());
    return weeks;
}

export function shiftMonth(day: Date, by: number) {
    const last = new Date(day.getFullYear(), day.getMonth() + by + 1, 0, 12);
    last.setDate(Math.min(day.getDate(), last.getDate()));
    return last;
}

export function calendarMove(day: Date, key: string, shift: boolean) {
    switch (key) {
        case "ArrowLeft": return addDays(day, -1);
        case "ArrowRight": return addDays(day, 1);
        case "ArrowUp": return addDays(day, -7);
        case "ArrowDown": return addDays(day, 7);
        case "Home": return addDays(day, -mondayIndex(day));
        case "End": return addDays(day, 6 - mondayIndex(day));
        case "PageUp": return shiftMonth(day, shift ? -12 : -1);
        case "PageDown": return shiftMonth(day, shift ? 12 : 1);
    }
}
