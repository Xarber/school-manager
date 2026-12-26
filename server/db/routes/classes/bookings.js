const express = require('express');
const { z } = require('zod');
const { inAudience, needsLiveAccess } = require('../../examAudience');
const { campaign, phaseFor, mayBook, advance } = require('../../bookingPolicy');
const { itemAccess } = require('../../classAccess');
const { get, replace, amend, requireValue, endpoint, objectId } = require('../../records');
const { readPrivate } = require('../../privateData');

const router = express.Router();
const slots = z.object({
    campaign: campaign.nullish(),
    dates: z.array(z.object({
        day: z.iso.datetime(), students: z.array(z.string()).max(300),
        availability: z.number().int().min(-1).max(300),
    })).max(150),
    exclude: z.array(z.string()).max(300), lock: z.boolean(),
});

function validateSlots(input, lesson, students, priority = [], previous) {
    const schedule = slots.parse(input);
    requireValue(lesson.isExam && schedule.exclude.every(id => students.includes(id) || previous?.exclude.includes(id)));
    schedule.exclude = [...new Set(schedule.exclude.filter(id => students.includes(id)))];
    if (schedule.campaign === undefined && previous?.campaign) schedule.campaign = previous.campaign;
    if (schedule.campaign) {
        const opening = Date.parse(schedule.campaign.opensAt);
        requireValue(schedule.dates.some(slot => Date.parse(slot.day) > opening), 400,
            'Booking must open before at least one exam time.');
    }
    const original = new Map(previous?.dates.map(slot => [slot.day, slot.students]));
    const dates = new Set();
    const assigned = new Set();
    for (const slot of schedule.dates) {
        const date = new Date(slot.day).getTime();
        requireValue(Number.isFinite(date) && !dates.has(date), 400, 'Choose distinct dates.');
        dates.add(date);
        requireValue(slot.availability === -1 || slot.availability >= slot.students.length, 400, 'This slot is full.');
        for (const id of slot.students) {
            // Keeping a seat never restores the holder's access. Recheck
            // membership when a teacher adds or moves a reservation.
            const retained = original.get(slot.day)?.includes(id);
            const eligible = students.includes(id) && inAudience(lesson, id, priority);
            requireValue(!assigned.has(id) && !schedule.exclude.includes(id) && (retained || eligible),
                400, 'A student cannot be assigned to this slot.');
            assigned.add(id);
        }
    }
    // Removing a date is separate from cancelling a reservation. Allow a
    // single revision to move the group only when everyone has a new seat.
    for (const slot of previous?.dates || []) {
        requireValue(dates.has(Date.parse(slot.day)) || slot.students.every(id => assigned.has(id)),
            409, 'Move or remove the current reservations before deleting this date.');
    }
    return schedule;
}

function candidates(state) {
    if (state.phase === 'priority') return state.first;
    return state.phase === 'general' ? state.waiting : [];
}

// A teacher may spend several minutes reviewing proposed changes. Check the
// inputs used to prepare them before replacing the schedule in one write.
function checkPreview(request, previous, next, item, root) {
    const action = z.enum(['fill', 'swap', 'clear', 'reschedule']).parse(request.review);
    requireValue(previous && request.classRevision === root.revision && request.lessonRevision === item.revision,
        409, 'The class or exam changed. Review the bookings again.');
    const now = Date.now();
    const held = dates => new Map(dates.flatMap(slot => slot.students.map(id => [id, slot.day])));
    const before = held(previous.dates);
    const after = held(next.dates);
    const eligible = new Set(candidates(phaseFor(previous, item.data, root.data, now)));

    for (const id of new Set([...before.keys(), ...after.keys()])) {
        const from = before.get(id);
        const to = after.get(id);
        if (from === to) continue;
        requireValue((!from || Date.parse(from) > now) && (!to || Date.parse(to) > now),
            409, 'An exam has already started.');
        if (action === 'fill') requireValue(!from && eligible.has(id), 409, 'Review the remaining places.');
        else if (action === 'clear') requireValue(from && !to, 409);
        else requireValue(from && to, 409);
    }
}

function visibleSchedule(record, studentId, teacher, item, root) {
    const { data } = record;
    const state = phaseFor(data, item.data, root.data);
    const { phase, next, eligible, waiting } = state;
    if (teacher) {
        const { coordinator, ...schedule } = data;
        return {
            ...schedule, _revision: record.revision, phase, next, total: eligible.length, awaiting: waiting.length,
            classRevision: root.revision, lessonRevision: item.revision, fillCandidates: candidates(state),
        };
    }
    const allowed = mayBook(state, studentId, root.data);
    return {
        _id: data._id, _revision: record.revision, lock: data.lock, allowed, next: allowed ? undefined : next,
        exclude: data.exclude.includes(studentId) ? [studentId] : [],
        dates: data.dates.map(slot => ({
            day: slot.day, availability: slot.availability,
            students: slot.students.map(id => id === studentId ? id : 1),
        })),
    };
}

