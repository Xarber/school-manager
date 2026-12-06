const migrationWindow = 10 * 60 * 1000;

function canStartLegacyLink(user, session, now = Date.now()) {
    if (!user || user.parent || !session || session.xcenter || session.revokedAt) return false;
    const verifiedAt = session.legacyProofAt?.getTime();
    return Number.isFinite(verifiedAt) && verifiedAt <= now && now - verifiedAt < migrationWindow;
}

module.exports = { canStartLegacyLink, migrationWindow };
