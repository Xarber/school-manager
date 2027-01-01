// SPDX-License-Identifier: AGPL-3.0-only
import type { LocalMedia } from "./chatMedia";
import type { PendingFile } from "./submissionFiles";

export const resourceFile = "/api/resources/file";
export const resourceLink = "/api/resources/link";
export const materialLink = "/api/classes/materials";
export const editMaterial = materialLink + "/update";
export const libraryPaths = new Set([resourceFile, resourceLink, materialLink, editMaterial]);

export function linkAddress(input: string) {
    try {
        const url = new URL(input.trim());
        if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
        return url;
    } catch {
        return null;
    }
}

export function acceptsResource(path: string, fields: Record<string, unknown>, attachments?: PendingFile[]) {
    const { schoolId, classid, title, description, category, url } = fields;
    const school = typeof schoolId === "string" && !!schoolId && classid === undefined;
    const group = typeof classid === "string" && !!classid && schoolId === undefined;
    if (school === group || typeof title !== "string" || !title.trim() || title.length > 100 ||
        typeof description !== "string" || description.length > 4000 ||
        (category !== "document" && category !== "form")) return false;

    const allowed = ["classid", "schoolId", "title", "description", "category"];
    if (path === resourceFile) return attachments?.length === 1 && /\.(pdf|png|jpe?g)$/i.test(attachments[0].name) &&
        Object.keys(fields).every(key => allowed.includes(key));
    if (attachments || typeof url !== "string" || !linkAddress(url) || url.length > 2048) return false;
    allowed.push("url");
    if (path === resourceLink) return Object.keys(fields).every(key => allowed.includes(key));
    if (!group || fields.type !== "link" || (fields.subjectid !== undefined && typeof fields.subjectid !== "string")) return false;
    allowed.push("type", "subjectid");
    if (path === editMaterial) {
        if (typeof fields.materialid !== "string" || !fields.materialid ||
            !Number.isSafeInteger(fields._revision) || Number(fields._revision) <= 0) return false;
        allowed.push("materialid", "_revision");
    }
    return (path === materialLink || path === editMaterial) && Object.keys(fields).every(key => allowed.includes(key));
}

export function documentBody(fields: Record<string, unknown>, id: string, item: Omit<LocalMedia, "dispose">) {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) {
        if (typeof value === "string") body.append(key, value);
    }
    body.append("_mutation", id);
    if (item.file) body.append("file", item.file, item.name);
    else body.append("file", { uri: item.uri, name: item.name, type: item.mimetype } as unknown as Blob);
    return body;
}
