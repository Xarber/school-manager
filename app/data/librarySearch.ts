// SPDX-License-Identifier: AGPL-3.0-only
import type { Source } from "./search";

type Summary = {
    id: string;
    title: string;
    description?: string;
    subjectid?: string | null;
    addedAt?: string;
};
export type LibraryPage = { resources: Summary[]; nextCursor?: string };

export function validResourceId(value: unknown): value is string {
    return typeof value === "string" && /^[a-z0-9_-]{1,120}$/i.test(value);
}

// Older servers may return full resources. Keep only the fields used for
// matching and never copy download locations or link targets into Search.
export async function readLibrary(read: (cursor?: string) => Promise<LibraryPage>, signal: AbortSignal, id?: string) {
    const seen = new Set<string>();
    const items = new Map<string, Summary>();
    if (id !== undefined && !validResourceId(id)) return [];
    let cursor: string | undefined;
    do {
        if (signal.aborted) return [];
        const page = await read(cursor);
        if (signal.aborted) return [];
        if (!Array.isArray(page.resources)) throw new Error("Invalid resource page");
        for (const item of page.resources) {
            if (!validResourceId(item?.id) || (id && id !== item.id) || typeof item.title !== "string" || !item.title.trim()) continue;
            items.set(item.id, {
                id: item.id, title: item.title.trim().slice(0, 100),
                description: typeof item.description === "string" ? item.description.slice(0, 4000) : "",
                subjectid: validResourceId(item.subjectid) ? item.subjectid : undefined,
                addedAt: typeof item.addedAt === "string" && /^\d{4}-\d{2}-\d{2}/.test(item.addedAt)
                    ? item.addedAt.slice(0, 10) : undefined,
            });
            if (items.size > 5000) throw new Error("Resource limit exceeded");
        }
        if (id || !page.nextCursor) break;
        cursor = page.nextCursor;
        if (typeof cursor !== "string" || cursor.length > 4096 || seen.has(cursor) || seen.size >= 99) {
            throw new Error("Invalid resource cursor");
        }
        seen.add(cursor);
    } while (cursor);
    return [...items.values()];
}

// A live membership check supersedes the older cached list, even if a link
// has been deleted or the request is still in flight.
export function withLibrary(rows: Source[], group: Source, items: Summary[] = []) {
    const sameClass = (row: Source) => row.classid === group.classid;
    const subjects = new Map(rows.filter(row => row.kind === "subject" && sameClass(row)).map(row => [row.id, row.title]));
    const other = rows.filter(row => row.kind !== "resource" || !sameClass(row));
    const library = items.map(({ id, title, description, subjectid, addedAt }): Source => ({
        key: "resource-" + id, kind: "resource", id, title, notes: description || "",
        classid: group.classid, group: group.title, subjectid: subjectid || undefined,
        subject: subjectid ? subjects.get(subjectid) : undefined, date: addedAt,
    }));
    return other.concat(library);
}
