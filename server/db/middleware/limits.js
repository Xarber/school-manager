// Per-process admission limit. Single-use verification records and revision
// checks remain authoritative across concurrent requests on different hosts.
function limit(max, windowMs = 60_000, identity = req => req.ip) {
    const buckets = new Map();
    return (req, res, next) => {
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
        next();
    };
}

module.exports = { limit };
