const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { create, replace, requireValue, RequestError } = require('./records');
const { readPrivate } = require('./privateData');
const { hash } = require('./xcenter');

const uploads = 'resource-uploads';

function safeName(name) {
    return String(name || 'document').replace(/[\\/"\r\n]/g, '_').slice(0, 120);
}

function fileType(bytes) {
    if (bytes.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
    if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
    if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
    return null;
}

// Preserve the older app's MP4 format without expanding the document picker.
function oldFileType(bytes) {
    return bytes.length > 12 && bytes.subarray(4, 8).toString() === 'ftyp' ? 'video/mp4' : fileType(bytes);
}

async function fileStore(service) {
    return service.files || (await import('@xcenter-id/server')).createServiceClient().files;
}

async function checkpoint(service, files, id, file, sha256) {
    const pending = await readPrivate(service, uploads, id);
    if (pending) {
        requireValue(pending.data.sha256 === sha256, 409, 'Choose the original file to resume.');
        return pending;
    }
    const started = await files.transfers.start(file);
    try {
        return await create(service, uploads, id, {
            transfer: started.id, sha256, expiresAt: Date.now() + 24 * 3600_000,
        });
    } catch (error) {
        // The write may have succeeded before we lost the connection. Never
        // cancel an upload that the authoritative checkpoint still references.
        const current = await readPrivate(service, uploads, id);
        if (current?.data.transfer === started.id) return current;
        await files.transfers.cancel(started.id).catch(() => {});
        throw error;
    }
}

async function publishFile(service, collection, id, bytes, fields, authorize) {
    const files = await fileStore(service);
    const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
    const file = { name: safeName(fields.name), size: bytes.length };
    const previous = await readPrivate(service, collection, id);
    if (previous) {
        requireValue(!previous.data.removing && previous.data.sha256 === sha256, 409, 'The original upload changed.');
        return previous;
    }

    const pending = await checkpoint(service, files, hash(collection + ':' + id), file, sha256);
    const clear = () => service.records.delete(uploads, pending.id, { revision: pending.revision }).catch(() => {});
    let uploaded;
    try {
        uploaded = await files.uploadChunks(file,
            (offset, length) => bytes.subarray(offset, offset + length).toString('base64'),
            { id: pending.data.transfer });
    } catch (error) {
        if ([404, 410].includes(error.status)) {
            await clear();
            throw new RequestError(409, 'Upload expired. Retry to start a new transfer.');
        }
        throw error;
    }

    try {
        // The SDK completion receipt can contain just an ID. Verify the
        // independently stored length and digest before publishing the pointer.
        const metadata = await files.get(uploaded.id);
        requireValue(metadata.id === uploaded.id && metadata.size === bytes.length
            && metadata.sha256 === sha256, 409, 'File verification failed.');
        if (authorize) await authorize();
        const saved = await create(service, collection, id, {
            ...fields, ...file, type: 'file', sha256, fileId: uploaded.id,
        });
        await clear();
        return saved;
    } catch (error) {
        const saved = await readPrivate(service, collection, id);
        if (saved?.data.fileId === uploaded.id && saved.data.sha256 === sha256) {
            await clear();
            return saved;
        }
        if (error instanceof RequestError || saved) {
            // Clean up only unreferenced bytes from this failed publication.
            if (saved?.data.fileId !== uploaded.id) await files.delete(uploaded.id);
            await clear();
        }
        throw error;
    }
}

async function sendFile(service, resource, res) {
    requireValue(resource.data.type === 'file' && !resource.data.removing, 404);
    const file = await (await fileStore(service)).download(resource.data.fileId);
    requireValue(file.ok && file.body, 404);
    res.set('Cache-Control', 'private, no-store');
    res.set('Content-Type', resource.data.mimetype);
    res.set('Content-Security-Policy', "default-src 'none'; sandbox");
    res.attachment(safeName(resource.data.name));
    await pipeline(Readable.fromWeb(file.body), res);
}

async function removeResource(service, collection, resource, revision, keepReceipt = false) {
    const expected = resource.data.removing ? resource.data.previousRevision : resource.revision;
    requireValue(revision === expected, 409, 'This resource changed. Reload before removing it.');
    if (resource.data.type === 'file') {
        // Keep the pointer for an idempotent retry if storage is interrupted.
        if (!resource.data.removing) resource = await replace(service, collection, resource, {
            ...resource.data, removing: true, previousRevision: resource.revision,
        });
        const files = await fileStore(service);
        await files.delete(resource.data.fileId).catch(error => {
            if (error.status !== 404) throw error;
        });
    }
    if (keepReceipt) {
        if (!resource.data.retired) await replace(service, collection, resource, {
            removing: true, retired: true, previousRevision: expected,
        });
        return;
    }
    await service.records.delete(collection, resource.id, { revision: resource.revision });
}

module.exports = { fileType, oldFileType, safeName, fileStore, publishFile, sendFile, removeResource };
