// SPDX-License-Identifier: AGPL-3.0-only
const { itemAccess, membership, children, present } = require('./classAccess');
const { requireValue, RequestError, ensure } = require('./records');

function webAddress(value) {
    if (typeof value !== 'string' || !/^https?:\/\//i.test(value) || !URL.canParse(value)) return false;
    const url = new URL(value);
    return !url.username && !url.password;
}

// Only the class and its active subjects can publish a link. Attachments
// on homework, targeted lessons and private replies have separate audiences.
async function listMaterials(req) {
    const { classid, subjectid } = req.body;
    const { service } = req.provider;
    const parents = [];
    let teacher;
    if (subjectid) {
        const subject = await itemAccess(req, 'subjects', subjectid);
        requireValue(!classid || classid === subject.root.id, 404);
        parents.push(subject.item);
        teacher = subject.teacher;
    } else {
        const group = await membership(req, classid);
        const subjects = await children(service, group.root, 'subjects');
        parents.push(group.root, ...subjects.filter(row => !row.data.archived));
        teacher = group.teacher;
    }

    const materials = new Map();
    for (const parent of parents) {
        for (const item of await children(service, parent, 'materials')) {
            if (item.data.archived || !webAddress(item.data.url)) continue;
            materials.set(item.id, await present(req, item, 'materials', teacher));
        }
    }
    return [...materials.values()];
}

// Keep one record for edits and deletion. A library page contains a pointer
// to the material, including for links imported as snapshots by older servers.
async function indexMaterial(service, item) {
    const collection = 'resources-' + item.data.classid;
    const entry = await ensure(service, collection, item.id, () => ({ type: 'link', material: true }));
    requireValue(indexedMaterial(entry), 409);
}

function indexedMaterial(entry) {
    return entry.data.type === 'link' && (entry.data.material === true || entry.data.migrated === true);
}

async function libraryMaterial(req, id) {
    try {
        const { item } = await itemAccess(req, 'materials', id);
        const { title, description, type, url, subjectid, addedAt } = item.data;
        if (type !== 'link' || !webAddress(url)) return null;
        return { id, revision: item.revision, title, description, type, url, subjectid, addedAt, recoverable: true };
    } catch (error) {
        // A missing, detached or archived material can still have an index
        // entry. Keep it for restore and never fall back to an old URL.
        if (error instanceof RequestError && [403, 404].includes(error.status)) return null;
        throw error;
    }
}

module.exports = { webAddress, listMaterials, indexMaterial, indexedMaterial, libraryMaterial };
