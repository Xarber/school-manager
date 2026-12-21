const express = require('express');
const multer = require('multer');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { membership } = require('../classAccess');
const router = express.Router();
const limit = Math.min(Math.max(Number(process.env.UPLOAD_LIMIT) || 10, 1), 25) * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: limit } });

async function member(req, classid, teacherOnly = false) {
    const access = await membership(req, classid, teacherOnly).catch(() => null);
    return access?.root.data;
}

async function storage(req) {
    return req.provider.service.files ? req.provider.service : (await import('@xcenter-id/server')).createServiceClient();
}

function collection(classid) {
    return 'resources-' + classid;
}

function resourceFields(req) {
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
    if (!title || title.length > 100 || description.length > 4000) throw new Error('Invalid title or description');
    return { title, description };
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

router.post('/list', async (req, res) => {
    try {
        const cls = await member(req, req.body.classid);
        if (!cls) return res.sendStatus(403);
        const { records } = await storage(req);
        const page = await records.list(collection(cls._id), {
            ...(typeof req.body.cursor === 'string' ? { cursor: req.body.cursor } : {}),
        });
        const resources = page.records.map(item => {
            const { fileId, ...data } = item.data;
            return { id: item.id, ...data, revision: item.revision };
        });
        res.json({ success: true, resources, nextCursor: page.nextCursor });
    } catch {
        res.status(503).json({ error: 'Unable to load resources.' });
    }
});

router.post('/link', async (req, res) => {
    try {
        if (!await member(req, req.body.classid, true)) return res.sendStatus(403);
        const data = resourceFields(req);
        const url = new URL(req.body.url);
        if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return res.sendStatus(400);
        const { records } = await storage(req);
        await records.put(collection(req.body.classid), crypto.randomUUID(), {
            public: false, data: { ...data, type: 'link', url: url.href, addedAt: new Date().toISOString() },
        }, { revision: 0 });
        res.json({ success: true });
    } catch {
        res.status(400).json({ error: 'The resource could not be saved. Enter a valid web link.' });
    }
});

router.post('/file', upload.single('file'), async (req, res) => {
    try {
        if (process.env.ALLOW_UPLOADS !== 'true' || !await member(req, req.body.classid, true)) return res.sendStatus(403);
        const data = resourceFields(req);
        const file = req.file;
        const mimetype = file && fileType(file.buffer);
        if (!mimetype || !file.size) return res.status(400).json({ error: 'Choose a PDF, PNG, or JPEG.' });
        const { files, records } = await storage(req);
        const name = safeName(file.originalname);
        const result = await files.uploadChunks({ name, size: file.size },
            (offset, length) => file.buffer.subarray(offset, offset + length).toString('base64'));
        try {
            await records.put(collection(req.body.classid), crypto.randomUUID(), {
                public: false, data: { ...data, type: 'file', fileId: result.id, name,
                    mimetype, size: file.size, addedAt: new Date().toISOString() },
            }, { revision: 0 });
        } catch (error) {
            await files.delete(result.id).catch(() => {});
            throw error;
        }
        res.json({ success: true });
    } catch {
        res.status(503).json({ error: 'Unable to upload the file.' });
    }
});

router.get('/:classid/:id/download', async (req, res) => {
    try {
        if (!await member(req, req.params.classid)) return res.sendStatus(403);
        const { records, files } = await storage(req);
        const resource = await records.get(collection(req.params.classid), req.params.id);
        if (resource.data.type !== 'file') return res.sendStatus(404);
        const file = await files.download(resource.data.fileId);
        if (!file.ok || !file.body) return res.sendStatus(404);
        res.set('Cache-Control', 'private, no-store');
        res.set('Content-Type', resource.data.mimetype);
        res.attachment(safeName(resource.data.name));
        Readable.fromWeb(file.body).on('error', () => res.destroy()).pipe(res);
    } catch {
        if (!res.headersSent) res.sendStatus(404);
    }
});

router.post('/delete', async (req, res) => {
    try {
        if (!await member(req, req.body.classid, true)) return res.sendStatus(403);
        const { records, files } = await storage(req);
        const resource = await records.get(collection(req.body.classid), req.body.id);
        if (req.body.revision !== resource.revision) return res.sendStatus(409);
        await records.delete(collection(req.body.classid), resource.id, { revision: resource.revision });
        if (resource.data.type === 'file') await files.delete(resource.data.fileId);
        res.json({ success: true });
    } catch {
        res.status(503).json({ error: 'Unable to delete the resource.' });
    }
});

router.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) return res.status(400).json({ error: 'File exceeds the allowed upload limit.' });
    next(error);
});

module.exports = { router, fileType };
