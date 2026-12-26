import type { UserInfo } from "./datamanager";

export const attendanceOptions = ["present", "late", "absent", "excused"] as const;
export type Mark = typeof attendanceOptions[number];
export type Attendance = { date: string; status: Mark };
export type DayRegister = { date: string; marks: Record<string, Mark>; _revision: number };

export const gradeTypes = ["oral", "written", "other"] as const;
export type Result = {
    title: string;
    type: typeof gradeTypes[number];
    grade: number;
    maximum?: number;
    addedAt: string;
};

export type Grade = Result & {
    _id: string;
    _revision: number;
    subject: string;
    description: string;
    gradeTitle?: string;
    user: string;
    homework?: string;
    exam?: string;
};

export type Member = Pick<UserInfo, "_id" | "name" | "surname" | "username">;

// Older class records can include the complete user object. Keep only the
// display fields a class member is allowed to see, even for cached rosters.
export function rosterMembers(users: (Member | string)[]) {
    const people = new Map<string, Member>();
    for (const user of users) {
        if (!user || typeof user === "string" || !user._id || people.has(user._id)) continue;
        const { _id, name, surname, username } = user;
        people.set(_id, { _id, name: name || "", surname: surname || "", username: username || "" });
    }
    return [...people.values()];
}

export function memberLabel(member: Member) {
    return [member.name, member.surname, member.username && "@" + member.username].filter(Boolean).join(" ");
}

export function parseScore(value: string) {
    const input = value.trim().replace(",", ".");
    if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(input)) return null;
    const number = Number(input);
    return Number.isFinite(number) ? number : null;
}

// A mark is weighted equally after normalization. A legacy mark with no
// known scale can still be displayed but must not affect a projection.
export function gradeStats(results: Result[]) {
    const scores: number[] = [];
    for (const { grade, maximum } of results) {
        if (maximum && maximum > 0 && Number.isFinite(maximum) && Number.isFinite(grade)
            && grade >= 0 && grade <= maximum) scores.push(grade / maximum);
    }
    const total = scores.reduce((sum, score) => sum + score, 0);
    return { total, count: scores.length, average: scores.length ? total / scores.length : null };
}

export function gradeGoal(results: Result[], target: number, maximum: number, first?: number) {
    if (!Number.isFinite(maximum) || maximum <= 0 || !Number.isFinite(target) || target < 0 || target > maximum) return null;
    if (first !== undefined && (!Number.isFinite(first) || first < 0 || first > maximum)) return null;
    const { total, count } = gradeStats(results);
    const needed = (attempts: number) => target * (count + attempts) - total * maximum;
    // Round up to a hundredth so the displayed minimum actually reaches
    // the requested average. Avoid a spurious 0.01 on exact decimal ties.
    const minimum = (value: number) => {
        if (value > maximum + 1e-9) return null;
        return Math.max(0, Math.min(maximum, Math.ceil((value - 1e-9) * 100) / 100));
    };
    return {
        single: minimum(needed(1)),
        pair: minimum(needed(2) / 2),
        second: first === undefined ? undefined : minimum(needed(2) - first),
    };
}
