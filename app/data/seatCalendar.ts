// SPDX-License-Identifier: AGPL-3.0-only
import { dayKey } from "@/utils/schoolDates";
import { remainingSeats, Slot } from "./examSeats";

type Status = "mine" | "open" | "full";
type Day = { key: string; date: Date; slots: Slot[]; status: Status };

// Build the calendar from real instants. Near midnight the UTC date on
// the record can be different from the day shown on the student's phone.
export function bookingDays(dates: Slot[], now: number, self?: string) {
    const groups = new Map<string, Day>();
    // Parse once before sorting. An invalid date between two real periods
    // must not change their order or the first available day.
    const ordered = dates.map(slot => ({ slot, date: new Date(slot.day) }))
        .filter(row => Number.isFinite(row.date.getTime()))
        .sort((a, b) => a.date.getTime() - b.date.getTime());
    let next: Day | undefined;
    for (const { slot, date } of ordered) {
        const mine = self !== undefined && slot.students.includes(self);
        if (self !== undefined && !mine && date.getTime() <= now) continue;
        const key = dayKey(date);
        const group: Day = groups.get(key) || { key, date, slots: [], status: "full" };
        if (mine) group.status = "mine";
        else if (group.status !== "mine" && remainingSeats(slot) > 0) group.status = "open";
        group.slots.push(slot);
        groups.set(key, group);
        if (!next && date.getTime() > now) next = group;
    }
    const days = [...groups.values()];
    const first = self === undefined ? next : days.find(day => day.status === "mine") || days.find(day => day.status === "open");
    return { days, first: first || next || days.at(-1) };
}

export type Seat = "free" | "taken" | "mine" | { member: string };

// Student presentation is anonymous even if an old server returns another
// member's ID. A single open card represents unlimited capacity.
export function seatCount(slot: Slot) {
    const free = slot.availability === -1 ? 1 : Math.min(300, remainingSeats(slot));
    return slot.students.length + free;
}

export function seatCards(slot: Slot, self?: string, limit = Infinity): Seat[] {
    const length = Math.min(limit, seatCount(slot));
    return Array.from({ length }, (_, index): Seat => {
        if (index >= slot.students.length) return "free";
        const id = slot.students[index];
        if (typeof id !== "string") return "taken";
        if (self === undefined) return { member: id };
        return id === self ? "mine" : "taken";
    });
}
