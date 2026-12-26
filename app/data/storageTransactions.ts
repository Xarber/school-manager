// AsyncStorage in the browser is shared by every School Manager tab.
// Keep the read, revision check and write together across those tabs.
// A save must never be retried just because its callback rejected.
export function storageQueue(scope: "class" | "drafts" | "replay") {
    let last = Promise.resolve();
    return function serialize<T>(task: () => Promise<T>): Promise<T> {
        const run = last.then(() => {
            if (typeof navigator !== "undefined" && navigator.locks) {
                return navigator.locks.request("schoolmanager-" + scope, task);
            }
            return task();
        });
        last = run.then(() => {}, () => {});
        return run;
    };
}

type Listener = (key: string) => void;
const observers = new Set<Listener>();

function changed(event: StorageEvent) {
    // Read the latest value from our own store. A later write may already
    // have superseded the event, and sessionStorage belongs to another tab.
    if (!event.key || event.storageArea !== window.localStorage) return;
    for (const listener of observers) listener(event.key);
}

export function watchOtherTabs(listener: Listener) {
    if (typeof document === "undefined" || typeof window === "undefined") return () => {};
    if (!observers.size) window.addEventListener("storage", changed);
    observers.add(listener);
    return () => {
        observers.delete(listener);
        if (!observers.size) window.removeEventListener("storage", changed);
    };
}
