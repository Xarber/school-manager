// SPDX-License-Identifier: AGPL-3.0-only

function resourceUploads() {
    // Older self-hosted deployments used the general switch for both APIs.
    // The managed library can now be enabled without opening legacy uploads.
    return (process.env.RESOURCE_UPLOADS ?? process.env.ALLOW_UPLOADS) === 'true';
}

const receiving = new Set();

// Both multipart routes hold bytes until the service confirms the transfer.
// Reserve memory before parsing, with one shared limit per server process.
function admit(req, res, maxBytes) {
    const owner = req.provider?.principal?.id;
    if (!owner || req.user?.parent || !maxBytes) {
        res.status(403).json({ code: 'UPLOADS_DISABLED', error: 'Sharing attachments is disabled.' });
        return false;
    }
    if (Number(req.headers['content-length']) > maxBytes + 65_536) {
        res.status(413).json({ code: 'MEDIA_SIZE', error: 'These attachments exceed the upload limit.' });
        return false;
    }
    if (receiving.has(owner) || receiving.size >= 3) {
        res.set('Retry-After', '5');
        res.status(429).json({ error: 'Please retry later.' });
        return false;
    }
    receiving.add(owner);
    res.once('close', () => receiving.delete(owner));
    return true;
}

module.exports = { admit, resourceUploads };
