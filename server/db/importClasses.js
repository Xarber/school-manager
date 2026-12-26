const fs = require('node:fs/promises');
const path = require('node:path');
const { publishFile, oldFileType } = require('./resourceFiles');
const { verifyFile } = require('./legacyFiles');
const { indexMaterial, webAddress } = require('./materialLinks');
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
const { ensure, amend, requireValue } = require('./records');
const { parallel, bridge } = require('./legacyRollout');
const { unresolvedStudents, checkRoster } = require('./legacyRoster');
const { readPrivate } = require('./privateData');

const json = value => JSON.parse(JSON.stringify(value));
async function byIds(Model, ids) {
    if (!ids?.length) return [];
    const records = json(await Model.find({ _id: { $in: ids } }).lean());
    requireValue(records.length === new Set(ids.map(String)).size, 409,
        'A linked ' + Model.modelName + ' record needs recovery. Retry after repairing the source.');
    return records;
}

// Import into stable, private service records. Publish the class root only
// after its dependencies exist. Retrying never overwrites newer versions.
async function importFile(service, cls, file, directory) {
    const collection = 'resources-' + cls._id;
    requireValue(/^[a-f0-9]{24}$/.test(file._id), 409, 'Invalid legacy file reference.');
    const saved = await readPrivate(service, collection, file._id);
    if (saved || file.xcenter) {
        verifyFile(saved, file);
        requireValue(!saved.data.removing, 409, 'Finish removing this file before importing the class.');
        return;
    }
    const source = path.join(directory, file._id);
    const stat = await fs.lstat(source).catch(() => null);
    requireValue(stat?.isFile() && stat.size === file.size && file.size > 0 && file.size <= 50 * 1024 * 1024,
        409, 'Recover the original class file and retry the import.');
    const bytes = await fs.readFile(source);
    requireValue(bytes.length === file.size, 409, 'Legacy file size differs from the original.');
    const mimetype = oldFileType(bytes);
    requireValue(mimetype && mimetype === file.mimetype, 409, 'Check the original file format before importing.');
    await publishFile(service, collection, file._id, bytes, {
        title: file.name, name: file.name, mimetype, addedAt: file.addedAt, migrated: true,
    });
}

async function importClass(service, cls, directory = path.join(__dirname, 'files')) {
    if (await readPrivate(service, 'classes', cls._id)) return;
    const classid = cls._id;
    const missing = bridge() ? await unresolvedStudents([cls], service) : [];
    const students = cls.students.filter(id => !missing.includes(String(id)));
    const members = await byIds(UserInfo, [...cls.teachers, ...students]);
    if (parallel()) {
        // An unfinished copy must never let a later edit diverge from a
        // child that was already staged. The root is published last.
        // Preserve the exact source references for recovery. Neither the
        // public roster nor any permission check reads the private marker.
        const marker = await ensure(service, 'legacy-classes', classid, () => ({
            startedAt: Date.now(), ...(missing.length && { unresolvedStudents: missing }),
        }));
        checkRoster(JSON.stringify(marker.data.unresolvedStudents || []) === JSON.stringify(missing));
        if (marker.data.published) {
            // Another request may have finished between the first read and
            // this one. An absent live record needs recovery, never a reset.
            const current = await readPrivate(service, 'classes', classid);
            requireValue(current, 503, 'This class needs recovery.');
            return current;
        }
    }
    for (const { _id, name, surname } of members) {
        await ensure(service, 'members', _id, () => ({ name, surname }));
    }
    const materialIds = new Set(cls.material);
    const materialParents = new Map();
    const subjects = await byIds(Subject, cls.subjects);
    for (const parent of [cls, ...subjects]) {
        const subjectid = parent === cls ? null : parent._id;
        for (const id of parent.material || []) {
            materialIds.add(id);
            if (subjectid) materialParents.set(id, subjectid);
        }
        for (const lesson of await byIds(Lesson, parent.lessons)) {
            for (const id of lesson.material || []) materialIds.add(id);
            if (lesson.schedule) {
                const [schedule] = await byIds(ScheduledLesson, [lesson.schedule]);
                await ensure(service, 'schedules', lesson._id, () => ({ ...schedule, classid }));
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
        for (const id of post.material || []) materialIds.add(id);
        const responses = await byIds(ComunicationResponse, post.responses);
        for (const response of responses) {
            for (const id of response.material || []) materialIds.add(id);
            await ensure(service, 'responses-' + post._id, response.user, () => response);
        }
        await ensure(service, 'comunications', post._id, () => ({ ...post, classid, responses: [] }));
    }
    for (const grade of json(await Grade.find({ class: classid }).lean())) {
        const subject = subjects.find(item => item._id === grade.subject);
        requireValue(subject && Number.isFinite(subject.maxgrade) && subject.maxgrade > 0, 409,
            'Verify the original subject and grade scale.');
        await ensure(service, 'grades-' + classid, grade._id, () => ({ ...grade, maximum: subject.maxgrade }));
    }
    for (const item of await byIds(Material, [...materialIds])) {
        const subjectid = materialParents.get(item._id) || null;
        const material = await ensure(service, 'materials', item._id, () => ({ ...item, classid, subjectid }));
        if ((cls.material.includes(item._id) || subjectid) && item.type === 'link' && /^https?:\/\//i.test(item.url)) {
            requireValue(material.data.classid === classid && webAddress(material.data.url), 409,
                'Review legacy links before publication.');
            await indexMaterial(service, material);
        }
    }
    const files = await byIds(File, cls.files);
    for (const file of files) await importFile(service, cls, file, directory);
    const invitations = await Invitation.find({ for: 'class', targetid: classid }).lean();
    for (const invitation of json(invitations)) {
        if (new Date(invitation.addedAt).getTime() + 2678400000 <= Date.now()) continue;
        await ensure(service, 'invitations', invitation.code, () => ({ ...invitation, reserved: [] }));
    }
    const root = await ensure(service, 'classes', classid, () => ({ ...cls, students, migratedAt: Date.now() }));
    if (parallel()) {
        await amend(service, 'legacy-classes', classid, data => data.published ? null : { ...data, published: true });
    }
    return root;
}

async function importClasses(service, legacy) {
    const classes = json(await Class.find({
        $or: [{ teachers: legacy.info._id }, { students: legacy.info._id }],
    }).lean());
    for (const cls of classes) await importClass(service, cls);
    return classes.map(cls => cls._id);
}

module.exports = { importClass, importClasses, importFile };
