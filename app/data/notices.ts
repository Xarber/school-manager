import type { ComunicationData, ComunicationResponse } from "./datamanager";
import { schoolDate } from "@/utils/schoolDates";

export function noticeDate(post: ComunicationData) {
    // Older notices can have a local wall time or just a creation timestamp.
    const date = post.date ? schoolDate(post.date + "T" + (post.time || "00:00")) : new Date(post.addedAt);
    return Number.isFinite(date.getTime()) ? date : null;
}

export function searchNotices(posts: ComunicationData[], query: string) {
    const term = query.trim().toLocaleLowerCase();
    return posts.filter(post => !term || [post.title, post.content].some(text =>
        text?.toLocaleLowerCase().includes(term)))
        .sort((a, b) => (noticeDate(b)?.getTime() ?? -Infinity) - (noticeDate(a)?.getTime() ?? -Infinity));
}

export function repliesFor(post: ComunicationData, self: string, teacher: boolean) {
    return (post.responses ?? []).filter((row): row is ComunicationResponse => {
        if (!row || typeof row === "string") return false;
        const id = typeof row.user === "string" ? row.user : row.user?._id;
        return teacher || (!!self && self === id);
    });
}
