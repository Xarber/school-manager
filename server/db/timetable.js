// SPDX-License-Identifier: AGPL-3.0-only
const { z } = require('zod');
const { requireValue } = require('./records');

const minute = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const day = z.number().int().min(0).max(6);
const period = z.object({
    startTime: minute, endTime: minute,
    days: z.array(day).nonempty().max(7),
}).strict();

// Standard periods describe a teacher's blank timetable. They carry no
// subject IDs and can never move an existing lesson or exam reservation.
function standardPeriods(value) {
    const rows = z.array(period).max(7 * 40).parse(value);
    const ends = new Map();
    const counts = new Map();
    const seen = new Set();

    rows.sort((a, b) => a.startTime.localeCompare(b.startTime) || a.endTime.localeCompare(b.endTime));
    for (const { startTime, endTime, days } of rows) {
        const key = startTime + '-' + endTime;
        requireValue(startTime < endTime && !seen.has(key));
        seen.add(key);
        for (const weekday of days) {
            requireValue(startTime >= (ends.get(weekday) || ''), 400, 'Standard periods overlap.');
            ends.set(weekday, endTime);
            const count = (counts.get(weekday) || 0) + 1;
            requireValue(count <= 40);
            counts.set(weekday, count);
        }
    }
    return rows;
}

module.exports = { standardPeriods };
