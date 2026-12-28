// SPDX-License-Identifier: AGPL-3.0-only
type Result = "busy" | "retry" | void;
type Read = (explicit: boolean, signal: AbortSignal) => Promise<Result>;

// One reader per focused conversation. A long request owns its slot until
// completion, so a slow server never gets a second poll on its heels.
export function chatRefresh(read: Read) {
    let active = false;
    let denied = false;
    let pending: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let retryAt = 0;

    function pause() {
        clearTimeout(timer);
        pending?.abort();
        pending = undefined;
    }

    async function run(explicit: boolean) {
        if (!active || denied || pending) return;
        clearTimeout(timer);
        const controller = new AbortController();
        pending = controller;
        let failure: Result;
        try {
            failure = await read(explicit, controller.signal);
        } catch {
            // A transport that rejects before reporting a status must not
            // leave the reader permanently marked as pending.
            failure = "retry";
        }
        if (controller.signal.aborted) return;
        pending = undefined;

        if (failure) {
            // Spread retries after an outage. A busy service needs at least
            // one full rate-limit window before the next automatic read.
            const minimum = failure === "busy" ? 60_000 : 30_000;
            const delay = Math.min(120_000, minimum * 2 ** failures);
            failures = Math.min(2, failures + 1);
            const wait = delay + Math.floor(Math.random() * 5_000);
            retryAt = Date.now() + wait;
            timer = setTimeout(() => void run(explicit), wait);
        } else {
            failures = 0;
            retryAt = 0;
            timer = setTimeout(() => void run(false), 15_000);
        }
    }

    return {
        setActive(visible: boolean) {
            if (active === visible) return;
            active = visible;
            if (!active) return pause();
            if (denied) return;
            const wait = retryAt - Date.now();
            if (wait > 0) timer = setTimeout(() => void run(true), wait);
            else void run(true);
        },
        deny() {
            denied = true;
            pause();
        },
        refresh() {
            denied = false;
            void run(true);
        },
    };
}
