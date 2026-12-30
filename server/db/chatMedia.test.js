// SPDX-License-Identifier: AGPL-3.0-only
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash, randomUUID, randomBytes } = require('node:crypto');
const { fixture } = require('./testApi');
const { fileStore } = require('./testContainer');
const { amend, create, get } = require('./records');
const { sweepMedia } = require('./chatMedia');
const { mediaType } = require('./chatUploads');

process.env.JWT_SECRET = randomBytes(32).toString('hex');

const photo = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAgMBApWlZQAAAABJRU5ErkJggg==', 'base64');
const album = [['photo.png', photo], ['notes.txt', 'The second file']];
const afterExpiry = () => Date.now() + 26 * 3600_000;

async function room(t) {
    const { classroom, service, base, add } = await fixture(t);
    const actors = await classroom();
    const scope = { kind: 'class', target: actors.classid };
    process.env.CHAT_UPLOADS = 'true';
    service.files = fileStore();

    async function send(actor, input, files = album, status = 200) {
        const form = new FormData();
        form.append('post', JSON.stringify(input));
        for (const [name, content] of files) form.append('file', new Blob([content]), name);
        const response = await fetch(base + '/api/chat/publish', {
            method: 'POST', headers: { 'X-Test-Account': actor.subject }, body: form,
        });
        const result = await response.json();
        assert.equal(response.status, status, result.error);
        return result.message;
    }

    async function read(actor, target, status = 200) {
        const response = await fetch(base + '/api/chat/attachment', {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Test-Account': actor.subject },
            body: JSON.stringify(target),
        });
        assert.equal(response.status, status);
        assert.match(response.headers.get('cache-control'), /no-store/);
        if (status === 200) {
            assert.match(response.headers.get('content-disposition'), /^attachment/);
            assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
        }
        return Buffer.from(await response.arrayBuffer());
    }

    const post = { ...scope, type: 'message', id: randomUUID(), text: 'Today', descriptions: ['The garden'] };
    return { ...actors, scope, service, send, read, post, add, files: service.files };
}

test('albums preserve order and retries, check membership on every byte request and disappear before cleanup', async t => {
    const { alice, bob, teacher, scope, service, post, send, read, add, files } = await room(t);
    const outsider = await add('other');
    await send(outsider, post, album, 403);
    const msg = await send(alice, post);
    assert.deepEqual(msg.media.map(f => f.name), ['photo.png', 'notes.txt']);
    assert.equal(msg.media[0].alt, 'The garden');
    assert.equal(msg.media[0].fileId, undefined);
    assert.equal(msg.media[0].sha256, createHash('sha256').update(photo).digest('hex'));
    assert.equal((await send(alice, post)).id, msg.id);
    await send(alice, post, [['photo.png', photo]], 409);
    await send(alice, { ...post, text: 'Edited' }, album, 409);
    assert.equal(files.bytes.size, 2);
    const target = { ...scope, id: msg.id, index: 0 };
    assert.deepEqual(await read(bob, target), photo);
    assert.equal((await read(bob, { ...target, index: 1 })).toString(), 'The second file');
    await read(outsider, target, 403);
    await read(bob, { ...target, index: 2 }, 404);
    await read(bob, { ...target, index: -1 }, 400);
    await read(bob, { ...target, event: true }, 400);
    const remove = { ...scope, id: msg.id, revision: msg.revision };
    await bob.request('chat/remove', remove, 403);
    const original = files.delete;
    files.delete = async () => { throw new Error('Offline'); };
    await teacher.request('chat/remove', remove);
    assert.equal(files.bytes.size, 2);
    await read(bob, target, 404);
    const [redacted] = (await bob.request('chat/messages', scope)).messages;
    assert.equal(redacted.removed, true);
    assert.equal(redacted.media, undefined);
    await send(alice, post, album, 409);
    files.delete = original;
    await sweepMedia(service, undefined, afterExpiry());
    assert.equal(files.bytes.size, 0);
});

