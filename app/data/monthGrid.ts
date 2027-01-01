// SPDX-License-Identifier: AGPL-3.0-only
import { activitiesOn, type Activity } from "@/data/agenda";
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
export type CalendarDay = {
    key: string;
    date: Date;
    label: string;
    dots: { key: string; color: string }[];
};

const colors = {
    light: { exam: "#b22939", homework: "#145aa4", lesson: "#167556", personal: "#6d43b0" },
    dark: { exam: "#ff939f", homework: "#9cc9ff", lesson: "#8ce0b8", personal: "#d8baff" },
};

// Build labels only for the visible weeks. Selecting another day in the
// same month doesn't change the dots or require formatting the dates again.
export function calendarDays(month: Date, { items = [], markers = [] }: Pick<MonthProps, "items" | "markers">,
    appearance: keyof typeof colors, label: (date: Date, kinds: Category[]) => string): CalendarDay[][] {
    const weeks = calendarWeeks(month);
    const visible = activitiesOn(items, weeks[0][0], weeks[weeks.length - 1][6]);
    const categories = new Map<string, Set<Category>>();
    const bookings = new Map(markers.map(marker => [marker.key, marker]));

    // Announce each category once, without private assignment titles.
    for (const item of visible) {
        const key = dayKey(item.date);
        const kinds = categories.get(key) ?? new Set<Category>();
        kinds.add(item.personal || item.kind === "goal" || item.kind === "session" ? "personal" : item.kind);
        categories.set(key, kinds);
    }
    return weeks.map(week => week.map(date => {
        const key = dayKey(date);
        const booking = bookings.get(key);
        if (booking) return {
            date, key, label: label(date, []) + ", " + booking.label,
            dots: [{ key, color: booking.color }],
        };
        const kinds = Array.from(categories.get(key) ?? []);
        return {
            date, key, label: label(date, kinds),
            dots: kinds.map(kind => ({ key: kind, color: colors[appearance][kind] })),
        };
    }));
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
