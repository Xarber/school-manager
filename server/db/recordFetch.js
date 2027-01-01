// SPDX-License-Identifier: AGPL-3.0-only
const { setTimeout: sleep } = require('node:timers/promises');
const { AsyncLocalStorage } = require('node:async_hooks');

// The service and user containers share one outbound address. Leave room
// for the issuer and other callers, even when importing many small records.
const spacing = 150;
const burst = 16;
const maxWait = 8_000;
const records = /^https:\/\/id\.xcenter\.it\/v1\/apps\/[\w-]+\/data\//;
const messageStart = new AsyncLocalStorage();
const messageDeadline = started => started === undefined ? Infinity : started + 23_000;
const storageBusy = () => Object.assign(new Error('Storage busy'), { status: 429 });

// A classroom can open one thread together. Give service reads a little
// more time in the local queue, but stop scheduling before the client's
// 25-second timeout. Keep only a timestamp in the async context.
function withMessageBudget(next, now = Date.now) {
    return messageStart.run(now(), next);
}

// Only these shared roots and timeline pages are identical for readers.
// The routes still decide access and prepare a separate view for each user.
function sharedRead(path, options) {
    const { method, headers, signal, credentials, redirect } = options;
    if (method !== 'GET' || signal || credentials !== 'omit' || redirect !== 'error') return false;
    if (!headers?.Authorization?.startsWith('Bearer ') || Object.keys(headers).length !== 1) return false;
    if (Object.keys(options).some(key => !['method', 'headers', 'signal', 'credentials', 'redirect'].includes(key))) return false;
    return /^(schools\/[a-f0-9]{64}|classes\/[a-f0-9]{24})$/.test(path) ||
        /^((school-chat|events)-[a-f0-9]{64}|class-(chat|posts)-[a-f0-9]{24})(\?cursor=[^&#]*)?$/.test(path);
}

function retryDelay(header, attempt, now) {
    const minimum = 500 * 2 ** attempt;
    if (!header) return minimum;
    const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - now;
    return Number.isNaN(delay) ? minimum : Math.max(minimum, delay);
}

// A classroom can put dozens of reads ahead of one homework lookup.
// Give the oldest ordinary read a turn after three timeline starts.
// Never cross a write or change the order within either group of reads.
function createStartQueue(admit) {
    const waiting = new Set();
    let running = false;
    let timelines = 0;

    function choose() {
        const first = waiting.values().next().value;
        if (timelines < 3 || !first.timeline) return first;

        // Two session reads per active student. Limit the search even
        // when a slow provider holds up several unrelated imports.
        let remaining = 2 * burst;
        for (const entry of waiting) {
            if (entry.method !== 'GET' || remaining-- === 0) break;
            if (!entry.timeline) return entry;
        }
        return first;
    }

    async function run() {
        running = true;
        while (waiting.size) {
            const entry = choose();
            waiting.delete(entry);
            try {
                await admit(entry.signal, entry.deadline);
                timelines = entry.timeline ? Math.min(3, timelines + 1) : 0;
                entry.resolve();
                // Let this caller start its fetch before computing the
                // next wait. Never wait for its network response.
                await Promise.resolve();
            } catch (error) {
                entry.reject(error);
            }
        }
        running = false;
    }

    return options => new Promise((resolve, reject) => {
        waiting.add({ ...options, resolve, reject });
        if (!running) void run();
    });
}

function createRecordFetch({
    send = (...args) => fetch(...args), now = Date.now, wait = sleep, schedule = setTimeout, cancel = clearTimeout,
} = {}) {
    let next = -Infinity;
    let burstStarted = -Infinity;
    const start = createStartQueue(admit);
    const waiting = new Map();

    // Queue starts only. A slow response must not block unrelated reads.
    async function admit(signal, deadline) {
        signal?.throwIfAborted();
        for (;;) {
            const time = now();
            if (Math.max(next, time) > deadline) throw storageBusy();
            if (next <= time) break;
            await wait(next - time, undefined, { signal });
        }
        next = Math.max(next, now() - (burst - 1) * spacing) + spacing;
    }

    async function request(url, options, started, group) {
        const { method = 'GET', signal } = options;
        const conditional = ['PUT', 'DELETE'].includes(method) && new Headers(options.headers).has('If-Match');
        const queued = now();
        // A full bucket marks a new burst. Only requests arriving within
        // one refill period get the extra queue time. Extending every read
        // under sustained load would leave too little time for later pages.
        if (next <= queued - (burst - 1) * spacing) burstStarted = started ?? queued;
        const opening = started !== undefined && started >= burstStarted
            && started - burstStarted < burst * spacing;
        const until = messageDeadline(started);
        const deadline = Math.min(queued + maxWait, until);
        const initial = opening ? Math.min(queued + 10_000, until) : deadline;
        if (group) group.latestStart = initial;
        for (let attempt = 0; ; attempt++) {
            try {
                await start({
                    signal, method,
                    deadline: attempt === 0 ? initial : deadline,
                    timeline: started !== undefined,
                });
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
        const started = scope === 'service' && options.method === 'GET' ? messageStart.getStore() : undefined;
        if (scope !== 'service' || !sharedRead(url.slice(prefix[0].length), options)) return request(url, options, started);

        const authorization = options.headers.Authorization;
        let group = waiting.get(url);
        if (!group || group.authorization !== authorization || group.readers.length === burst) {
            group = { authorization, readers: [] };
            waiting.set(url, group);
            // Clone before anyone can consume the stream. An SDK caller
            // receives its own body and therefore its own decoded records.
            group.replies = request(url, options, started, group).then(response =>
                group.readers.map((active, i) => active && (i ? response.clone() : response)));
        }
        const until = messageDeadline(started);
        if (until >= group.latestStart) {
            const index = group.readers.push(true) - 1;
            return (await group.replies)[index];
        }

        // A student who spent longer in the membership queue can reach
        // this page after someone with more time left. Only that student
        // should time out. Keep the shared request for the other readers.
        const remaining = until - now();
        if (remaining <= 0) throw storageBusy();
        const index = group.readers.push(true) - 1;
        let timer;
        try {
            const expired = new Promise((_, reject) => {
                timer = schedule(() => {
                    group.readers[index] = false;
                    reject(storageBusy());
                }, remaining);
            });
            return (await Promise.race([group.replies, expired]))[index];
        } finally {
            cancel(timer);
        }
    };
}

module.exports = { createRecordFetch, withMessageBudget };
