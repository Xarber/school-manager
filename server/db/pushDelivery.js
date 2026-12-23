const { all, replace } = require('./records');
const { readPrivate } = require('./privateData');
const { hash, unseal } = require('./xcenter');
const { targets, forget } = require('./routes/notifications');
const { payload } = require('./pushTransport');
const { minute, day } = require('./bookingNotices');

const receipts = 'push-deliveries';

async function recipient(service, target, now) {
    const { owner, session } = target.data;
    const [person, grant] = await Promise.all([
        readPrivate(service, 'principals', owner),
        readPrivate(service, 'sessions-' + owner, session),
    ]);
    if (!person?.data.ready || person.data.disabled || !grant || grant.data.expiry <= now
        || grant.data.createdAt <= (person.data.sessionsRevokedAt || 0)) {
        await forget(service, target);
        return;
    }
    return person.data.userInfoId;
}

// A conditional write is also a short lease. Two API processes may tick at
// the same instant, but only the owner of the current attempt may send.
async function claim(service, target, event, now) {
    const id = hash(target.data.registration + ':' + event);
    const previous = await readPrivate(service, receipts, id);
    if (previous && (previous.data.status !== 'pending' || previous.data.retryAt > now
        || previous.data.attempt >= 4)) return;
    const attempt = (previous?.data.attempt || 0) + 1;
    try {
        return await replace(service, receipts, previous || { id, revision: 0 }, {
            status: 'pending', attempt, retryAt: now + 5 * minute, expiresAt: now + 2 * day,
            target: target.id, registration: target.data.registration,
        });
    } catch (error) {
        if (![409, 412].includes(error.status)) throw error;
    }
}

async function finish(service, job, response, now) {
    const { attempt, target, registration } = job.data;
    const data = { attempt, target, registration, expiresAt: job.data.expiresAt };
    if (response.gone) {
        const original = await readPrivate(service, targets, target);
        if (original?.data.registration === registration) await forget(service, original);
    }
    if (response.receipt) {
        Object.assign(data, { status: 'accepted', receipt: response.receipt, checkAt: now + 15 * minute, sentAt: now });
    } else if (response.retry && attempt < 4) {
        Object.assign(data, { status: 'pending', retryAt: now + (2 ** (attempt - 1)) * minute });
    } else {
        data.status = response.sent ? 'sent' : 'failed';
    }
    return replace(service, receipts, job, data);
}

async function deliver(service, transport, target, notice, now, stillAllowed) {
    if (!notice || target.data.createdAt > notice.at + minute) return;
    const job = await claim(service, target, notice.event, now);
    if (!job) return;
    const current = await readPrivate(service, targets, target.id);
    if (current?.data.registration !== target.data.registration) return;
    const member = await recipient(service, current, now);
    if (!member || !await stillAllowed(member)) return;
    const address = unseal(current.data.address);
    let response;
    try {
        response = await transport.send(address, payload(notice.kind, target.data.locale));
    } catch {
        response = { retry: true };
    }
    await finish(service, job, response, now);
}

async function checkReceipts(service, transport, now) {
    for (const job of await all(service, receipts)) {
        const { expiresAt, status, checkAt, receipt, sentAt } = job.data;
        try {
            if (expiresAt <= now) {
                await service.records.delete(receipts, job.id, { revision: job.revision });
            } else if (status === 'accepted' && checkAt <= now) {
                const report = await transport.receipt(receipt);
                if (report || now >= sentAt + day) {
                    await finish(service, job, report || { retry: false }, now);
                } else {
                    await replace(service, receipts, job, { ...job.data, checkAt: now + 15 * minute });
                }
            }
        } catch (error) {
            if (![404, 409, 412].includes(error.status)) throw error;
        }
    }
}

module.exports = { recipient, deliver, checkReceipts };
