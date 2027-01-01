// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from "@react-native-async-storage/async-storage";
import { loadFiles, removeFiles, saveFiles } from "@/utils/pendingMedia";
import type { LocalMedia } from "./chatMedia";

export type PendingFile = Pick<LocalMedia, "name" | "size" | "mimetype" | "alt">;
type Slot = { id: string; count: number };
const maxFiles = 8;
const maxBytes = 25 * 1024 * 1024;

export function validIdentity(id: string) {
    return typeof id === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
}

export function validFiles(files?: PendingFile[]): files is PendingFile[] {
    return Array.isArray(files) && files.length > 0 && files.length <= maxFiles &&
        files.every(item => item && Number.isSafeInteger(item.size) && item.size > 0 &&
            typeof item.name === "string" && item.name.length <= 120 && /^[^./\\][^/\\]*\.[a-z0-9]+$/i.test(item.name) &&
            !/[\p{Cc}\p{Cf}\uFFFD<>:"|?*]/u.test(item.name) &&
            typeof item.mimetype === "string" && /^[a-z0-9.+/-]{0,160}$/i.test(item.mimetype) &&
            (item.alt === undefined || (typeof item.alt === "string" && item.alt.length <= 400))) &&
        files.reduce((total, item) => total + item.size, 0) <= maxBytes;
}

// Only descriptions go in the JSON queue. Don't persist object URLs,
// provider paths or a base64 copy of a potentially large recording.
export function describeFiles(files: PendingFile[]) {
    return files.map(({ name, size, mimetype, alt }) => ({ name, size, mimetype, alt }));
}

async function journal(owner: string): Promise<Slot[]> {
    const raw = await AsyncStorage.getItem(owner + ":files");
    const slots = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(slots) || !slots.every(slot => slot && validIdentity(slot.id) &&
        Number.isSafeInteger(slot.count) && slot.count > 0 && slot.count <= maxFiles)) {
        throw new Error("Cannot read pending attachments.");
    }
    return slots;
}

// The queue lock protects this journal too. Register the copy first, then
// commit the queue entry only after the last file has been safely stored.
export async function stageFiles(owner: string, id: string, files: LocalMedia[]) {
    const slots = await journal(owner);
    if (slots.some(slot => slot.id === id)) throw new Error("Attachment is already pending.");
    await AsyncStorage.setItem(owner + ":files", JSON.stringify([...slots, { id, count: files.length }]));
    await saveFiles(owner + ":" + id, files);
}

export function readFiles(owner: string, id: string, files: PendingFile[]) {
    if (!owner || !validIdentity(id) || !validFiles(files)) throw new Error("Invalid attachments.");
    return loadFiles(owner + ":" + id, describeFiles(files));
}

// Reconcile after cancellation, acknowledgment or an interrupted write.
// A failed cleanup stays in the journal for the next sync by this owner.
export async function reclaimFiles(owner: string, pending: { id: string }[]) {
    const slots = await journal(owner);
    const keep = new Set(pending.map(item => item.id));
    const remaining = [];
    for (const slot of slots) {
        if (keep.has(slot.id)) remaining.push(slot);
        else await removeFiles(owner + ":" + slot.id, slot.count);
    }
    if (remaining.length === slots.length) return;
    if (remaining.length) await AsyncStorage.setItem(owner + ":files", JSON.stringify(remaining));
    else await AsyncStorage.removeItem(owner + ":files");
}