test('class posts and their media stay separate from chat, notices and school events', async t => {
    const { teacher, alice, bob, scope, post, add, send, read, service, files } = await room(t);
    const feed = { ...scope, kind: 'classFeed' };
    const outsider = await add('other', 'admin');
    await outsider.request('chat/messages', feed, 403);
    await send(outsider, { ...post, ...feed }, album, 403);
    for (const type of ['event', 'announcement']) {
        await teacher.request('chat/publish', { ...post, ...feed, type }, 403);
    }

    const entry = await send(alice, { ...post, ...feed });
    const file = { ...feed, id: entry.id, index: 0 };
    assert.deepEqual(await read(bob, file), photo);
    await read(bob, { ...file, ...scope }, 404);
    await read(bob, { ...file, event: true }, 400);
    assert.deepEqual((await bob.request('chat/messages', scope)).messages, []);
    const page = await teacher.request('chat/messages', { ...feed, includeEvents: true });
    assert.equal(page.events, undefined);
    assert.equal(page.sharing.canPublish, false);
    assert.equal(page.messages[0].canRemove, true);
    assert.deepEqual((await get(service, 'classes', scope.target)).data.comunications, []);

    const removal = { ...feed, id: entry.id, revision: entry.revision };
    await bob.request('chat/remove', removal, 403);
    await teacher.request('chat/remove', { ...removal, revision: 0 }, 409);
    await teacher.request('chat/remove', removal);
    await read(alice, file, 404);
    assert.equal(files.bytes.size, 0);
    const [removed] = (await bob.request('chat/messages', feed)).messages;
    assert.equal(removed.removed, true);
    assert.equal(removed.media, undefined);
    assert.equal(removed.text, undefined);
});

test('a moderated post cannot acquire a reply during a slow class upload', async t => {
    const { teacher, alice, bob, scope, service, send, post, files } = await room(t);
    const feed = { ...scope, kind: 'classFeed' };
    const { message } = await alice.request('chat/send', { ...feed, id: randomUUID(), text: 'Question' });
    const upload = files.uploadChunks;
    files.uploadChunks = async (...args) => {
        await teacher.request('chat/remove', { ...feed, id: message.id, revision: message.revision });
        return upload(...args);
    };
    const reply = { ...post, ...feed, replyTo: message.id };
    await send(bob, reply, [album[0]], 409);
    const page = await alice.request('chat/messages', feed);
    assert.deepEqual(page.messages.map(item => item.removed), [true]);
    await sweepMedia(service, undefined, afterExpiry());
    assert.equal(files.bytes.size, 0);
    await send(bob, { ...reply, id: randomUUID() }, [album[0]], 409);
    assert.equal(files.bytes.size, 0);
});

test('class replies bind to a live post in the same class and recheck access on retrieval', async t => {
    const { teacher, alice, bob, scope, service, send, post, read } = await room(t);
    const feed = { ...scope, kind: 'classFeed' };
    const { message: chat } = await alice.request('chat/send', { ...scope, id: randomUUID(), text: 'In chat' });
    const { message: parent } = await alice.request('chat/send', { ...feed, id: randomUUID(), text: 'In posts' });
    const reply = { ...feed, id: randomUUID(), text: 'Reply', replyTo: parent.id };
    await bob.request('chat/send', { ...reply, ...scope }, 400);
    await bob.request('chat/send', { ...reply, replyTo: 'invalid' }, 400);
    const denied = await bob.request('chat/send', { ...reply, replyTo: chat.id }, 409);
    assert.equal(denied.code, 'REPLY_UNAVAILABLE');
    const { message } = await bob.request('chat/send', reply);
    assert.equal(message.replyTo, parent.id);
    assert.deepEqual((await bob.request('chat/send', reply)).message, message);
    await bob.request('chat/send', { ...reply, replyTo: undefined }, 409);
    const albumReply = await send(bob, { ...post, ...feed, replyTo: parent.id });
    assert.equal(albumReply.replyTo, parent.id);
    await teacher.request('chat/remove', { ...feed, id: parent.id, revision: parent.revision });
    await bob.request('chat/send', { ...reply, id: randomUUID() }, 409);
    assert.doesNotMatch(JSON.stringify((await bob.request('chat/messages', feed)).messages), /In posts/);

    await amend(service, 'classes', feed.target, data => ({
        ...data, students: data.students.filter(id => id !== alice.member),
    }));
    await alice.request('chat/messages', feed, 403);
    await read(alice, { ...feed, id: albumReply.id, index: 0 }, 403);
    await amend(service, 'classes', feed.target, data => ({ ...data, archived: true }));
    await teacher.request('chat/messages', feed, 403);
    await bob.request('chat/send', reply, 403);
});

