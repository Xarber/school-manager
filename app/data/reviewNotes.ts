// SPDX-License-Identifier: AGPL-3.0-only
import { normalizeText } from "./agenda";
import type { Source } from "./search";
import { termsIn } from "./study";

export type ReviewNote = Pick<Source, "key" | "title" | "kind" | "date"> & {
    linked: boolean;
    passage: string;
};

const generic = new Set([
    "exam", "test", "quiz", "homework", "lesson", "chapter", "review", "written", "oral", "study",
    "verifica", "interrogazione", "compito", "compiti", "lezione", "capitolo", "ripasso", "orale", "scritto",
]);

function excerpt(text: string, matches: (text: string) => number) {
    if (text.length <= 640) return text;

    // Prefer a complete sentence with the topic in it. The passage remains
    // verbatim, so students can distinguish it from a generated explanation.
    const sentences = text.match(/[^.!?\n]+[.!?]*/g) ?? [];
    let best = text;
    let score = -1;
    for (const sentence of sentences) {
        const points = matches(sentence);
        if (points > score) {
            best = sentence.trim();
            score = points;
        }
    }
    return best.length <= 640 ? best : best.slice(0, 637).replace(/[\uD800-\uDBFF]$/, "") + "…";
}

export function reviewNotes(grade: Source, sources: Source[]): ReviewNote[] {
    if (grade.kind !== "grade" || !grade.classid || !grade.subjectid || grade.personal) return [];
    const ignore = new Set([...generic, ...termsIn(grade.subject ?? "")]);
    const topic = new Set(termsIn(grade.title).filter(term => !ignore.has(term)));
    const feedback = new Set(termsIn(grade.notes).filter(term => !ignore.has(term)));
    const matches = (text: string) => {
        let score = 0;
        for (const word of new Set(termsIn(text))) {
            if (topic.has(word)) score += 3;
            else if (feedback.has(word)) score++;
        }
        return score;
    };
    const title = normalizeText(grade.title);
    const candidates = [];
    for (const row of sources) {
        if (row.personal || row.classid !== grade.classid || row.subjectid !== grade.subjectid ||
            !["lesson", "exam", "homework"].includes(row.kind) || !row.notes.trim()) continue;
        const linked = grade.assessment === row.key;
        const exact = !!title && !generic.has(title) && normalizeText(row.title) === title;
        const score = matches(row.title) * 2 + matches(row.notes);
        if (!linked && !exact && score < 2) continue;
        candidates.push({ row, score, linked, exact });
    }
    candidates.sort((a, b) => Number(b.linked) - Number(a.linked) || Number(b.exact) - Number(a.exact) ||
        b.score - a.score || a.row.key.localeCompare(b.row.key));

    const seen = new Set([normalizeText(grade.notes)]);
    const notes: ReviewNote[] = [];
    for (const { row, linked } of candidates) {
        const passage = excerpt(row.notes.trim(), matches);
        const key = normalizeText(passage);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        notes.push({ key: row.key, title: row.title, kind: row.kind, date: row.date, linked, passage });
        if (notes.length === 3) break;
    }
    return notes;
}

// The editor owns any text typed after the first render. Never truncate it
// to make room for a suggestion or insert the same passage twice.
export function appendPassage(notes: string, note: ReviewNote) {
    if (notes.includes(note.passage)) return notes;
    const source = note.title + "\n" + note.passage;
    const next = notes.trim() ? notes + "\n\n" + source : source;
    return next.length <= 20_000 ? next : notes;
}
