// SPDX-License-Identifier: AGPL-3.0-only
import type { ChatMessage } from "./chat";

export const postLimit = 4000;

export type FeedFilter = "all" | "notices" | "events";

// Keep publication order in All posts. Only the calendar is sorted by the
// date of the event, using the same local day boundary as School events.
export function schoolTimeline(posts: ChatMessage[], filter: FeedFilter, today: number) {
    const filters: FeedFilter[] = ["all"];
    if (posts.some(item => item.announcement && !item.removed)) filters.push("notices");
    if (posts.some(item => item.event && !item.removed)) filters.push("events");
    const selected = filters.includes(filter) ? filter : "all";
    let shown = posts;
    let pastStart = -1;
    if (selected === "notices") {
        shown = posts.filter(item => item.announcement && !item.removed);
    } else if (selected === "events") {
        type Row = { date: number; item: ChatMessage };
        const upcoming: Row[] = [];
        const past: Row[] = [];
        for (const item of posts) {
            if (!item.event || item.removed) continue;
            const date = Date.parse(item.event.date);
            (date < today ? past : upcoming).push({ date, item });
        }
        upcoming.sort((a, b) => a.date - b.date);
        past.sort((a, b) => b.date - a.date);
        if (past.length) pastStart = upcoming.length;
        shown = [...upcoming, ...past].map(row => row.item);
    }
    return { selected, filters, shown, pastStart };
}

// A reply is an ordinary school post addressed to a username. Keep the
// mention visible and editable, and never trim an existing draft to fit.
export function addressedDraft(draft: string, username: string) {
    const handle = username.replace(/^@/, "").trim();
    if (!handle || /\s/u.test(handle)) return;
    const prefix = "@" + handle;
    if (draft.startsWith(prefix + " ") || draft === prefix) return draft;
    const next = prefix + " " + draft;
    if (next.length <= postLimit) return next;
}

// Avoid a long post taking over the entire feed, including posts made
// mostly of line breaks. Copy and expansion always use the full text.
export function postExcerpt(text: string) {
    const lines = text.split("\n", 7);
    const characters = Array.from(lines.slice(0, 6).join("\n"));
    if (characters.length <= 420 && lines.length <= 6) return text;
    return characters.slice(0, 420).join("").trimEnd() + "…";
}

export function postTime(createdAt: number, now: number, locale: string, justNow: string) {
    const date = new Date(createdAt);
    const minutes = Math.floor((now - createdAt) / 60_000);
    if (minutes === 0) return justNow;
    if (minutes > 0 && minutes < 60) return minutes + "m";
    if (minutes >= 60 && minutes < 1440) return Math.floor(minutes / 60) + "h";
    return date.toLocaleDateString(locale, {
        day: "numeric", month: "short",
        ...(date.getFullYear() !== new Date(now).getFullYear() && { year: "numeric" }),
    });
}
