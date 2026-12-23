const { readPrivate } = require('./privateData');
const { all, create } = require('./records');
const { itemAccess } = require('./classAccess');
const { bookingNotice, minute, day } = require('./bookingNotices');
const { checkReceipts, deliver, recipient } = require('./pushDelivery');
const { targets, capabilities } = require('./routes/notifications');
const { pushTransport } = require('./pushTransport');
const { serviceRecords } = require('./xcenter');

const work = 'push-work';

function warn(operation) {
    // Transport errors can contain device endpoints. Keep them out of logs.
    console.warn(JSON.stringify({ time: new Date().toISOString(), level: 'warn', service: 'school-manager', operation }));
}

async function announce(service, kind, id, classid) {
    if (!capabilities().enabled || !['lessons', 'homework', 'comunications'].includes(kind)) return;
    try {
        await create(service, work, id, { kind, classid, createdAt: Date.now() });
    } catch {
        // The assignment is already published. A secondary notification
        // failure must not make a teacher submit a second copy.
        warn('push.enqueue');
    }
}

async function activeTargets(service, now) {
    const addresses = new Map();
    for (const target of await all(service, targets)) {
        const member = await recipient(service, target, now);
        if (!member) continue;
        if (!addresses.has(member)) addresses.set(member, []);
        addresses.get(member).push(target);
    }
    return addresses;
}

// Reuse the same authorization as a direct read immediately before sending.
// In particular, never accept a guessed object ID or stale class membership.
async function accessible(service, kind, id, member) {
    try {
        const req = { provider: { service }, user: { userinfo_id: member } };
        return await itemAccess(req, kind, id);
    } catch (error) {
        if (![403, 404].includes(error.status)) throw error;
    }
}

async function announceWork(service, transport, event, addresses, now) {
    const { classid, kind, createdAt } = event.data;
    if (createdAt + day <= now) {
        await service.records.delete(work, event.id, { revision: event.revision });
        return;
    }
    if (!addresses.size) return;
    const root = await readPrivate(service, 'classes', classid);
    if (!root || root.data.archived) return;
    const notice = { kind: 'work', at: createdAt, event: 'work:' + event.id };
    for (const id of root.data.students) {
        for (const target of addresses.get(id) || []) {
            if (target.data.createdAt > createdAt) continue;
            await deliver(service, transport, target, notice, now, async member => {
                const access = await accessible(service, kind, event.id, member);
                return access && !access.teacher && access.root.id === classid && !access.item.data.scheduled;
            });
        }
    }
}

async function remind(service, transport, record, addresses, now) {
    const schedule = record.data;
    if (!schedule.campaign || schedule.archived || schedule.lock
        || !schedule.dates.some(slot => Date.parse(slot.day) > now)) return;
    const [root, lesson] = await Promise.all([
        readPrivate(service, 'classes', schedule.classid), readPrivate(service, 'lessons', record.id),
    ]);
    if (!root || !lesson || root.data.archived || lesson.data.classid !== root.id) return;
    const candidates = new Set([...root.data.students, schedule.coordinator]);
    for (const id of candidates) {
        if (!addresses.has(id)) continue;
        const notice = bookingNotice(schedule, lesson.data, root.data, id, now);
        if (!notice) continue;
        for (const target of addresses.get(id)) {
            await deliver(service, transport, target, notice, now, async member => {
                const access = await accessible(service, 'lessons', record.id, member);
                const live = access && await readPrivate(service, 'schedules', record.id);
                return live && access.root.id === root.id &&
                    bookingNotice(live.data, access.item.data, access.root.data, member, now)?.event === notice.event;
            });
        }
    }
}

async function tick(service, transport, now = Date.now()) {
    await checkReceipts(service, transport, now);
    const addresses = await activeTargets(service, now);
    for (const event of await all(service, work)) {
        try {
            await announceWork(service, transport, event, addresses, now);
        } catch { warn('push.work'); }
    }
    if (!addresses.size) return;
    for (const record of await all(service, 'schedules')) {
        try {
            await remind(service, transport, record, addresses, now);
        } catch { warn('push.booking'); }
    }
}

function startNotifications(server) {
    if (!capabilities().enabled) return;
    let running = false;
    const run = async () => {
        if (running) return;
        running = true;
        try {
            await tick({ records: await serviceRecords() }, await pushTransport());
        } catch { warn('push.dispatch'); }
        finally { running = false; }
    };
    const timer = setInterval(run, minute);
    timer.unref();
    server.once('close', () => clearInterval(timer));
    void run();
}

module.exports = { startNotifications, tick, announce };
