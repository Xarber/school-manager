// SPDX-License-Identifier: AGPL-3.0-only
// Per-application admission limits. Single-use verification records and revision
// checks remain authoritative across concurrent requests on different hosts.
function counter(windowMs, identity = req => req.ip) {
    // Routers are imported once and may be mounted by multiple isolated apps.
    const apps = new WeakMap();
    return (req, now) => {
        if (!apps.has(req.app)) apps.set(req.app, new Map());
        const buckets = apps.get(req.app);
        const key = identity(req);
        const existing = buckets.get(key);
        if (existing && existing.until > now) return existing;
        if (existing) buckets.delete(key);

        // All windows in this map last equally long. Renewed keys go to
        // the back so cleanup can stop at the first unexpired entry.
        if (buckets.size > 4096) {
            for (const [id, bucket] of buckets) {
                if (bucket.until > now) break;
                buckets.delete(id);
            }
        }
        if (buckets.size >= 50_000) return null;
        const bucket = { count: 0, until: now + windowMs };
        buckets.set(key, bucket);
        return bucket;
    };
}

function busy(res, bucket, now) {
    if (!bucket) return res.sendStatus(429);
    res.set('Retry-After', String(Math.ceil((bucket.until - now) / 1000)));
    return res.status(429).json({ error: 'Too many requests. Please retry later.' });
}

function limit(max, windowMs = 60_000, identity) {
    const current = counter(windowMs, identity);
    return (req, res, next) => {
        const now = Date.now();
        const bucket = current(req, now);
        if (!bucket || ++bucket.count > max) return busy(res, bucket, now);
        return next();
    };
}

function schoolEmailLimit(perPerson) {
    const quarter = 15 * 60_000;
    const account = counter(quarter, perPerson);
    const network = counter(quarter);
    const hourly = counter(4 * quarter);

    return (req, res, next) => {
        const now = Date.now();
        const user = account(req, now);
        if (!user || ++user.count > 5) return busy(res, user, now);

        // A whole classroom can share one public IP. Let first requests use
        // spare capacity early, keeping the same total of 4 × 30 per hour.
        const hour = hourly(req, now);
        if (!hour || hour.count >= 120) return busy(res, hour, now);
        const group = network(req, now);
        const capacity = user.count === 1 ? 60 : 30;
        if (!group || group.count >= capacity) return busy(res, group, now);

        group.count++;
        hour.count++;
        return next();
    };
}

module.exports = { limit, schoolEmailLimit };
