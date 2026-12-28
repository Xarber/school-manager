// SPDX-License-Identifier: AGPL-3.0-only
const { setTimeout: sleep } = require('node:timers/promises');

// The service and user containers share one outbound address. Leave room
// for the issuer and other callers, even when importing many small records.
const spacing = 150;
const burst = 16;
const maxWait = 8_000;
const records = /^https:\/\/id\.xcenter\.it\/v1\/apps\/[\w-]+\/data\//;

// Only these shared roots and timeline pages are identical for readers.
// The routes still decide access and prepare a separate view for each user.
function sharedRead(path, options) {
    const { method, headers, signal, credentials, redirect } = options;
    if (method !== 'GET' || signal || credentials !== 'omit' || redirect !== 'error') return false;
    if (!headers?.Authorization?.startsWith('Bearer ') || Object.keys(headers).length !== 1) return false;
    if (Object.keys(options).some(key => !['method', 'headers', 'signal', 'credentials', 'redirect'].includes(key))) return false;
    return /^(schools\/[a-f0-9]{64}|classes\/[a-f0-9]{24})$/.test(path) ||
        /^((school-chat|events)-[a-f0-9]{64}|class-chat-[a-f0-9]{24})(\?cursor=[^&#]*)?$/.test(path);
}

function retryDelay(header, attempt, now) {
    const minimum = 500 * 2 ** attempt;
    if (!header) return minimum;
    const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - now;
    return Number.isNaN(delay) ? minimum : Math.max(minimum, delay);
}

function createRecordFetch({ send = (...args) => fetch(...args), now = Date.now, wait = sleep } = {}) {
    let next = -Infinity;
    let turn = Promise.resolve();
    const waiting = new Map();

    // Queue starts only. A slow response must not block unrelated reads.
    async function admit(signal, deadline) {
        signal?.throwIfAborted();
        while (next > now()) {
            if (next > deadline) throw Object.assign(new Error('Storage busy'), { status: 429 });
            await wait(next - now(), undefined, { signal });
        }
        next = Math.max(next, now() - (burst - 1) * spacing) + spacing;
    }

    async function request(url, options, group) {
        const { method = 'GET', signal } = options;
        const conditional = ['PUT', 'DELETE'].includes(method) && new Headers(options.headers).has('If-Match');
        const deadline = now() + maxWait;
        for (let attempt = 0; ; attempt++) {
            const start = turn.then(() => admit(signal, deadline));
            turn = start.catch(() => {});
            try {
                await start;
            } finally {
                // Close the group before the first network call, even on a
                // queue timeout. A newer read may already own this URL.
                if (group && waiting.get(url) === group) waiting.delete(url);
            }
            const response = await send(url, options);
            // Only a definite refusal is retryable. An interrupted write
            // might already have succeeded and needs a fresh revision read.
            if (response.status !== 429 || (method !== 'GET' && !conditional) || attempt === 3) return response;
            const retryAt = now() + retryDelay(response.headers.get('Retry-After'), attempt, now());
            if (retryAt > deadline) return response;
            next = Math.max(next, retryAt);
            await response.body?.cancel().catch(() => {});
        }
    }

    return async function recordFetch(url, options = {}, scope) {
        // Never replay an authorization code, a refresh or a file upload.
        const prefix = records.exec(url);
        if (!prefix) return send(url, options);
        if (options.method && options.method !== 'GET') waiting.clear();
        if (scope !== 'service' || !sharedRead(url.slice(prefix[0].length), options)) return request(url, options);

        const authorization = options.headers.Authorization;
        let group = waiting.get(url);
        if (!group || group.authorization !== authorization || group.size === burst) {
            group = { authorization, size: 0 };
            waiting.set(url, group);
            // Clone before anyone can consume the stream. An SDK caller
            // receives its own body and therefore its own decoded records.
            group.replies = request(url, options, group).then(response =>
                Array.from({ length: group.size }, (_, i) => i ? response.clone() : response));
        }
        const index = group.size++;
        return (await group.replies)[index];
    };
}

module.exports = { createRecordFetch };
