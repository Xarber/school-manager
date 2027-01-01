const { serviceRecords } = require('./xcenter');
const { sweepMedia } = require('./chatMedia');

// Only expiring credentials and admission challenges belong here. Permanent
// owner links, school memberships and student records must never be swept.
const temporary = ['login-transactions', 'school-challenges', 'school-verifications', 'school-badges',
    'school-domain-reports', 'school-transfers', 'family-invites', 'school-mail-limits',
    'resource-uploads', 'web-previews', 'erase-approvals'];

async function expirePage(records, bucket, cursor, now, field = 'expiresAt') {
    const page = await records.list(bucket, { cursor });
    for (const entry of page.records) {
        const deadline = entry.data[field];
        if (!Number.isSafeInteger(deadline) || deadline > now) continue;
        try {
            // A retry or token renewal may have replaced this exact entry.
            await records.delete(bucket, entry.id, { revision: entry.revision });
        } catch (error) {
            if (![404, 409, 412].includes(error.status)) throw error;
        }
    }
    return page.nextCursor || undefined;
}

// Process a bounded amount of work per tick. Restarting the process only
// resets pagination. Authorization always checks expiry independently.
function expirationSweep() {
    const cursors = new Map();
    const owners = [];
    let people;
    return async (records, now = Date.now()) => {
        for (const bucket of temporary) {
            const field = bucket === 'school-mail-limits' ? 'reset' : 'expiresAt';
            cursors.set(bucket, await expirePage(records, bucket, cursors.get(bucket), now, field));
        }
        if (!owners.length) {
            const page = await records.list('principals', { cursor: people });
            people = page.nextCursor;
            owners.push(...page.records.map(item => item.id).filter(id => /^[0-9a-f]{64}$/.test(id)));
        }
        for (const owner of owners.splice(0, 10)) {
            const bucket = 'sessions-' + owner;
            const next = await expirePage(records, bucket, cursors.get(bucket), now, 'expiry');
            if (next) {
                cursors.set(bucket, next);
                owners.push(owner);
            } else cursors.delete(bucket);
        }
        // File cleanup must not prevent expired credentials being cleared.
        cursors.set('media', await sweepMedia({ records }, cursors.get('media'), now));
    };
}

function startExpiration(server) {
    if (!process.env.XCENTER_DATABASE_KEY) return;
    const sweep = expirationSweep();
    let running = false;
    const timer = setInterval(async () => {
        if (running) return;
        running = true;
        try {
            await sweep(await serviceRecords());
        } catch {
            console.warn(JSON.stringify({ time: new Date().toISOString(), level: 'warn',
                service: 'school-manager', operation: 'credentials.expire', message: 'Sweep interrupted.' }));
        } finally {
            running = false;
        }
    }, 5 * 60_000);
    timer.unref();
    server.once('close', () => clearInterval(timer));
}

module.exports = { expirationSweep, startExpiration };
