// SPDX-License-Identifier: AGPL-3.0-only
const { z } = require('zod');
const { all, text } = require('./records');

function eventFields(input) {
    return {
        title: text(input?.title, 120),
        date: z.iso.datetime().parse(input?.date),
        location: text(input?.location, 150, true),
    };
}

// The calendar and the school timeline read the same record. Keep the
// publication receipt, owner and storage identifiers out of the calendar.
function calendarEntry({ id, data, revision }) {
    const { title, date, location, description, archived } = data;
    return { id, title, date, location, description, archived, _revision: revision };
}

async function visibleEvents(service, schoolId) {
    const records = await all(service, 'events-' + schoolId);
    return records.filter(({ data }) => !data.archived && !data.preparing);
}

module.exports = { eventFields, calendarEntry, visibleEvents };
