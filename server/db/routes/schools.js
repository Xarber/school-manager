const express = require('express');
const crypto = require('node:crypto');
const { domainToASCII } = require('node:url');
const { UserInfo } = require('../models/User');
const { serviceRecords, hash } = require('../xcenter');
const { readPrivate, updatePrivate } = require('../privateData');

const router = express.Router();

function normalizeDomain(input) {
    if (typeof input !== 'string') return '';
    const domain = domainToASCII(input.trim().toLowerCase());
    return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(domain) ? domain : '';
}

function institutionalEmail(identity, domain) {
    if (!identity.email_verified || typeof identity.email !== 'string') return null;
    const email = identity.email.trim().toLowerCase();
    const parts = email.split('@');
    if (parts.length !== 2 || !parts[0] || normalizeDomain(parts[1]) !== domain) return null;
    return email;
}

async function schoolById(records, id) {
    if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) return null;
    return readPrivate({ records }, 'schools', id);
}

router.get('/', async (req, res) => {
    try {
        if (!req.provider) return res.sendStatus(401);
        const records = await serviceRecords();
        const page = await records.list('schools');
        res.json({ success: true, schools: page.records.map(({ id, data }) => ({
            id, name: data.name, domain: data.domain, city: data.city,
        })) });
    } catch {
        res.status(503).json({ error: 'Schools are unavailable.' });
    }
});

router.post('/create', async (req, res) => {
    try {
        // App administrators must verify a school before it is listed.
        // A user can never designate themselves as a school administrator.
        if (!req.provider || req.user.parent || !await UserInfo.exists({ _id: req.user.userinfo_id, role: 'admin' })) {
            return res.sendStatus(403);
        }
        const domain = normalizeDomain(req.body.domain);
        const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
        const city = typeof req.body.city === 'string' ? req.body.city.trim() : '';
        if (!domain || !name || name.length > 100 || city.length > 100) return res.sendStatus(400);
        const records = await serviceRecords();
        const id = hash(domain);
        await records.put('schools', id, {
            public: false, data: { name, city, domain, administrators: [req.provider.subject] },
        }, { revision: 0 });
        res.json({ success: true, id });
    } catch {
        res.status(409).json({ error: 'School could not be created.' });
    }
});

router.post('/verification-code', async (req, res) => {
    try {
        if (!req.provider || req.user.parent) return res.sendStatus(403);
        const records = await serviceRecords();
        const school = await schoolById(records, req.body.schoolId);
        if (!school?.data.administrators.includes(req.provider.subject)) return res.sendStatus(403);
        const code = crypto.randomBytes(18).toString('base64url');
        await records.put('school-verifications', hash(code), {
            public: false, data: { school: school.id, expiresAt: Date.now() + 60_000 },
        }, { revision: 0 });
        res.json({ success: true, code, expiresIn: 60 });
    } catch {
        res.status(503).json({ error: 'Unable to issue verification code.' });
    }
});

router.post('/join', async (req, res) => {
    try {
        if (!req.provider || req.user.parent) return res.sendStatus(403);
        const records = await serviceRecords();
        const school = await schoolById(records, req.body.schoolId);
        if (!school) return res.sendStatus(404);
        const identity = await req.provider.client.userInfo();
        if (identity.sub !== req.provider.subject) return res.sendStatus(403);
        const email = institutionalEmail(identity, school.data.domain);
        if (!email) return res.status(403).json({ error: 'Select a verified institutional email in X-Center ID before joining.' });
        const code = req.body.code;
        if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{24}$/.test(code)) return res.sendStatus(400);
        const verification = await readPrivate({ records }, 'school-verifications', hash(code));
        if (!verification || verification.data.school !== school.id || verification.data.expiresAt <= Date.now()) {
            return res.status(403).json({ error: 'School verification code has expired or is invalid.' });
        }
        // Atomically consume the existing code. The institution address is
        // separately verified by the issuer, and may only bind one student.
        await records.delete('school-verifications', verification.id, { revision: verification.revision });
        const emailId = hash(school.id + ':' + email);
        const membership = await readPrivate({ records }, 'school-memberships', emailId);
        if (membership && membership.data.subject !== identity.sub) {
            return res.status(409).json({ error: 'This institutional address is already registered.' });
        }
        if (!membership) await records.put('school-memberships', emailId, {
            public: false, data: { schoolId: school.id, subject: identity.sub, role: 'student' },
        }, { revision: 0 });
        const previous = await readPrivate(req.provider.client, 'schools', school.id);
        await updatePrivate(req.provider.client, 'schools', school.id, { schoolId: school.id, name: school.data.name }, previous);
        res.json({ success: true });
    } catch {
        res.status(409).json({ error: 'School verification could not finish. Request another code.' });
    }
});

module.exports = { router, normalizeDomain, institutionalEmail };