router.post('/get', endpoint(async req => {
    const { item, teacher, root } = await itemAccess(req, 'lessons', req.body.lessonid);
    requireValue(item.data.isExam && item.data.scheduled, 404);
    const record = await readPrivate(req.provider.service, 'schedules', item.id);
    if (!record || record.data.archived) {
        return { data: { dates: [], lock: false, exclude: [], _revision: record?.revision || 0, allowed: false } };
    }
    return {
        data: visibleSchedule(record, req.user.userinfo_id, teacher, item, root),
        onlineOnly: teacher || needsLiveAccess(item.data),
    };
}));

router.post('/add', endpoint(async req => {
    const { item, root } = await itemAccess(req, 'lessons', req.body.lessonid, true);
    const { service } = req.provider;
    const prior = await readPrivate(service, 'schedules', item.id);
    requireValue(!prior || prior.revision === req.body._revision,
        409, 'Bookings have changed. Reload the exam.');
    const previous = prior?.data.archived ? undefined : prior?.data;
    const schedule = validateSlots(req.body, item.data, root.data.students, root.data.priorityStudents, previous);
    if (req.body.review !== undefined) checkPreview(req.body, previous, schedule, item, root);
    if (schedule.campaign) {
        const same = !previous?.archived && previous?.campaign?.opensAt === schedule.campaign.opensAt
            && previous.campaign.priorityWindowMinutes === schedule.campaign.priorityWindowMinutes;
        schedule.coordinator = same ? previous.coordinator : req.user.userinfo_id;
        if (same && previous.generalAt) schedule.generalAt = previous.generalAt;
    }
    const saved = await replace(service, 'schedules', prior || { id: item.id, revision: 0 }, advance({
        ...schedule, classid: root.id, _id: prior?.data._id || objectId(), editedAt: Date.now(),
    }, item.data, root.data));
    let lesson = item;
    if (item.data.schedule !== saved.data._id || !item.data.scheduled) {
        lesson = await amend(service, 'lessons', item.id, data => ({
            ...data, scheduled: true, schedule: saved.data._id, editedAt: Date.now(),
        }));
    }
    return { data: visibleSchedule(saved, req.user.userinfo_id, true, lesson, root) };
}));

router.post('/update', endpoint(async req => {
    const { item, teacher, root } = await itemAccess(req, 'lessons', req.body.lessonid);
    const me = req.user.userinfo_id;
    requireValue(!teacher && item.data.isExam && item.data.scheduled, 403);
    const day = z.iso.datetime().nullable().parse(req.body.day);
    const previous = z.iso.datetime().optional().parse(req.body.previousDay);
    requireValue(day || previous);
    const record = await amend(req.provider.service, 'schedules', item.id, data => {
        const state = phaseFor(data, item.data, root.data);
        requireValue(mayBook(state, me, root.data), 403, 'Booking is closed.');
        const mine = data.dates.find(entry => entry.students.includes(me));
        if (mine?.day === day || (!mine && !day)) return null;
        // A stale request must never remove a newer reservation. Check
        // availability and move both seats in the same revision.
        requireValue(mine?.day === previous, 409, 'Reload your booking.');
        requireValue(!mine || Date.parse(mine.day) > Date.now(), 403, 'This exam has started.');
        if (day) {
            const slot = data.dates.find(entry => entry.day === day);
            requireValue(slot, 404, 'This slot no longer exists.');
            requireValue(Date.parse(day) > Date.now(), 403, 'This exam has started.');
            requireValue(slot.availability === -1 || slot.students.length < slot.availability, 409, 'This slot is full.');
        }
        const dates = data.dates.map(entry => {
            if (entry === mine) return { ...entry, students: entry.students.filter(id => id !== me) };
            if (entry.day === day) return { ...entry, students: [...entry.students, me] };
            return entry;
        });
        return advance({ ...data, editedAt: Date.now(), dates }, item.data, root.data);
    });
    return { data: visibleSchedule(record, me, false, item, root) };
}));

router.post('/delete', endpoint(async req => {
    const { item } = await itemAccess(req, 'lessons', req.body.lessonid, true);
    const { service } = req.provider;
    const current = await get(service, 'schedules', item.id);
    requireValue(current.revision === req.body._revision, 409);
    requireValue(current.data.dates.every(slot => !slot.students.length), 409,
        'Remove current reservations before closing this booking.');
    await replace(service, 'schedules', current, { ...current.data, archived: true });
    await amend(service, 'lessons', item.id, data => ({ ...data, scheduled: false, schedule: null, editedAt: Date.now() }));
}));

module.exports = { router, validateSlots, visibleSchedule };
