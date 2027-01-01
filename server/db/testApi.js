const assert = require('node:assert/strict');
const { once } = require('node:events');
const { container } = require('./testContainer');
const { accountFor } = require('./principals');
const { get, amend } = require('./records');
const { createApp } = require('../index');

// Call the real Express routers over loopback. Only the identity provider,
// the mail destination and the data containers are replaced.
async function fixture(t, { onFeed } = {}) {
    const service = container();
    const actors = new Map();
    const mailbox = [];
    const app = createApp({
        authenticate: async (req, res, next) => {
            const actor = actors.get(req.get('X-Test-Account'));
            if (!actor) return next();
            if (res.locals.enterFeed) onFeed?.(res.locals.enterFeed);
            const principal = await get(service, 'principals', actor.id);
            if (principal.data.disabled) return res.sendStatus(403);
            req.provider = { principal, subject: actor.subject, client: actor.client, service };
            req.user = { userinfo_id: actor.member, userid: principal.data.userid, parent: false };
            if (actor.session) req.session = actor.session;
            next();
        },
    });
    app.locals.sendMail = async message => mailbox.push(message);
    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;

    async function add(subject, role = 'student') {
        const profile = { sub: subject, given_name: 'Sample', family_name: subject, preferred_username: subject,
            email: subject + '@example.test', email_verified: true };
        const friends = new Set();
        const client = {
            ...container(), userInfo: async () => profile,
            friends: async () => ({ friends: [...friends].map(sub => ({ sub })) }),
        };
        const principal = await accountFor(service, client, profile, null, async () => null);
        await amend(service, 'principals', principal.id, data => ({ ...data, role }));
        const request = async (path, body = {}, status = 200, headers = {}) => {
            const response = await fetch(base + '/api/' + path, {
                headers: { 'X-Test-Account': subject, 'Content-Type': 'application/json', ...headers },
                method: body === null ? 'GET' : 'POST',
                body: body === null ? undefined : JSON.stringify(body),
            });
            assert.match(response.headers.get('cache-control'), /no-store/);
            const result = await response.text();
            if (status !== undefined && status !== 0) {
                assert.equal(response.status, status, path + ' returned ' + response.status + ' ' + result.slice(0, 150));
            }
            return { status: response.status, ...(result.startsWith('{') ? JSON.parse(result) : {}) };
        };
        const actor = { id: principal.id, member: principal.data.userInfoId, client, profile, subject, friends, request };
        actors.set(subject, actor);
        return actor;
    }

    async function classroom() {
        const teacher = await add('instructor', 'teacher');
        const alice = await add('first');
        const bob = await add('second');
        const { data: classid } = await teacher.request('classes/add', { name: 'Group 4' });
        const invite = await teacher.request('invitation/add', {
            targetid: classid, for: 'class', joinAs: 'student', maxUsage: 2,
        });
        for (const student of [alice, bob]) await student.request('invitation/update', { code: invite.data });
        const { data: subjectid } = await teacher.request('classes/subjects/add', {
            classid, name: 'Art', maxgrade: 10, gradeType: 'points',
        });
        return { teacher, alice, bob, classid, subjectid, code: invite.data };
    }
    return { base, service, add, classroom, mailbox, app };
}

module.exports = { fixture };
