// SPDX-License-Identifier: AGPL-3.0-only
import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import type { LocalMedia } from "@/data/chatMedia";
import type { PendingFile } from "@/data/submissionFiles";

// A picker URI can disappear overnight. Resolve the app's documents directory
// afresh after every launch and never take a disk path from the saved queue.
async function destination(key: string) {
    const name = await digestStringAsync(CryptoDigestAlgorithm.SHA256, key);
    return (index: number) => new File(Paths.document, "sm-outbox-" + name + "-" + index);
}

export async function saveFiles(key: string, files: LocalMedia[]) {
    const fileAt = await destination(key);
    for (const [index, item] of files.entries()) {
        const copy = fileAt(index);
        await new File(item.uri).copy(copy);
        if (!copy.exists || copy.size !== item.size) throw new Error("Incomplete attachment.");
    }
}

export async function loadFiles(key: string, files: PendingFile[]) {
    const fileAt = await destination(key);
    return files.map((item, index) => {
        const copy = fileAt(index);
        if (!copy.exists || copy.size !== item.size) throw new Error("Missing attachment.");
        return { ...item, uri: copy.uri };
    });
}

export async function removeFiles(key: string, count: number) {
    const fileAt = await destination(key);
    for (let index = 0; index < count; index++) {
        const copy = fileAt(index);
        if (copy.exists) copy.delete();
    }
}
