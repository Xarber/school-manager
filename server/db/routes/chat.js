const express = require('express');
const { z } = require('zod');
const { principalId } = require('../principals');
const { membership } = require('../classAccess');
const { schoolAccess } = require('../schoolAccess');
const { create, endpoint, get, replace, requireValue, text } = require('../records');
const { readPrivate } = require('../privateData');
const { hash } = require('../xcenter');
const { limit } = require('../middleware/limits');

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
    if (kind === 'class') {
        const { teacher } = await membership(req, target);
        return { collection: 'class-chat-' + target, moderator: teacher };
    }
    if (kind === 'school') {
        const { school } = await schoolAccess(req, target);
        return { collection: 'school-chat-' + target, moderator: school.data.administrators.some(id => id === principal.id || id === subject) };
    }
    requireValue(false, 400, 'Unknown conversation.');
}

function messageFor(req, record, moderator) {
    const { data, id, revision } = record;
    const mine = data.sender === req.provider.principal.id || data.sender === req.provider.subject;
    const details = data.removed ? { removed: true } : { username: data.username, text: data.text };
    return { ...details, createdAt: data.createdAt, id, revision, mine, canRemove: !data.removed && (mine || moderator) };
}

router.post('/messages', limit(90, 60_000, user), endpoint(async req => {
    const { collection, moderator } = await thread(req);
    const cursor = z.string().max(2048).optional().parse(req.body.cursor);
    const result = await req.provider.service.records.list(collection, { cursor });
    const messages = result.records.map(item => messageFor(req, item, moderator))
        .sort((a, b) => a.createdAt - b.createdAt);
    return { messages, nextCursor: result.nextCursor };
}));

router.post('/send', limit(40, 60_000, user), endpoint(async req => {
    const { collection, moderator } = await thread(req);
    const content = text(req.body.text, 4000);
    const id = z.uuid().parse(req.body.id);
    const { client, service, subject, principal } = req.provider;
    const profile = await client.userInfo();
    requireValue(profile.sub === subject && profile.preferred_username, 403);
    // Keep a stable key even after a message is removed. An uncertain
    // earlier upload must not republish a message after moderation.
    const messageId = hash(subject + ':' + id);
    let saved;
    try {
        saved = await create(service, collection, messageId, {
            sender: principal.id, username: profile.preferred_username, text: content, createdAt: Date.now(),
        });
    } catch (error) {
        if (![409, 412].includes(error.status)) throw error;
        saved = await get(service, collection, messageId);
        requireValue(!saved.data.removed && saved.data.text === content, 409, 'Message identifier already used.');
    }
    return { message: messageFor(req, saved, moderator) };
}));

router.post('/remove', limit(30, 60_000, user), endpoint(async req => {
    const { collection, moderator } = await thread(req);
    const { service } = req.provider;
    const record = await get(service, collection, req.body.id);
    const visible = messageFor(req, record, moderator);
    requireValue(visible.canRemove, 403);
    requireValue(visible.revision === req.body.revision, 409);
    const saved = await replace(service, collection, record, { removed: true, createdAt: record.data.createdAt });
    return { message: messageFor(req, saved, moderator) };
}));

module.exports = router;
