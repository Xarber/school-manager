// SPDX-License-Identifier: AGPL-3.0-only
const { setTimeout: sleep } = require('node:timers/promises');

// The service and user containers share one outbound address. Leave room
// for the issuer and other callers, even when importing many small records.
const spacing = 150;
const burst = 16;
const maxWait = 8_000;

function retryDelay(header, attempt, now) {
    const minimum = 500 * 2 ** attempt;
    if (!header) return minimum;
    const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - now;
    return Number.isNaN(delay) ? minimum : Math.max(minimum, delay);
}

function createRecordFetch({ send = (...args) => fetch(...args), now = Date.now, wait = sleep } = {}) {
    let next = -Infinity;
    let turn = Promise.resolve();

    // Queue starts only. A slow response must not block unrelated reads.
    async function admit(signal, deadline) {
        signal?.throwIfAborted();
        while (next > now()) {
            if (next > deadline) throw Object.assign(new Error('Storage busy'), { status: 429 });
            await wait(next - now(), undefined, { signal });
        }
        next = Math.max(next, now() - (burst - 1) * spacing) + spacing;
    }

    return async function recordFetch(url, options = {}) {
        // Never replay an authorization code, a refresh or a file upload.
        if (!/^https:\/\/id\.xcenter\.it\/v1\/apps\/[\w-]+\/data\//.test(url)) return send(url, options);
        const { method = 'GET', signal } = options;
        const conditional = ['PUT', 'DELETE'].includes(method) && new Headers(options.headers).has('If-Match');
        const deadline = now() + maxWait;
        for (let attempt = 0; ; attempt++) {
            const start = turn.then(() => admit(signal, deadline));
            turn = start.catch(() => {});
            await start;
            const response = await send(url, options);
            // Only a definite refusal is retryable. An interrupted write
            // might already have succeeded and needs a fresh revision read.
            if (response.status !== 429 || (method !== 'GET' && !conditional) || attempt === 3) return response;
            const retryAt = now() + retryDelay(response.headers.get('Retry-After'), attempt, now());
            if (retryAt > deadline) return response;
            next = Math.max(next, retryAt);
            await response.body?.cancel().catch(() => {});
        }
    };
}

module.exports = { createRecordFetch };
