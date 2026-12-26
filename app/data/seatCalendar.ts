// SPDX-License-Identifier: AGPL-3.0-only
import { dayKey } from "@/utils/schoolDates";
import { remainingSeats, Slot } from "./examSeats";

type Status = "mine" | "open" | "full";
type Day = { key: string; date: Date; slots: Slot[]; status: Status };

// Build the calendar from real instants. Near midnight the UTC date on
// the record can be different from the day shown on the student's phone.
export function bookingDays(dates: Slot[], now: number, self?: string) {
    const groups = new Map<string, Day>();
    const ordered = [...dates].sort((a, b) => Date.parse(a.day) - Date.parse(b.day));
    for (const slot of ordered) {
        const date = new Date(slot.day);
        const mine = self !== undefined && slot.students.includes(self);
        if (!Number.isFinite(date.getTime()) || (self !== undefined && !mine && date.getTime() <= now)) continue;
        const key = dayKey(date);
        const group: Day = groups.get(key) || { key, date, slots: [], status: "full" };
        if (mine) group.status = "mine";
        else if (group.status !== "mine" && remainingSeats(slot) > 0) group.status = "open";
        group.slots.push(slot);
        groups.set(key, group);
    }
    const days = [...groups.values()];
    const next = days.find(day => day.slots.some(slot => Date.parse(slot.day) > now));
    const first = self === undefined ? next : days.find(day => day.status === "mine") || days.find(day => day.status === "open");
    return { days, first: first || next || days.at(-1) };
}

export type Seat = "free" | "taken" | "mine" | { member: string };

// Student presentation is anonymous even if an old server returns another
// member's ID. A single open card represents unlimited capacity.
export function seatCards(slot: Slot, self?: string): Seat[] {
    const occupied: Seat[] = slot.students.map(id => {
        if (typeof id !== "string") return "taken";
        if (self === undefined) return { member: id };
        return id === self ? "mine" : "taken";
    });
    const free = slot.availability === -1 ? 1 : Math.min(300, remainingSeats(slot));
    return occupied.concat(Array.from({ length: free }, () => "free" as const));
}
