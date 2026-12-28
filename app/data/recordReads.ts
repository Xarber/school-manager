// Loading a class can mount a reader for every lesson, assignment and grade
// in the term. Share four slots across those lists. A detail page, edits and
// live permission checks never have to wait behind the rest of the term.
const waiting = new Set<() => void>();
let active = 0;

export async function readLinkedRecord<T>(signal: AbortSignal, read: () => Promise<T>) {
    if (signal.aborted) return;
    if (active < 4) {
        active++;
    } else {
        const admitted = await new Promise<boolean>(resolve => {
            const start = () => {
                waiting.delete(start);
                signal.removeEventListener("abort", cancel);
                resolve(true);
            };
            const cancel = () => {
                waiting.delete(start);
                resolve(false);
            };
            waiting.add(start);
            signal.addEventListener("abort", cancel, { once: true });
        });
        if (!admitted) return;
    }

    try {
        // A tab can close between a slot becoming available and this turn.
        if (!signal.aborted) return await read();
    } finally {
        const next = waiting.values().next().value;
        if (next) next();
        else active--;
    }
}
