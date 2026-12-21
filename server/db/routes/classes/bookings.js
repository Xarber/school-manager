const express = require('express');
const { z } = require('zod');
const { canViewLesson } = require('../../examAudience');
const { itemAccess } = require('../../classAccess');
const { get, replace, amend, requireValue, endpoint, objectId } = require('../../records');
const { readPrivate } = require('../../privateData');

const router = express.Router();
const slots = z.object({
    dates: z.array(z.object({
        day: z.iso.datetime(), students: z.array(z.string()).max(300),
        availability: z.number().int().min(-1).max(300),
    })).max(150),
    exclude: z.array(z.string()).max(300), lock: z.boolean(),
});

function validateSlots(input, lesson, students) {
    const schedule = slots.parse(input);
    requireValue(lesson.isExam && schedule.exclude.every(id => students.includes(id)));
    const dates = new Set();
    const assigned = new Set();
    for (const slot of schedule.dates) {
        const date = new Date(slot.day).getTime();
        requireValue(Number.isFinite(date) && !dates.has(date), 400, 'Choose distinct dates.');
        dates.add(date);
        requireValue(slot.availability === -1 || slot.availability >= slot.students.length, 400, 'This slot is full.');
        for (const id of slot.students) {
            requireValue(students.includes(id) && !assigned.has(id) && !schedule.exclude.includes(id)
                && canViewLesson(lesson, id, false), 400, 'A student cannot be assigned to this slot.');
            assigned.add(id);
        }
    }
    return schedule;
}

function visibleSchedule(record, studentId, teacher) {
    const { data } = record;
    const schedule = { ...data, _revision: record.revision };
    if (teacher) return schedule;
    return {
        ...schedule, exclude: data.exclude.includes(studentId) ? [studentId] : [],
        dates: data.dates.map(slot => ({
            ...slot, students: slot.students.map(id => id === studentId ? id : 1),
        })),
    };
}

router.post('/get', endpoint(async req => {
    const { item, teacher } = await itemAccess(req, 'lessons', req.body.lessonid);
    requireValue(item.data.isExam && item.data.scheduled, 404);
    const record = await readPrivate(req.provider.service, 'schedules', item.id);
    if (!record || record.data.archived) {
        return { data: { dates: [], lock: false, exclude: [], _revision: record?.revision || 0 } };
    }
    return { data: visibleSchedule(record, req.user.userinfo_id, teacher) };
}));

router.post('/add', endpoint(async req => {
    const { item, root } = await itemAccess(req, 'lessons', req.body.lessonid, true);
    const { service } = req.provider;
    const schedule = validateSlots(req.body, item.data, root.data.students);
    const prior = await readPrivate(service, 'schedules', item.id);
    requireValue(!prior || prior.revision === req.body._revision,
        409, 'Bookings have changed. Reload the exam.');
    const saved = await replace(service, 'schedules', prior || { id: item.id, revision: 0 }, {
        ...schedule, classid: root.id, _id: prior?.data._id || objectId(), editedAt: Date.now(),
    });
    if (item.data.schedule !== saved.data._id || !item.data.scheduled) {
        await amend(service, 'lessons', item.id, data => ({
            ...data, scheduled: true, schedule: saved.data._id, editedAt: Date.now(),
        }));
    }
    return { data: visibleSchedule(saved, req.user.userinfo_id, true) };
}));

router.post('/update', endpoint(async req => {
    const { item, teacher } = await itemAccess(req, 'lessons', req.body.lessonid);
    const me = req.user.userinfo_id;
    requireValue(!teacher && item.data.isExam && item.data.scheduled, 403);
    const day = z.iso.datetime().nullable().parse(req.body.day);
    const previous = z.iso.datetime().optional().parse(req.body.previousDay);
    requireValue(day || previous);
    const record = await amend(req.provider.service, 'schedules', item.id, data => {
        requireValue(!data.archived && !data.lock && !data.exclude.includes(me), 403, 'Booking is closed.');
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
        return { ...data, editedAt: Date.now(), dates };
    });
    return { data: visibleSchedule(record, me, false) };
}));

router.post('/delete', endpoint(async req => {
    const { item } = await itemAccess(req, 'lessons', req.body.lessonid, true);
    const { service } = req.provider;
    const current = await get(service, 'schedules', item.id);
    requireValue(current.revision === req.body._revision, 409);
    await replace(service, 'schedules', current, { ...current.data, archived: true });
    await amend(service, 'lessons', item.id, data => ({ ...data, scheduled: false, schedule: null, editedAt: Date.now() }));
}));

module.exports = { router, validateSlots, visibleSchedule };
