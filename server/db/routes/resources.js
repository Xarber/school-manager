const express = require('express');
const multer = require('multer');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { membership } = require('../classAccess');
const { schoolAccess } = require('../schoolAccess');
const { requireValue, text, endpoint, create, get, replace } = require('../records');
const { limit: rateLimit } = require('../middleware/limits');
const { documentText } = require('../pdfText');
const router = express.Router();
const limit = Math.min(Math.max(Number(process.env.UPLOAD_LIMIT) || 10, 1), 25) * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: limit } });

async function scope(req, input, edit = false) {
    requireValue(Boolean(input.schoolId) !== Boolean(input.classid));
    if (input.schoolId) {
        const { school } = await schoolAccess(req, input.schoolId);
        if (edit) requireValue(school.data.administrators.includes(req.provider.principal.id), 403);
        return 'documents-' + school.id;
    }
    const { root } = await membership(req, input.classid, edit);
    return 'resources-' + root.id;
}

async function fileStore(req) {
    return req.provider.service.files || (await import('@xcenter-id/server')).createServiceClient().files;
}

function resourceFields(req) {
    const category = req.body.category || 'document';
    requireValue(['document', 'form'].includes(category));
    return { title: text(req.body.title, 100), description: text(req.body.description, 4000, true), category };
}

function safeName(name) {
    return String(name || 'document').replace(/[\\/"\r\n]/g, '_').slice(0, 120);
}

function fileType(bytes) {
    if (bytes.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
    if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
    if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
    return null;
}

router.post('/list', endpoint(async req => {
    const collection = await scope(req, req.body);
    const page = await req.provider.service.records.list(collection, {
        ...(typeof req.body.cursor === 'string' ? { cursor: req.body.cursor } : {}),
    });
    const resources = page.records.filter(item => !item.data.removing).map(item => {
        const { fileId, ...data } = item.data;
        return { ...data, id: item.id, revision: item.revision };
    });
    return { resources, nextCursor: page.nextCursor, maxBytes: limit };
}));

router.post('/link', endpoint(async req => {
    const collection = await scope(req, req.body, true);
    const data = resourceFields(req);
    const link = text(req.body.url, 2048);
    requireValue(URL.canParse(link));
    const url = new URL(link);
    requireValue(['https:', 'http:'].includes(url.protocol) && !url.username && !url.password);
    const id = crypto.randomUUID();
    await create(req.provider.service, collection, id, {
        ...data, type: 'link', url: url.href, addedAt: new Date().toISOString(),
    });
    return { id };
}));

router.post('/file', upload.single('file'), endpoint(async req => {
    requireValue(process.env.ALLOW_UPLOADS === 'true', 403, 'File uploads are disabled on this server.');
    const collection = await scope(req, req.body, true);
    const data = resourceFields(req);
    const file = req.file;
    const mimetype = file && fileType(file.buffer);
    requireValue(mimetype && file.size, 400, 'Choose a PDF, PNG, or JPEG.');
    const files = await fileStore(req);
    const name = safeName(file.originalname);
    const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
    const result = await files.uploadChunks({ name, size: file.size },
        (offset, length) => file.buffer.subarray(offset, offset + length).toString('base64'));
    const id = crypto.randomUUID();
    try {
        requireValue(!result.sha256 || result.sha256 === sha256, 409, 'File verification failed.');
        await create(req.provider.service, collection, id, {
            ...data, type: 'file', fileId: result.id, name, sha256, mimetype, size: file.size,
            addedAt: new Date().toISOString(),
        });
    } catch (error) {
        // An interrupted record write may have succeeded. Confirm absence
        // before removing bytes, so a retry never leaves a broken document.
        const existing = await req.provider.service.records.get(collection, id).catch(failure => {
            if (failure.status !== 404) throw failure;
            return null;
        });
        if (existing?.data.fileId !== result.id) {
            await files.delete(result.id).catch(() => {});
            throw error;
        }
    }
    return { id };
}));

router.post('/text', rateLimit(6, 60_000, req => req.provider?.principal?.id || req.ip), endpoint(async req => {
    const collection = await scope(req, req.body);
    const resource = await get(req.provider.service, collection, req.body.id);
    requireValue(resource.revision === req.body.revision, 409);
    return documentText(await fileStore(req), resource, limit);
}));

const download = endpoint(async (req, res) => {
    const collection = await scope(req, req.params);
    const resource = await get(req.provider.service, collection, req.params.id);
    requireValue(resource.data.type === 'file' && !resource.data.removing, 404);
    const file = await (await fileStore(req)).download(resource.data.fileId);
    requireValue(file.ok && file.body, 404);
    res.set('Cache-Control', 'private, no-store');
    res.set('Content-Type', resource.data.mimetype);
    res.set('Content-Security-Policy', "default-src 'none'; sandbox");
    res.attachment(safeName(resource.data.name));
    const { pipeline } = require('node:stream/promises');
    await pipeline(Readable.fromWeb(file.body), res);
});
router.get('/:classid/:id/download', download);
router.get('/school/:schoolId/:id/download', download);

router.post('/delete', endpoint(async req => {
    const collection = await scope(req, req.body, true);
    const { service } = req.provider;
    let resource = await get(service, collection, req.body.id);
    const revision = resource.data.removing ? resource.data.previousRevision : resource.revision;
    requireValue(req.body.revision === revision, 409, 'This resource changed. Reload before removing it.');
    if (resource.data.type === 'file') {
        // Keep the pointer for an idempotent retry if storage is interrupted.
        if (!resource.data.removing) resource = await replace(service, collection, resource, {
            ...resource.data, removing: true, previousRevision: resource.revision,
        });
        const files = await fileStore(req);
        await files.delete(resource.data.fileId).catch(error => {
            if (error.status !== 404) throw error;
        });
    }
    await service.records.delete(collection, resource.id, { revision: resource.revision });
}));

router.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) return res.status(400).json({ error: 'File exceeds the allowed upload limit.' });
    next(error);
});

module.exports = { router, fileType };
