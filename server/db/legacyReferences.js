// The original clients expect nested objects. Resolve only the IDs in an
// authorised parent, with a fixed projection for anyone else's profile.
const { UserInfo } = require('./models/User');
const { memberFields } = require('./legacyMigration');

async function byId(model, ids, { fields, where = {} } = {}) {
    if (!ids.length) return new Map();
    const rows = await model.find({ ...where, _id: { $in: ids } }, fields).lean();
    return new Map(rows.map(row => [String(row._id), row]));
}

function members(ids) {
    return byId(UserInfo, ids, { fields: memberFields });
}

// Mongo does not guarantee $in order. Skip missing links as the old client did.
function inOrder(ids, rows) {
    return ids.map(id => rows.get(String(id))).filter(Boolean);
}

module.exports = { byId, members, inOrder };
