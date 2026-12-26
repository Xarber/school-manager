// SPDX-License-Identifier: AGPL-3.0-only
import { remainingSeats, Schedule, Slot } from "./examSeats";

export type Review = "fill" | "swap" | "reschedule" | "clear";
export type Proposal = Schedule & { review: Review };

export function upcoming(schedule: Schedule, now: number) {
    return schedule.dates.filter(slot => Date.parse(slot.day) > now)
        .sort((a, b) => Date.parse(a.day) - Date.parse(b.day));
}

// Draw once, then keep the exact proposal on screen until the teacher
// accepts or dismisses it. A re-render must never shuffle assignments.
export function fillSeats(schedule: Schedule, active: string[], now: number, random = Math.random): Proposal | null {
    const held = new Set(schedule.dates.flatMap(slot => slot.students));
    const eligible = new Set(schedule.fillCandidates);
    const pool = [...new Set(active)].filter(id => eligible.has(id) && !held.has(id) && !schedule.exclude.includes(id));
    const changes = new Map<string, Slot>();
    for (const slot of upcoming(schedule, now)) {
        if (!pool.length) break;
        const places = Math.min(remainingSeats(slot), pool.length, 300 - slot.students.length);
        if (!places) continue;
        const students = [...slot.students];
        for (let index = 0; index < places; index++) {
            const take = Math.floor(random() * pool.length);
            students.push(pool.splice(take, 1)[0]);
        }
        changes.set(slot.day, { ...slot, students });
    }
    if (!changes.size) return null;
    return { ...schedule, review: "fill", dates: schedule.dates.map(slot => changes.get(slot.day) ?? slot) };
}

export function swapSeats(schedule: Schedule, first: string, second: string, now: number): Proposal | null {
    const future = upcoming(schedule, now);
    const from = future.find(slot => slot.students.includes(first));
    const to = future.find(slot => slot.students.includes(second));
    if (!from || !to || from === to || schedule.exclude.includes(first) || schedule.exclude.includes(second)) return null;
    // Replace both positions in place, even when both times are full.
    const dates = schedule.dates.map(slot => slot !== from && slot !== to ? slot : {
        ...slot, students: slot.students.map(id => id === first ? second : id === second ? first : id),
    });
    return { ...schedule, review: "swap", dates };
}

export function clearSeats(schedule: Schedule, selection: string, now: number): Proposal | null {
    const chosen = upcoming(schedule, now).filter(slot =>
        slot.students.length && (selection === "all" || selection === slot.day));
    if (!chosen.length) return null;
    const dates = schedule.dates.map(slot => chosen.includes(slot) ? { ...slot, students: [] } : slot);
    return { ...schedule, review: "clear", dates };
}

export function reschedule(schedule: Schedule, day: string, replacement: string, now: number): Proposal | null {
    const slot = upcoming(schedule, now).find(row => row.day === day);
    const time = Date.parse(replacement);
    if (!slot || !Number.isFinite(time) || time <= now || schedule.dates.some(row => Date.parse(row.day) === time)) return null;
    if (schedule.campaign && time <= Date.parse(schedule.campaign.opensAt)) return null;
    const dates = schedule.dates.map(row => row === slot ? { ...slot, day: new Date(time).toISOString() } : row);
    return { ...schedule, review: "reschedule", dates: dates.sort((a, b) => Date.parse(a.day) - Date.parse(b.day)) };
}

export function newAssignments(schedule: Schedule, proposal: Proposal) {
    const changes = [];
    for (const slot of proposal.dates) {
        const original = schedule.dates.find(entry => entry.day === slot.day);
        const students = slot.students.filter((id): id is string =>
            typeof id === "string" && !original?.students.includes(id));
        if (students.length) changes.push({ day: slot.day, students });
    }
    return changes;
}

// A report has no identifiers, priority flags, exceptions or teacher notes.
// Only names explicitly chosen for this copy are passed to this function.
export function bookingReport(title: string, schedule: Schedule, when: (day: string) => string,
    names?: Map<string, string>, former = "—") {
    const clean = (value: string) => value.replace(/[\r\n\t\u2028\u2029]+/g, " ").trim();
    const lines = [clean(title)];
    for (const slot of [...schedule.dates].sort((a, b) => Date.parse(a.day) - Date.parse(b.day))) {
        const count = slot.students.length + " / " + (slot.availability < 0 ? "∞" : slot.availability);
        lines.push("", when(slot.day) + " · " + count);
        if (names) {
            for (const id of slot.students) {
                lines.push("• " + clean(typeof id === "string" ? names.get(id) || former : former));
            }
        }
    }
    return lines.join("\n");
}
