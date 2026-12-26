// Per-application admission limit. Single-use verification records and revision
// checks remain authoritative across concurrent requests on different hosts.
function limit(max, windowMs = 60_000, identity = req => req.ip) {
    // Routers are imported once and may be mounted by multiple isolated apps.
    const apps = new WeakMap();
    return (req, res, next) => {
        if (!apps.has(req.app)) apps.set(req.app, new Map());
        const buckets = apps.get(req.app);
        const now = Date.now();
        if (buckets.size > 4096) {
            for (const [key, bucket] of buckets) if (bucket.until <= now) buckets.delete(key);
        }
        const key = identity(req);
        const existing = buckets.get(key);
        if (buckets.size >= 50_000 && !existing) return res.sendStatus(429);
        const bucket = existing && existing.until > now ? existing : { count: 0, until: now + windowMs };
        buckets.set(key, bucket);
        if (++bucket.count > max) {
            res.set('Retry-After', String(Math.ceil((bucket.until - now) / 1000)));
            return res.status(429).json({ error: 'Too many requests. Please retry later.' });
        }
        return next();
    };
}

module.exports = { limit };