test('a direct media-only message cannot be read after removing a friend', async t => {
    const { alice, bob, send, read, post, files } = await room(t);
    alice.friends.add(bob.subject);
    bob.friends.add(alice.subject);
    const sent = await send(alice, { ...post, kind: 'direct', target: bob.subject, text: '' });
    const target = { kind: 'direct', target: alice.subject, id: sent.id, index: 0 };
    assert.deepEqual(await read(bob, target), photo);
    bob.friends.clear();
    await read(bob, target, 403);
    assert.equal(files.bytes.size, 2);
});

test('retry reuses complete slots, hides partial messages and recovers when the publication receipt is lost', async t => {
    const { alice, bob, scope, send, post, service, files } = await room(t);
    const getChunk = files.uploadChunks;
    let attempts = 0;
    files.uploadChunks = async (...args) => {
        if (++attempts === 2) throw Object.assign(new Error('Interrupted'), { status: 429 });
        return getChunk(...args);
    };
    await send(alice, post, album, 429);
    assert.equal(files.bytes.size, 1);
    assert.deepEqual((await bob.request('chat/messages', scope)).messages, []);
    const put = service.records.put;
    service.records.put = async (...args) => {
        const result = await put(...args);
        if (args[0].startsWith('class-chat-') && !args[2].data.preparing) throw new Error('Lost receipt');
        return result;
    };
    const result = await send(alice, post);
    assert.equal(result.text, post.text);
    assert.equal(attempts, 3);
    await sweepMedia(service, undefined, afterExpiry());
    assert.equal(files.bytes.size, 2);
});

test('a revoked author cannot publish and the expired reservation is cleaned', async t => {
    const { alice, bob, scope, send, post, service, files } = await room(t);
    const original = files.uploadChunks;
    files.uploadChunks = async (...args) => {
        alice.friends.clear();
        return original(...args);
    };
    alice.friends.add(bob.subject);
    await send(alice, { ...post, kind: 'direct', target: bob.subject }, album, 403);
    assert.equal(files.bytes.size, 2);
    await sweepMedia(service, undefined, Date.now());
    assert.equal(files.bytes.size, 2);
    await sweepMedia(service, undefined, afterExpiry());
    assert.equal(files.bytes.size, 0);
    assert.equal((await bob.request('chat/messages', scope)).messages.length, 0);
});

