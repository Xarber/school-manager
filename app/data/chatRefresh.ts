// SPDX-License-Identifier: AGPL-3.0-only
// A slow page was delivered. A capacity refusal still needs another read.
type Result = "slow" | "capacity" | "busy" | "retry" | void;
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
    let hasPage = false;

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
        let result: Result;
        try {
            result = await read(explicit, controller.signal);
        } catch {
            // A transport that rejects before reporting a status must not
            // leave the reader permanently marked as pending.
            result = "retry";
        }
        if (controller.signal.aborted) return;
        pending = undefined;

        if (!result || result === "slow") {
            hasPage = true;
            failures = 0;
            retryAt = 0;
            timer = setTimeout(() => void run(false), result === "slow" ? 120_000 : 15_000);
            return;
        }

        // A whole school can open a post together. Spread first-page
        // retries across the quiet interval before existing readers poll.
        const minimum = result === "retry" ? 30_000 : 60_000;
        const delay = Math.min(120_000, minimum * 2 ** failures);
        const spread = result === "capacity" && !hasPage ? 50_000 : 5_000;
        failures = Math.min(2, failures + 1);
        const wait = delay + Math.floor(Math.random() * spread);
        retryAt = Date.now() + wait;
        timer = setTimeout(() => void run(explicit), wait);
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
            hasPage = false;
            pause();
        },
        refresh() {
            denied = false;
            void run(true);
        },
    };
}
