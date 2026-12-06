// Private records are addressed by the delegated user token, never a
// supplied owner ID or the service database key.
async function readPrivate(client, collection, id) {
    try {
        return await client.records.get(collection, id);
    } catch (error) {
        if (error.status === 404) return null;
        throw error;
    }
}

async function updatePrivate(client, collection, id, value, previous) {
    return client.records.put(collection, id, {
        public: false, data: value,
    }, { revision: previous?.revision ?? 0 });
}

async function preferences(client, legacy) {
    const previous = await readPrivate(client, 'preferences', 'settings');
    if (previous) return previous;
    // Import only this authenticated account's settings. Preserve the
    // original record for reconciliation until migration is verified.
    const data = JSON.parse(JSON.stringify(legacy));
    try {
        await updatePrivate(client, 'preferences', 'settings', data, null);
    } catch (error) {
        if (error.status !== 409 && error.status !== 412) throw error;
    }
    return readPrivate(client, 'preferences', 'settings');
}

module.exports = { readPrivate, updatePrivate, preferences };
