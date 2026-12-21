const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { Class } = require('./models/Class');
const { UserInfo } = require('./models/User');
const { Lesson } = require('./models/Lesson');
const { Homework } = require('./models/Homework');
const { Grade } = require('./models/Grade');
const { Subject } = require('./models/Subject');
const { Material } = require('./models/Material');
const { File } = require('./models/File');
const { Invitation } = require('./models/Invitation');
const { Comunication } = require('./models/Comunication');
const { ComunicationResponse } = require('./models/ComunicationResponse');
const { ScheduledLesson } = require('./models/Scheduled');
const { ensure, requireValue } = require('./records');
const { readPrivate } = require('./privateData');

const json = value => JSON.parse(JSON.stringify(value));
async function byIds(Model, ids) {
    if (!ids?.length) return [];
    return json(await Model.find({ _id: { $in: ids } }).lean());
}

// Import into stable, private service records. Publish the class root only
// after its dependencies exist. Retrying never overwrites newer versions.
async function importFile(service, cls, file, directory) {
    const collection = 'resources-' + cls._id;
    if (await readPrivate(service, collection, file._id)) return;
    requireValue(/^[a-f0-9]{24}$/.test(file._id), 409, 'Invalid legacy file reference.');
    const bytes = await fs.readFile(path.join(directory, file._id));
    requireValue(bytes.length === file.size, 409, 'Legacy file size differs from the original.');
    const digest = crypto.createHash('sha256').update(bytes).digest('hex');
    const files = service.files || (await import('@xcenter-id/server')).createServiceClient().files;
    const saved = await files.uploadChunks({ name: file.name, size: bytes.length },
        (offset, length) => bytes.subarray(offset, offset + length).toString('base64'));
    requireValue(!saved.sha256 || saved.sha256 === digest, 409, 'File verification failed.');
    const result = await ensure(service, collection, file._id, () => ({
        title: file.name, type: 'file', name: file.name, size: bytes.length, fileId: saved.id,
        mimetype: file.mimetype, sha256: digest, addedAt: file.addedAt, migrated: true,
    }));
    // A competing import may have registered the same file first.
    if (result.data.fileId !== saved.id) await files.delete(saved.id);
}

async function importClass(service, cls, directory = path.join(__dirname, 'files')) {
    if (await readPrivate(service, 'classes', cls._id)) return;
    const classid = cls._id;
    const members = await byIds(UserInfo, [...cls.teachers, ...cls.students]);
    for (const { _id, name, surname } of members) {
        await ensure(service, 'members', _id, () => ({ name, surname }));
    }
    const materialIds = new Set(cls.material);
    const subjects = await byIds(Subject, cls.subjects);
    for (const parent of [cls, ...subjects]) {
        const subjectid = parent === cls ? null : parent._id;
        for (const id of parent.material || []) materialIds.add(id);
        for (const lesson of await byIds(Lesson, parent.lessons)) {
            for (const id of lesson.material || []) materialIds.add(id);
            if (lesson.schedule) {
                const [schedule] = await byIds(ScheduledLesson, [lesson.schedule]);
                if (schedule) await ensure(service, 'schedules', lesson._id, () => ({ ...schedule, classid }));
            }
            await ensure(service, 'lessons', lesson._id, () => ({ ...lesson, classid, subjectid }));
        }
        for (const item of await byIds(Homework, parent.homework)) {
            for (const id of item.material || []) materialIds.add(id);
            await ensure(service, 'homework', item._id, () => ({ ...item, classid, subjectid }));
        }
        if (subjectid) await ensure(service, 'subjects', subjectid, () => ({ ...parent, classid }));
    }
    for (const post of await byIds(Comunication, cls.comunications)) {
        const responses = await byIds(ComunicationResponse, post.responses);
        for (const response of responses) {
            await ensure(service, 'responses-' + post._id, response.user, () => response);
        }
        await ensure(service, 'comunications', post._id, () => ({ ...post, classid, responses: [] }));
    }
    for (const grade of json(await Grade.find({ class: classid }).lean())) {
        await ensure(service, 'grades-' + classid, grade._id, () => grade);
    }
    for (const item of await byIds(Material, [...materialIds])) {
        await ensure(service, 'materials', item._id, () => ({ ...item, classid }));
        if (cls.material.includes(item._id) && item.type === 'link' && /^https?:\/\//i.test(item.url)) {
            await ensure(service, 'resources-' + classid, item._id, () => ({ ...item, migrated: true }));
        }
    }
    const files = await byIds(File, cls.files);
    requireValue(files.length === new Set(cls.files).size, 409, 'A legacy file needs recovery.');
    for (const file of files) await importFile(service, cls, file, directory);
    const invitations = await Invitation.find({ for: 'class', targetid: classid }).lean();
    for (const invitation of json(invitations)) {
        if (new Date(invitation.addedAt).getTime() + 2678400000 <= Date.now()) continue;
        await ensure(service, 'invitations', invitation.code, () => ({ ...invitation, reserved: [] }));
    }
    return ensure(service, 'classes', classid, () => ({ ...cls, migratedAt: Date.now() }));
}

async function importClasses(service, legacy) {
    const classes = json(await Class.find({
        $or: [{ teachers: legacy.info._id }, { students: legacy.info._id }],
    }).lean());
    for (const cls of classes) await importClass(service, cls);
    return classes.map(cls => cls._id);
}

module.exports = { importClass, importClasses, importFile };
