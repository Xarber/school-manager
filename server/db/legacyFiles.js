// SPDX-License-Identifier: AGPL-3.0-only
// The previous client uses Mongo IDs. While it is still served, keep those
// references but place new attachments in the same store as migrated classes.
const { Account } = require('./models/Account');
const { Class } = require('./models/Class');
const { File } = require('./models/File');
const { readPrivate } = require('./privateData');
const { requireValue, amend, get } = require('./records');
const { publishFile, sendFile, removeResource, oldFileType } = require('./resourceFiles');

async function checkSourceFiles() {
    // This rollout is only for a populated legacy service. A wrong database
    // name would otherwise make an empty source look like a safe transition.
    if (!await Account.exists({})) throw new Error('Legacy account source unavailable.');
    if (await File.exists({ $or: [{ xcenter: { $ne: true } }, { sha256: { $exists: false } }] })) {
        throw new Error('Review the original uploads before replacing this server.');
    }
    const missing = await Class.aggregate([
        { $match: { 'files.0': { $exists: true } } },
        { $project: { files: 1 } },
        { $lookup: { from: File.collection.name, localField: 'files', foreignField: '_id', as: 'found' } },
        { $match: { $expr: { $not: [{ $setIsSubset: ['$files', '$found._id'] }] } } },
        { $limit: 1 },
        { $project: { _id: 1 } },
    ]);
    if (missing.length) throw new Error('Review the original file references before replacing this server.');
}

function verifyFile(record, doc) {
    const data = record?.data;
    requireValue(data?.type === 'file' && data.migrated && data.fileId && data.size === doc.size
        && data.mimetype === doc.mimetype && data.sha256 && (!doc.xcenter || doc.sha256 === data.sha256),
    409, 'Review this attachment before continuing.');
}

async function storage(req) {
    const identity = req.app.locals.identity;
    return { records: await identity.serviceRecords(), files: await identity.serviceFiles?.() };
}

async function movedFileGroup(req, classid) {
    const service = await storage(req);
    const { movedClass } = require('./legacyClassroom');
    const root = await movedClass(service, classid, req.user.userinfo_id);
    if (!root) return null;
    requireValue(root.data.migratedAt && !root.data.archived, 403);
    return { ...root.data, id: classid, service };
}

async function liveAttachment(group, id, res) {
    const collection = 'resources-' + group.id;
    requireValue(group.files?.includes(id), 403);
    const record = await get(group.service, collection, id);
    requireValue(record.data.type === 'file' && record.data.migrated, 404);
    await sendFile(group.service, record, res);
}

async function removeLiveAttachment(req, group, id) {
    const collection = 'resources-' + group.id;
    requireValue(group.files?.includes(id), 403);
    const record = await readPrivate(group.service, collection, id);
    if (record) {
        requireValue(record.data.type === 'file' && record.data.migrated, 404);
        const revision = record.data.removing ? record.data.previousRevision : record.revision;
        await removeResource(group.service, collection, record, revision);
    }
    await amend(group.service, 'classes', group.id, cls => {
        requireValue(!cls.archived && cls.teachers.includes(req.user.userinfo_id), 403);
        return { ...cls, files: cls.files.filter(file => file !== id) };
    });
}

async function saveAttachment(req, group, doc) {
    const bytes = req.file.buffer;
    requireValue(bytes.length && oldFileType(bytes) === doc.mimetype, 400, 'Check the file format.');
    const service = group.service || await storage(req);
    const collection = 'resources-' + group.id;
    const owner = { _id: group._id, teachers: doc.author };
    const authorized = cls => !cls.archived && cls.teachers.includes(req.user.userinfo_id);
    const saved = await publishFile(service, collection, doc.id, bytes, {
        name: doc.name, title: doc.name, mimetype: doc.mimetype, addedAt: doc.addedAt, migrated: true,
    }, async () => {
        if (group.service) requireValue(authorized((await get(service, 'classes', group.id)).data), 403);
        else requireValue(await Class.exists(owner), 403);
    });

    if (group.service) {
        await amend(service, 'classes', group.id, cls => {
            requireValue(authorized(cls), 403);
            return { ...cls, files: [...new Set([...(cls.files || []), doc.id])] };
        });
        return;
    }
    doc.xcenter = true;
    doc.sha256 = saved.data.sha256;
    await doc.save();
    // An ambiguous database failure must never delete an acknowledged file.
    // Clean up this new upload only if the class definitely refused the link.
    const link = await Class.updateOne(owner, { $addToSet: { files: doc._id } });
    if (!link.matchedCount) {
        await removeResource(service, collection, saved, saved.revision);
        await File.deleteOne({ _id: doc._id });
        requireValue(false, 403);
    }
}

async function loadAttachment(req, group, doc) {
    const service = await storage(req);
    const collection = 'resources-' + group.id;
    const record = await readPrivate(service, collection, doc.id);
    if (record) verifyFile(record, doc);
    return { service, collection, record };
}

async function downloadAttachment(req, group, doc, res) {
    const { service, record } = await loadAttachment(req, group, doc);
    requireValue(record, 404);
    await sendFile(service, record, res);
}

async function deleteAttachment(req, group, doc) {
    const { service, collection, record } = await loadAttachment(req, group, doc);
    if (!record) return; // A prior delete lost its receipt.
    const revision = record.data.removing ? record.data.previousRevision : record.revision;
    await removeResource(service, collection, record, revision);
}

module.exports = {
    checkSourceFiles, verifyFile, saveAttachment, downloadAttachment, deleteAttachment,
    movedFileGroup, liveAttachment, removeLiveAttachment,
};
