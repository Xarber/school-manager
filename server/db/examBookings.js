// SPDX-License-Identifier: AGPL-3.0-only
const { itemAccess } = require('./classAccess');
const { phaseFor, mayBook, advance } = require('./bookingPolicy');
const { get, replace, RequestError, requireValue } = require('./records');
const { needsLiveAccess } = require('./examAudience');

function move(data, { item, root }, { student, day, previous, snapshot }, now, revision) {
    requireValue(!data.archived, 404);
    if (snapshot) {
        requireValue(!needsLiveAccess(item.data), 403);
        requireValue(item.revision === snapshot.lesson, 409, 'Review the current exam.');
    }
    const mine = data.dates.find(entry => entry.students.includes(student));
    const unchanged = mine?.day === day || (!mine && !day);
    // An earlier attempt may already have succeeded. Confirm that outcome
    // without changing a seat, even if the booking window has since closed.
    if (snapshot && unchanged) return data;
    if (snapshot) requireValue(snapshot.schedule === revision, 409, 'Review the current timetable.');
    const state = phaseFor(data, item.data, root.data, now);
    requireValue(mayBook(state, student, root.data), 403, 'Booking is closed.');
    if (unchanged) return data;

    // Check both ends of a move before freeing the original place.
    requireValue(mine?.day === previous, 409, 'Reload your booking.');
    requireValue(!mine || Date.parse(mine.day) > now, 403, 'This exam has started.');
    if (day) {
        const slot = data.dates.find(entry => entry.day === day);
        requireValue(slot, 404, 'This slot no longer exists.');
        requireValue(Date.parse(day) > now, 403, 'This exam has started.');
        requireValue(slot.availability === -1 || slot.students.length < slot.availability, 409, 'This slot is full.');
    }
    const dates = data.dates.map(entry => {
        if (entry === mine) return { ...entry, students: entry.students.filter(id => id !== student) };
        if (entry.day === day) return { ...entry, students: [...entry.students, student] };
        return entry;
    });
    return advance({ ...data, editedAt: now, dates }, item.data, root.data, now);
}

// One service database per app. Share only the class, lesson and subject
// reads in this pass. Each student still goes through itemAccess.
function checkAccess(service, id, batch, previous) {
    const reads = new Map();
    const records = {
        get(collection, id) {
            const key = collection + '/' + id;
            if (!reads.has(key)) reads.set(key, service.records.get(collection, id));
            return reads.get(key);
        },
    };
    return Promise.allSettled(batch.map(async (request, index) => {
        if (previous?.[index].status === 'rejected') throw previous[index].reason;
        checkActive(request, Date.now());
        const context = { provider: { service: { records } }, user: { userinfo_id: request.student } };
        const { item, root, teacher } = await itemAccess(context, 'lessons', id);
        requireValue(!teacher && item.data.isExam && item.data.scheduled, 403);
        return { item, root };
    }));
}

function checkActive(request, now) {
    requireValue(now < request.expiry, 401, 'Invalid token', 'SESSION_EXPIRED');
    requireValue(!request.closed() && now < request.until, 429, 'Please retry later.');
}

async function save(service, id, batch) {
    const initial = await checkAccess(service, id, batch);
    if (initial.every(result => result.status === 'rejected')) return initial;

    for (let attempt = 1; ; attempt++) {
        const prior = await get(service, 'schedules', id);
        // Priority and membership live outside the schedule revision.
        // Re-read them after waiting on storage, including on conflict.
        const access = await checkAccess(service, id, batch, initial);
        let data = prior.data;
        const now = Date.now();
        for (const [i, request] of batch.entries()) {
            if (access[i].status === 'rejected') continue;
            try {
                checkActive(request, now);
                data = move(data, access[i].value, request, now, prior.revision);
            } catch (reason) {
                if (!(reason instanceof RequestError)) throw reason;
                access[i] = { status: 'rejected', reason };
            }
        }

        let record = prior;
        if (data !== prior.data) {
            try {
                record = await replace(service, 'schedules', prior, data);
            } catch (error) {
                // A teacher or another process may have changed the exam.
                // Recheck the roster and every choice on a fresh revision.
                if (attempt < 4 && [409, 412].includes(error.status)) continue;
                throw error;
            }
        }
        for (const result of access) {
            if (result.status === 'fulfilled') result.value.record = record;
        }
        return access;
    }
}

// A school often opens bookings for everyone at once. Group simultaneous
// choices in arrival order, with at most one move per student per write.
// Never hold up an unrelated exam or keep a snapshot between turns.
function createBookingQueue() {
    const exams = new Map();
    const owners = new Map();

    async function drain(service, id, queue) {
        while (queue.length) {
            const seen = new Set();
            for (const entry of queue) {
                if (seen.has(entry.student)) break;
                seen.add(entry.student);
            }
            const batch = queue.splice(0, seen.size);
            try {
                const results = await save(service, id, batch);
                results.forEach((result, i) => {
                    if (result.status === 'fulfilled') batch[i].resolve(result.value);
                    else batch[i].reject(result.reason);
                });
            } catch (error) {
                for (const entry of batch) entry.reject(error);
            } finally {
                for (const student of seen) {
                    const remaining = owners.get(student) - 1;
                    if (remaining) owners.set(student, remaining);
                    else owners.delete(student);
                }
            }
        }
        exams.delete(id);
    }

    return function reserve(service, id, request) {
        const count = owners.get(request.student) || 0;
        const queue = exams.get(id) || [];
        requireValue(count < 2 && queue.length < 64 && (count || owners.size < 256), 429, 'Please retry later.');
        owners.set(request.student, count + 1);
        return new Promise((resolve, reject) => {
            queue.push({ ...request, until: Date.now() + 15_000, resolve, reject });
            if (!exams.has(id)) {
                exams.set(id, queue);
                setImmediate(() => drain(service, id, queue));
            }
        });
    };
}

module.exports = { createBookingQueue };
