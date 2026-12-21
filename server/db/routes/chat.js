const express = require('express');
const { principalId } = require('../principals');
const { membership } = require('../classAccess');
const { readPrivate } = require('../privateData');
const { hash } = require('../xcenter');
const { limit } = require('../middleware/limits');

const router = express.Router();

async function thread(req) {
    if (!req.provider || req.user.parent) return null;
    const { kind, target } = req.body;
    const subject = req.provider.subject;
    if (kind === 'direct' && typeof target === 'string') {
        const { friends } = await req.provider.client.friends();
        // Pairwise subject must be present for the same registration.
        if (!friends.some(friend => friend.sub === target)) return null;
        const peer = await readPrivate(req.provider.service, 'principals', principalId(target));
        if (!peer?.data.ready || peer.data.disabled || subject === target) return null;
        return 'chat-' + hash([subject, target].sort().join(':'));
    }
    if (kind === 'class' && typeof target === 'string') {
        const access = await membership(req, target).catch(() => null);
        if (access) return 'class-chat-' + target;
    }
    if (kind === 'school' && typeof target === 'string') {
        const { schoolAccess } = require('../schoolAccess');
        const access = await schoolAccess(req, target).catch(() => null);
        if (access) return 'school-chat-' + target;
    }
    return null;
}

router.post('/messages', async (req, res) => {
    try {
        const collection = await thread(req);
        if (!collection) return res.status(403).json({ error: 'Chat is unavailable for this recipient.' });
        const { records } = req.provider.service;
        const result = await records.list(collection, {
            ...(typeof req.body.cursor === 'string' ? { cursor: req.body.cursor } : {}),
        });
        const messages = result.records.map(item => ({
            username: item.data.username, text: item.data.text, createdAt: item.data.createdAt,
            id: item.id, mine: item.data.sender === req.provider.subject,
        })).sort((a, b) => a.createdAt - b.createdAt);
        res.json({ success: true, messages, nextCursor: result.nextCursor });
    } catch {
        res.status(503).json({ error: 'Unable to load messages.' });
    }
});

router.post('/send', limit(40, 60_000, req => req.user.userinfo_id), async (req, res) => {
    try {
        const collection = await thread(req);
        if (!collection) return res.status(403).json({ error: 'Chat is unavailable for this recipient.' });
        const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
        const id = req.body.id;
        if (!text || text.length > 4000 || typeof id !== 'string'
            || !/^[a-f0-9-]{36}$/.test(id)) return res.status(400).json({ error: 'Invalid message.' });
        const profile = await req.provider.client.userInfo();
        if (profile.sub !== req.provider.subject || !profile.preferred_username) return res.sendStatus(403);
        const { records } = req.provider.service;
        // A stable client-generated UUID makes a retry idempotent.
        const messageId = hash(req.provider.subject + ':' + id);
        const data = { sender: profile.sub, username: profile.preferred_username, text, createdAt: Date.now() };
        try {
            await records.put(collection, messageId, { public: false, data }, { revision: 0 });
        } catch (error) {
            if (error.status !== 409 && error.status !== 412) throw error;
            const existing = await records.get(collection, messageId);
            if (existing.data.text !== text) return res.status(409).json({ error: 'Message identifier already used.' });
        }
        res.json({ success: true });
    } catch {
        res.status(503).json({ error: 'Unable to send message.' });
    }
});

module.exports = router;
