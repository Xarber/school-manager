// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from "@react-native-async-storage/async-storage";
import { enteredKey, introductionKey, type Visit } from "./firstVisit";
import { acknowledgmentKey } from "./releaseHistory";

type Step = "opened" | "finished";
type Receipt = { opened: boolean; release?: string };

// Chrome may batch localStorage writes beyond a force-stop. Keep a second
// receipt for these two irreversible steps only, with no account or school
// data. Separate keys stop a slow tab from undoing a completed introduction.
function receipt(step?: Step, release = ""): Promise<Receipt | null> {
    return new Promise(resolve => {
        let closed = false;
        const finish = (result: Receipt | null = null) => {
            closed = true;
            clearTimeout(timeout);
            resolve(result);
        };
        // A blocked or broken browser database must not trap a new user.
        const timeout = setTimeout(finish, 1500);
        try {
            if (typeof indexedDB === "undefined") return finish();
            const request = indexedDB.open("schoolmanager.visit", 1);
            request.onblocked = request.onerror = () => finish();
            request.onupgradeneeded = () => request.result.createObjectStore("steps");
            request.onsuccess = () => {
                const db = request.result;
                try {
                    if (closed) return;
                    const transaction = step ? db.transaction("steps", "readwrite", { durability: "strict" })
                        : db.transaction("steps");
                    const store = transaction.objectStore("steps");
                    transaction.onabort = () => finish();
                    if (step) {
                        store.put(release, step);
                        transaction.oncomplete = () => finish();
                    } else {
                        const opened = store.get("opened");
                        const finished = store.get("finished");
                        transaction.oncomplete = () => finish({
                            opened: opened.result === "",
                            release: typeof finished.result === "string" ? finished.result : undefined,
                        });
                    }
                } catch {
                    finish();
                } finally {
                    db.close();
                }
            };
        } catch {
            finish();
        }
    });
}

export async function readVisit(): Promise<Visit> {
    const values = await AsyncStorage.multiGet([enteredKey, introductionKey, acknowledgmentKey]).catch(() => []);
    const [opened, completed, seen] = values.map(pair => pair[1]);
    if (completed === "yes" && seen) return { entered: true, introduced: true };

    const saved = await receipt();
    const introduced = completed === "yes" || saved?.release !== undefined;
    if (saved?.release && !seen) {
        // Preserve the actual release seen, including across an update.
        await AsyncStorage.setItem(acknowledgmentKey, saved.release).catch(() => {});
    }
    return { entered: introduced || opened === "yes" || !!saved?.opened, introduced };
}

export async function recordVisit(step: Step, release?: string) {
    const key = step === "opened" ? enteredKey : introductionKey;
    await Promise.allSettled([AsyncStorage.setItem(key, "yes"), receipt(step, release)]);
}
