// Read-only reconciliation. Output counts only, never school names, email
// addresses, document contents, record identifiers or authentication data.
const mongoose = require('mongoose');
const { readPrivate } = require('../db/privateData');

const models = [
    'Account', 'User', 'Debug', 'Class', 'Subject', 'Homework', 'Lesson', 'Scheduled', 'Grade',
    'Comunication', 'ComunicationResponse', 'File', 'Material', 'Invitation', 'School', 'Passkey',
    'PasskeyChallenge', 'PasskeyExchange', 'Verification', 'Session',
];

async function inventory(service) {
    const counts = {};
    for (const file of models) {
        for (const model of Object.values(require('../db/models/' + file))) {
            if (model.modelName) counts[model.modelName] = await model.countDocuments({});
        }
    }

    const { Account } = require('../db/models/Account');
    const { Class } = require('../db/models/Class');
    const accounts = { complete: 0, unclaimed: 0, interrupted: 0 };
    for await (const account of Account.find({}).select('_id userid').lean().cursor()) {
        const id = String(account._id);
        const owner = await readPrivate(service, 'legacy-owners', id);
        if (!owner) {
            accounts.unclaimed++;
            continue;
        }
        const target = await readPrivate(service, 'principals', owner.data.principal);
        if (target?.data.ready && target.data.accountId === id && target.data.userid === account.userid) {
            accounts.complete++;
        } else accounts.interrupted++;
    }

    const groups = { complete: 0, pending: 0, missingFiles: 0, missingSubjects: 0, unresolvedStudents: 0 };
    for await (const group of Class.find({}).select('_id subjects files').lean().cursor()) {
        const id = String(group._id);
        const target = await readPrivate(service, 'classes', id);
        if (!target?.data.migratedAt || target.data._id !== id) {
            groups.pending++;
            continue;
        }
        const marker = await readPrivate(service, 'legacy-classes', id);
        groups.unresolvedStudents += marker?.data.unresolvedStudents?.length || 0;
        let missing = false;
        for (const subject of group.subjects || []) {
            const item = await readPrivate(service, 'subjects', String(subject));
            if (item?.data.classid !== id) {
                groups.missingSubjects++;
                missing = true;
            }
        }
        for (const file of group.files || []) {
            const resource = await readPrivate(service, 'resources-' + id, String(file));
            if (!resource?.data.sha256 || !resource.data.fileId) {
                groups.missingFiles++;
                missing = true;
            }
        }
        groups[missing ? 'pending' : 'complete']++;
    }

    const needsReview = !!(counts.School || accounts.interrupted || accounts.unclaimed || groups.pending || groups.unresolvedStudents);
    return { counts, accounts, groups, needsReview };
}

async function main() {
    require('dotenv').config({ quiet: true });
    const branch = process.env.BRANCH;
    if (!process.env.MONGODB_URI || !branch || !/^[\w-]+$/.test(branch)) throw new Error('Missing source.');
    mongoose.set('autoCreate', false);
    mongoose.set('autoIndex', false);
    await mongoose.connect(process.env.MONGODB_URI, {
        dbName: 'schoolmanager-' + branch, appName: 'SchoolManager-ReadOnlyInventory', serverSelectionTimeoutMS: 8000,
    });
    const records = await require('../db/xcenter').serviceRecords();
    const result = await inventory({ records });
    console.log(JSON.stringify(result, null, 2));
    if (result.needsReview) process.exitCode = 2;
}

if (require.main === module) {
    main().catch(() => {
        console.error('Cannot reconcile the selected source. Check branch, database access and X-Center configuration.');
        process.exitCode = 1;
    }).finally(() => mongoose.disconnect());
}

module.exports = { inventory };
