const express = require('express');
const multer = require('multer');
const crypto = require('node:crypto');
const { membership, itemAccess, setArchived } = require('../classAccess');
const { webAddress, indexedMaterial, libraryMaterial } = require('../materialLinks');
const { schoolAccess } = require('../schoolAccess');
const { requireValue, text, endpoint, ensure, get } = require('../records');
const { limit: rateLimit } = require('../middleware/limits');
const { documentText } = require('../pdfText');
const { fileStore, fileType, publishFile, sendFile, removeResource } = require('../resourceFiles');
const { hash } = require('../xcenter');
const { admit, resourceUploads } = require('../uploadPolicy');
const { describeFiles } = require('../chatUploads');

const router = express.Router();
const limit = Math.min(Math.max(Number(process.env.UPLOAD_LIMIT) || 10, 1), 25) * 1024 * 1024;
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { files: 1, fileSize: limit + 1, fields: 7, fieldSize: 16_384, parts: 9, fieldNameSize: 80 },
}).single('file');

function receive(req, res, next) {
    if (!admit(req, res, resourceUploads() ? limit : 0)) return;
    if (!req.is('multipart/form-data')) return res.status(400).json({ error: 'Choose a file.' });
    upload(req, res, error => {
        if (error || req.file?.size > limit) {
            return res.status(413).json({ code: 'MEDIA_SIZE', error: 'Check the file and upload limit.' });
        }
        return next();
    });
}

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

function resourceId(req, collection) {
    const key = req.body._mutation;
    if (key === undefined) return crypto.randomUUID();
    requireValue(typeof key === 'string' && /^[a-f0-9-]{36}$/i.test(key));
    return hash([collection, req.provider.principal.id, key].join(':'));
}

function resourceFields(req) {
    const category = req.body.category || 'document';
    requireValue(['document', 'form'].includes(category));
    return { title: text(req.body.title, 100), description: text(req.body.description, 4000, true), category };
}

router.post('/list', endpoint(async req => {
    const collection = await scope(req, req.body);
    const { service } = req.provider;
    const { cursor, resourceId } = req.body;
    // Search deep links still need the same membership and visibility
    // checks as a full page, including for links moved to Deleted items.
    const page = resourceId === undefined
        ? await service.records.list(collection, typeof cursor === 'string' ? { cursor } : {})
        : { records: [await get(service, collection, resourceId)] };
    const resources = [];
    const resolve = item => {
        if (item.data.removing) return null;
        if (req.body.classid && indexedMaterial(item)) return libraryMaterial(req, item.id);
        const { fileId, ...data } = item.data;
        return { ...data, id: item.id, revision: item.revision };
    };
    for (let start = 0; start < page.records.length; start += 8) {
        const batch = await Promise.all(page.records.slice(start, start + 8).map(resolve));
        resources.push(...batch.filter(Boolean));
    }
    if (resourceId !== undefined) requireValue(resources.length === 1, 404);
    if (req.body.summary === true) {
        const summaries = resources.map(({ id, title, description, subjectid, addedAt }) =>
            ({ id, title, description, subjectid, addedAt }));
        return { resources: summaries, nextCursor: page.nextCursor };
    }
    return { resources, nextCursor: page.nextCursor, maxBytes: resourceUploads() ? limit : 0, classMaterials: !!req.body.classid };
}));

router.post('/link', endpoint(async req => {
    const collection = await scope(req, req.body, true);
    const data = resourceFields(req);
    const link = text(req.body.url, 2048);
    requireValue(webAddress(link));
    const url = new URL(link);
    const id = resourceId(req, collection);
    const linkRecord = await ensure(req.provider.service, collection, id, () => ({
        ...data, type: 'link', url: url.href, addedAt: new Date().toISOString(),
    }));
    requireValue(linkRecord.data.url === url.href && linkRecord.data.title === data.title &&
        linkRecord.data.description === data.description && linkRecord.data.category === data.category, 409);
    return { id };
}));

router.post('/file', rateLimit(12, 60_000, req => req.provider?.principal?.id || req.ip), receive, endpoint(async req => {
    const collection = await scope(req, req.body, true);
    const data = resourceFields(req);
    const file = req.file;
    const mimetype = file && fileType(file.buffer);
    requireValue(mimetype && file.size, 400, 'Choose a PDF, PNG, or JPEG.', 'MEDIA_TYPE');
    const [description] = await describeFiles([file]);
    requireValue(description.mimetype === mimetype, 400, 'Check the document extension.', 'MEDIA_TYPE');
    const id = resourceId(req, collection);
    const saved = await publishFile(req.provider.service, collection, id, file.buffer, {
        ...data, name: description.name, mimetype, addedAt: new Date().toISOString(),
    }, () => scope(req, req.body, true));
    requireValue(saved.data.title === data.title && saved.data.category === data.category &&
        saved.data.description === data.description && saved.data.name === description.name, 409);
    return { id };
}));

router.post('/text', rateLimit(6, 60_000, req => req.provider?.principal?.id || req.ip), endpoint(async req => {
    const collection = await scope(req, req.body);
    const resource = await get(req.provider.service, collection, req.body.id);
    requireValue(!resource.data.removing, 404);
    requireValue(resource.revision === req.body.revision, 409);
    return documentText(await fileStore(req.provider.service), resource, limit);
}));

const download = endpoint(async (req, res) => {
    const collection = await scope(req, req.params);
    const resource = await get(req.provider.service, collection, req.params.id);
    await sendFile(req.provider.service, resource, res);
});
router.get('/:classid/:id/download', download);
router.get('/school/:schoolId/:id/download', download);

router.post('/delete', endpoint(async req => {
    const collection = await scope(req, req.body, true);
    const { service } = req.provider;
    const resource = await get(service, collection, req.body.id);
    if (req.body.classid && indexedMaterial(resource)) {
        const { item } = await itemAccess(req, 'materials', resource.id, true);
        requireValue(item.revision === req.body.revision, 409);
        await setArchived(service, 'materials', item, true);
        return;
    }
    // Keep an empty receipt for publisher-scoped retry IDs. An offline
    // retry must not revive a document deleted after a lost response.
    const keepReceipt = /^[a-f0-9]{64}$/.test(resource.id) && !resource.data.migrated;
    await removeResource(service, collection, resource, req.body.revision, keepReceipt);
}));

module.exports = { router, fileType };
