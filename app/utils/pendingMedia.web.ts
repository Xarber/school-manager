// SPDX-License-Identifier: AGPL-3.0-only
import type { LocalMedia } from "@/data/chatMedia";
import type { PendingFile } from "@/data/submissionFiles";

// Keep an entire album in one transaction. A successful put request alone
// doesn't mean the browser has committed it, especially near the quota.
function album<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
    return new Promise<T>((resolve, reject) => {
        const open = indexedDB.open("schoolmanager.outbox", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("attachments");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
            const db = open.result;
            try {
                const transaction = db.transaction("attachments", mode);
                transaction.onabort = () => reject(transaction.error);
                const request = action(transaction.objectStore("attachments"));
                transaction.oncomplete = () => resolve(request.result);
            } catch (error) {
                reject(error);
            } finally {
                db.close();
            }
        };
    });
}

export async function saveFiles(key: string, files: LocalMedia[]) {
    const copies: Blob[] = [];
    for (const { file, size } of files) {
        if (!file || file.size !== size) throw new Error("Missing attachment.");
        // Snapshot the contents. A File can point to an editable document
        // outside the browser and the original object URL is temporary.
        copies.push(new Blob([await file.arrayBuffer()], { type: file.type }));
    }
    await album("readwrite", store => store.add(copies, key));
}

export async function loadFiles(key: string, files: PendingFile[]) {
    const copies: unknown = await album("readonly", store => store.get(key));
    if (!Array.isArray(copies) || copies.length !== files.length) throw new Error("Incomplete album.");
    return files.map((item, index) => {
        const file = copies[index];
        if (!(file instanceof Blob) || file.size !== item.size) throw new Error("Missing attachment.");
        return { ...item, uri: "", file };
    });
}

export async function removeFiles(key: string, _count: number) {
    await album("readwrite", store => store.delete(key));
}
