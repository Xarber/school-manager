const express = require('express');
const { z } = require('zod');
const { principalId } = require('../principals');
const { membership } = require('../classAccess');
const { schoolAccess } = require('../schoolAccess');
const { create, endpoint, get, requireValue, text } = require('../records');
const { capabilities, describeFiles, receive } = require('../chatUploads');
const { download, publish, removeWithMedia } = require('../chatMedia');
const { eventFields, visibleEvents } = require('../schoolEvents');
const { readPrivate } = require('../privateData');
const { hash } = require('../xcenter');
const { limit } = require('../middleware/limits');
const { slowPolling } = require('../feedQueue');

const router = express.Router();
const user = req => req.user.userinfo_id;

async function thread(req) {
    requireValue(req.provider && !req.user.parent, 403);
    const { kind, target } = req.body;
    const { subject, client, service, principal } = req.provider;
    requireValue(typeof target === 'string' && target.length > 0 && target.length <= 512);
    if (kind === 'direct') {
        // Names can be reassigned. Only a friend with a pairwise subject
        // for this registration can participate in a direct conversation.
        const { friends } = await client.friends();
        requireValue(subject !== target && friends.some(friend => friend.sub === target), 403);
        const peer = await readPrivate(service, 'principals', principalId(target));
        requireValue(peer?.data.ready && !peer.data.disabled, 403);
        const pair = [subject, target].sort();
        // Keep existing conversation IDs for opaque subjects. Encode the
        // pair if either identifier itself contains the old separator.
        const key = pair.some(value => value.includes(':')) ? JSON.stringify(pair) : pair.join(':');
        return { collection: 'chat-' + hash(key), moderator: false };
    }
    if (kind === 'class' || kind === 'classFeed') {
        const { teacher } = await membership(req, target);
        const prefix = kind === 'class' ? 'class-chat-' : 'class-posts-';
        return { collection: prefix + target, moderator: teacher };
    }
    if (kind === 'school') {
        const { school } = await schoolAccess(req, target);
        const admins = school.data.administrators;
        return {
            collection: 'school-chat-' + target, moderator: admins.includes(principal.id) || admins.includes(subject),
            canPublish: admins.includes(principal.id),
        };
    }
    requireValue(false, 400, 'Unknown conversation.');
}

// Replies point into this class's posts only. Copying an excerpt into a
// reply would leave the original text visible after teacher moderation.
function replyFields({ kind, replyTo }) {
    if (replyTo === undefined) return {};
    requireValue(kind === 'classFeed');
    return { replyTo: z.string().regex(/^[a-f0-9]{64}$/).parse(replyTo) };
}

async function checkReply(service, collection, reply) {
    if (!reply.replyTo) return;
    const parent = await readPrivate(service, collection, reply.replyTo);
    requireValue(parent && !parent.data.removed && !parent.data.preparing && !parent.data.abandoned,
        409, 'The original post is unavailable.', 'REPLY_UNAVAILABLE');
}

function messageFor(req, record, moderator) {
    const { data, id, revision } = record;
    const mine = data.sender === req.provider.principal.id || data.sender === req.provider.subject;
    const details = data.removed ? { removed: true } : {
        username: data.username, text: data.text, media: data.media, announcement: data.announcement, replyTo: data.replyTo,
    };
    return { ...details, createdAt: data.createdAt, id, revision, mine, canRemove: !data.removed && (mine || moderator) };
}

function eventFor(req, record, canPublish) {
    const { id, revision, data } = record;
    return {
        id, revision, username: data.username, text: data.description, media: data.media,
        mine: data.sender === req.provider.principal.id, canRemove: canPublish,
        event: { title: data.title, date: data.date, location: data.location },
        // The schedule of an older event isn't its publication time.
        createdAt: data.createdAt ?? 0,
    };
}