test('only school publishers may post notices and the event follows calendar edits and removal', async t => {
    const { alice, bob, add, service, send, read, post, files } = await room(t);
    const office = await add('office', 'admin');
    const { id } = await office.request('schools/create', { name: 'Example School', city: 'Test City', domain: 'school.example' });
    const scope = { kind: 'school', target: id, includeEvents: true };
    for (const who of [alice, bob]) await create(service, 'school-people-' + id, who.id, { member: who.member, disabled: false });
    await amend(service, 'schools', id, data => ({ ...data, administrators: [alice.id] }));
    const notice = { ...post, ...scope, type: 'announcement' };
    await send(bob, notice, album, 403);
    await send(office, notice, album, 403);
    await send(alice, { ...post, type: 'announcement' }, album, 403);
    assert.equal((await send(alice, notice)).announcement, true);
    const event = { title: 'Theatre', date: '2027-05-04T13:00:00.000Z', location: 'Main hall' };
    const published = await send(alice, { ...notice, id: randomUUID(), type: 'event', event });
    const target = { ...scope, event: true, id: published.id, index: 0 };
    assert.deepEqual(await read(bob, target), photo);
    const { messages, events, sharing } = await bob.request('chat/messages', scope);
    assert.equal(messages[0].announcement, true);
    assert.equal(sharing.canPublish, false);
    assert.equal(events[0].event.title, event.title);
    const [calendar] = (await bob.request('schools/events', { schoolId: id })).data;
    assert.equal(calendar.id, published.id);
    for (const field of ['signature', 'sender', 'media']) assert.equal(calendar[field], undefined);
    const change = { ...event, schoolId: id, id: published.id, revision: calendar._revision, title: 'Rehearsal' };
    await alice.request('schools/event', change);
    const updated = (await bob.request('chat/messages', scope)).events[0];
    assert.equal(updated.event.title, change.title);
    assert.equal(updated.media.length, 2);
    await bob.request('schools/event', { ...change, remove: true }, 403);
    await alice.request('schools/event', { ...change, remove: true, revision: updated.revision });
    assert.equal((await bob.request('chat/messages', scope)).events.length, 0);
    await read(bob, target, 404);
    assert.equal(files.bytes.size, 2);
    assert.ok((await get(service, 'events-' + id, published.id)).data.archived);
});

test('disabled uploads, disguised files, missing files and too many files fail before publication', async t => {
    const { alice, scope, send, post, files } = await room(t);
    process.env.CHAT_UPLOADS = 'false';
    await send(alice, post, album, 403);
    assert.equal((await alice.request('chat/messages', scope)).sharing.maxBytes, 0);
    process.env.CHAT_UPLOADS = 'true';
    for (const name of ['image.jpg', 'photo.svg', 'handout.pdf', 'audio.mp3', 'book.docx', 'bad\u202etext.txt']) {
        await send(alice, post, [[name, '<html>']], 400);
    }
    await send(alice, post, [], 400);
    await send(alice, post, Array(9).fill(album[0]), 413);
    assert.equal(files.bytes.size, 0);
    assert.equal((await alice.request('chat/messages', scope)).messages.length, 0);
});

test('image, voice, video and school document containers are identified from bytes', async () => {
    for (const [header, extension, kind] of [
        ['%PDF-1.6', 'pdf', 'application/pdf'], ['GIF89a', 'gif', 'image/gif'],
        ['RIFF....WEBP', 'webp', 'image/webp'], ['RIFF....WAVE', 'wav', 'audio/wav'],
        ['ID3', 'mp3', 'audio/mpeg'], ['OggS.....OpusHead', 'ogg', 'audio/ogg'],
        ['....ftypM4A ....', 'm4a', 'audio/mp4'], ['....ftypmp42....', 'mp4', 'video/mp4'],
        ['....ftypqt  ....', 'mov', 'video/quicktime'], ['\x1aE\xdf\xa3webmA_OPUS', 'webm', 'audio/webm'],
        ['\x1aE\xdf\xa3webmV_VP8', 'webm', 'video/webm'], ['....ftypheic....', 'mp4', null],
        ['\x1aE\xdf\xa3webm', 'webm', null], ['\xff\xd8\xff', 'jpg', 'image/jpeg'],
    ]) assert.equal(await mediaType(Buffer.from(header, 'latin1'), extension), kind);
});

test('conversation sharing and general document uploads remain independent', async t => {
    const { base } = await fixture(t);
    const previous = { chat: process.env.CHAT_UPLOADS, general: process.env.ALLOW_UPLOADS };
    t.after(() => {
        for (const [key, value] of [['CHAT_UPLOADS', previous.chat], ['ALLOW_UPLOADS', previous.general]]) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
    });
    for (const [chat, general] of [[false, false], [true, false], [false, true], [true, true]]) {
        process.env.CHAT_UPLOADS = String(chat);
        process.env.ALLOW_UPLOADS = String(general);
        const info = await (await fetch(base + '/connectiontest')).json();
        assert.equal(info.chatUploadsEnabled, chat);
        assert.equal(info.uploadsEnabled, general);
    }
});
