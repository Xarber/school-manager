const express = require('express');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const { Account } = require('../models/Account');
const { Class } = require('../models/Class');
const { serviceRecords, hash } = require('../xcenter');

const router = express.Router();

async function thread(req) {
    if (!req.provider || req.user.parent) return null;
    const { kind, target } = req.body;
    const subject = req.provider.subject;
    if (kind === 'direct' && typeof target === 'string') {
        const { friends } = await req.provider.client.friends();
        // Pairwise subject must be present for the same registration.
        if (!friends.some(friend => friend.sub === target)) return null;
        const peer = await Account.findOne({ xcenterSubject: target, active: true, locked: false });
        if (!peer || subject === target) return null;
        return 'chat-' + hash([subject, target].sort().join(':'));
    }
    if (kind === 'class' && mongoose.isValidObjectId(target)) {
        const membership = await Class.exists({
            _id: target, $or: [{ teachers: req.user.userinfo_id }, { students: req.user.userinfo_id }],
        });
        if (membership) return 'class-chat-' + target;
    }
    return null;
}

router.post('/messages', async (req, res) => {
    try {
        const collection = await thread(req);
        if (!collection) return res.status(403).json({ error: 'Chat is unavailable for this recipient.' });
        const records = await serviceRecords();
        const result = await records.list(collection, {
            ...(typeof req.body.cursor === 'string' ? { cursor: req.body.cursor } : {}),
        });
        const messages = result.records.map(item => ({
            ...item.data, id: item.id, mine: item.data.sender === req.provider.subject,
        })).sort((a, b) => a.createdAt - b.createdAt);
        res.json({ success: true, messages, nextCursor: result.nextCursor });
    } catch {
        res.status(503).json({ error: 'Unable to load messages.' });
    }
});

router.post('/send', async (req, res) => {
    try {
        const collection = await thread(req);
        if (!collection) return res.status(403).json({ error: 'Chat is unavailable for this recipient.' });
        const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
        const id = req.body.id;
        if (!text || text.length > 4000 || typeof id !== 'string'
            || !/^[a-f0-9-]{36}$/.test(id)) return res.status(400).json({ error: 'Invalid message.' });
        const profile = await req.provider.client.userInfo();
        if (profile.sub !== req.provider.subject || !profile.preferred_username) return res.sendStatus(403);
        const records = await serviceRecords();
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
