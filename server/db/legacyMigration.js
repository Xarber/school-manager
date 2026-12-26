// Legacy accounts remain readable during linking. The class directory
// never needs a member's email address or family contacts.
const memberFields = '_id name surname role';
// The Mongo-backed read routes use object IDs as selectors. Reject
// malformed values before a query reaches Mongoose.
function validLegacyRead(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
    return Object.entries(body).every(([key, value]) => {
        if (!/^(?:user|class|subject|lesson|exam|material|comunication|homework|file|grade|target)id$/.test(key)) return true;
        return value == null || value === '' || (typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value));
    });
}

const migrationWindow = 10 * 60 * 1000;

function canStartLegacyLink(user, session, now = Date.now()) {
    if (!user || user.parent || !session || session.xcenter || session.revokedAt) return false;
    const verifiedAt = session.legacyProofAt?.getTime();
    return Number.isFinite(verifiedAt) && verifiedAt <= now && now - verifiedAt < migrationWindow;
}

module.exports = { canStartLegacyLink, migrationWindow, memberFields, validLegacyRead };
