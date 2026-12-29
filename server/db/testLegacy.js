// SPDX-License-Identifier: AGPL-3.0-only
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { UserInfo, UserData } = require('./models/User');
const { Account } = require('./models/Account');
const { Debug } = require('./models/Debug');
const { Class } = require('./models/Class');
const { Lesson } = require('./models/Lesson');
const { Subject } = require('./models/Subject');

// The browser and API migration tests share one synthetic legacy schema.
// Never attach the fixture to an existing application database.
async function sourceRecords(t, email) {
    if (mongoose.connection.readyState !== 0) throw new Error('Expected an isolated database.');
    const mongo = await MongoMemoryServer.create({
        binary: { version: process.env.MONGOMS_VERSION || '8.2.1' },
        // The test client uses loopback. An extra socket in /tmp would
        // escape the temporary volume selected for the database files.
        instance: { ip: '127.0.0.1', args: process.platform === 'win32' ? [] : ['--nounixsocket'] },
    });
    t.after(async () => {
        try { await mongoose.disconnect(); } finally { await mongo.stop(); }
    });
    await mongoose.connect(mongo.getUri(), { dbName: 'migration-test' });
    const dates = { addedAt: new Date().toISOString(), editedAt: Date.now() };
    const common = { ...dates, userid: 'legacy-id' };
    const account = await Account.create(common);
    const info = await UserInfo.create({ ...common, name: 'Previous', surname: 'Name', email });
    const lesson = await Lesson.create({ ...dates, title: 'Geometry', description: 'Circles', teacher: info.id,
        date: '2027-01-08', time: '10:00' });
    const subject = await Subject.create({ ...dates, name: 'Mathematics', lessons: [lesson.id], maxgrade: 10 });
    const group = await Class.create({ ...dates, students: [info.id], subjects: [subject.id], name: 'Group 3' });
    const user = await UserData.create({ ...common, userInfo: info.id, settings: { theme: 'dark', activeClassId: group.id },
        classes: [group.id] });
    await Debug.create(common);
    return { account, info, lesson, subject, group, user };
}

async function addInstructor(group, subject, lesson) {
    const dates = { addedAt: new Date().toISOString(), editedAt: Date.now(), userid: 'instructor' };
    const info = await UserInfo.create({
        ...dates, name: 'Alex', surname: 'Martin', role: 'teacher', email: 'alex@example.test',
    });
    await Account.create(dates);
    await UserData.create({ ...dates, userInfo: info.id, settings: {}, classes: [group.id] });
    await Debug.create(dates);
    await Class.updateOne({ _id: group.id }, { $push: { teachers: info.id } });
    await Subject.updateOne({ _id: subject.id }, { $push: { teacher: info.id } });
    await Lesson.updateOne({ _id: lesson.id }, { $set: { teacher: info.id } });
    return info;
}

module.exports = { sourceRecords, addInstructor };