router.post('/messages', limit(90, 60_000, user), endpoint(async (req, res) => {
    const { collection, moderator, canPublish } = await thread(req);
    const cursor = z.string().max(2048).optional().parse(req.body.cursor);
    const result = await req.provider.service.records.list(collection, { cursor });
    const messages = result.records.filter(item => !item.data.preparing && !item.data.abandoned)
        .map(item => messageFor(req, item, moderator))
        .sort((a, b) => a.createdAt - b.createdAt);
    let events;
    if (!cursor && req.body.kind === 'school' && req.body.includeEvents === true) {
        const current = await visibleEvents(req.provider.service, req.body.target);
        events = current.map(entry => eventFor(req, entry, canPublish));
    }
    return {
        messages, events, sharing: { ...capabilities(), canPublish: Boolean(canPublish) },
        nextCursor: result.nextCursor, slowPolling: slowPolling(res),
    };
}));

// Rich sends have their own route. Older servers must never accept only a
// caption when the author intended to send an album or an official notice.
router.post('/publish', limit(16, 60_000, user), receive, endpoint(async req => {
    const { collection, moderator, canPublish } = await thread(req);
    const { service, client, subject, principal } = req.provider;
    const type = z.enum(['message', 'announcement', 'event']).parse(req.body.type);
    const id = hash(subject + ':' + z.uuid().parse(req.body.id));
    const authorize = current => requireValue(type === 'message' || (req.body.kind === 'school' && current.canPublish), 403);
    authorize({ canPublish });
    const reply = replyFields(req.body);
    const files = req.files || [];
    if (files.length) await checkReply(service, collection, reply);
    const media = await describeFiles(files, req.body.descriptions);
    const content = text(req.body.text, 4000, true);
    requireValue(media.length || content || type === 'event');
    const event = type === 'event';
    const details = event
        ? { id, ...eventFields(req.body.event), description: content }
        : { text: content, announcement: type === 'announcement' };
    const profile = await client.userInfo();
    requireValue(profile.sub === subject && profile.preferred_username, 403);
    const destination = event ? 'events-' + req.body.target : collection;
    const saved = await publish(service, destination, id, {
        sender: principal.id, username: profile.preferred_username, media, ...details, ...reply,
    }, files, async () => {
        authorize(await thread(req));
        await checkReply(service, collection, reply);
    });
    return { message: event ? eventFor(req, saved, canPublish) : messageFor(req, saved, moderator) };
}));

router.post('/attachment', limit(120, 60_000, user), endpoint(async (req, res) => {
    const { collection } = await thread(req);
    const { service } = req.provider;
    const { event, target, kind, id } = req.body;
    requireValue(!event || (event === true && kind === 'school'));
    const destination = event ? 'events-' + target : collection;
    const index = z.number().int().min(0).max(7).parse(req.body.index);
    const record = await get(service, destination, id);
    await download(service, destination, record, index, res);
}));

router.post('/send', limit(40, 60_000, user), endpoint(async req => {
    const { collection, moderator } = await thread(req);
    const content = text(req.body.text, 4000);
    const id = z.uuid().parse(req.body.id);
    const { client, service, subject, principal } = req.provider;
    const reply = replyFields(req.body);
    const profile = await client.userInfo();
    requireValue(profile.sub === subject && profile.preferred_username, 403);
    await checkReply(service, collection, reply);
    // Keep a stable key even after a message is removed. An uncertain
    // earlier upload must not republish a message after moderation.
    const messageId = hash(subject + ':' + id);
    let saved;
    try {
        saved = await create(service, collection, messageId, {
            sender: principal.id, username: profile.preferred_username, text: content, createdAt: Date.now(), ...reply,
        });
    } catch (error) {
        if (![409, 412].includes(error.status)) throw error;
        saved = await get(service, collection, messageId);
        requireValue(!saved.data.removed && !saved.data.signature && saved.data.text === content &&
            saved.data.replyTo === reply.replyTo,
            409, 'Message identifier already used.');
    }
    return { message: messageFor(req, saved, moderator) };
}));

router.post('/remove', limit(30, 60_000, user), endpoint(async req => {
    const { collection, moderator } = await thread(req);
    const { service } = req.provider;
    const record = await get(service, collection, req.body.id);
    const visible = messageFor(req, record, moderator);
    requireValue(!record.data.preparing && visible.canRemove, 403);
    requireValue(visible.revision === req.body.revision, 409);
    const saved = await removeWithMedia(service, collection, record, { removed: true, createdAt: record.data.createdAt });
    return { message: messageFor(req, saved, moderator) };
}));

module.exports = router;
