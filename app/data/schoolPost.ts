// SPDX-License-Identifier: AGPL-3.0-only
export const postLimit = 4000;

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
