const express = require('express');
const crypto = require('node:crypto');
const { domainToASCII } = require('node:url');
const QRCode = require('qrcode');
const { z } = require('zod');
const { hash, seal } = require('../xcenter');
const { codeDigest } = require('../mail');
const { readPrivate } = require('../privateData');
const { limit } = require('../middleware/limits');
const { eventFields, calendarEntry, visibleEvents } = require('../schoolEvents');
const { removeWithMedia } = require('../chatMedia');
const { schoolMail } = require('../schoolMail');
const { people, finishEnrollment, transfers, decideTransfer } = require('../schoolEnrollment');
const { memberName } = require('../principals');
const { administrator, isAdministrator, schoolAccess, schoolById, schoolStaff } = require('../schoolAccess');
const { endpoint, text, requireValue, create, all, get, amend, replace, ensure } = require('../records');

const router = express.Router();
const perPerson = req => req.provider.principal.id;
const challengeKey = (req, school) => hash(perPerson(req) + ':' + school.id);

function normalizeDomain(input) {
    if (typeof input !== 'string' || /[\s/@:#%?\\]/.test(input.trim())) return '';
    const domain = domainToASCII(input.trim().toLowerCase());
    return domain.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain) ? domain : '';
}

function normalizeAddress(input, domain) {
    if (!domain || typeof input !== 'string') return null;
    const email = input.trim().toLowerCase();
    const [local, suffix, extra] = email.split('@');
    if (!local || extra !== undefined || normalizeDomain(suffix) !== domain) return null;
    const canonical = local + '@' + domain;
    return z.email().max(254).safeParse(canonical).success ? canonical : null;
}

function institutionalEmail(identity, domain) {
    return identity?.email_verified === true ? normalizeAddress(identity.email, domain) : null;
}

function address(req, school) {
    const email = normalizeAddress(req.body.email, school.data.domain);
    requireValue(email, 400, 'Enter an email address issued by this school.');
    return email;
}

router.get('/', endpoint(async req => {
    const service = req.provider.service;
    const schools = req.query.schoolId === undefined
        ? (await all(service, 'schools')).filter(item => !item.data.archived)
        : [await schoolById(req, req.query.schoolId)];
    const entries = await Promise.all(schools.map(async school => {
        const { id, data } = school;
        const member = await readPrivate(service, people(school), perPerson(req));
        return {
            id, name: data.name, domain: data.domain, city: data.city,
            joined: Boolean(member && !member.data.disabled), staff: schoolStaff(req, data, member),
            suspended: member?.data.disabled === true && !member.data.released,
            canPublish: Boolean(member && !member.data.disabled && data.administrators.includes(perPerson(req))),
        };
    }));
    return { schools: entries, admin: isAdministrator(req) };
}));

router.post('/create', endpoint(async req => {
    administrator(req);
    const domain = normalizeDomain(req.body.domain);
    requireValue(domain);
    const id = hash(domain);
    await create(req.provider.service, 'schools', id, {
        name: text(req.body.name, 100), city: text(req.body.city, 100, true), domain,
        administrators: [], createdAt: Date.now(),
    });
    return { id };
}));

// A signed-in X-Center ID email can be personal. A separate challenge
// proves the institutional address without changing the login identity.
router.post('/email', limit(5, 15 * 60_000, perPerson), limit(30, 15 * 60_000), endpoint(async req => {
    const school = await schoolById(req, req.body.schoolId);
    const { service } = req.provider;
    const email = address(req, school);
    const member = await readPrivate(service, people(school), perPerson(req));
    requireValue(!member?.data.disabled || member.data.released, 403, 'Contact the school office.');
    const id = challengeKey(req, school);
    const previous = await readPrivate(service, 'school-challenges', id);
    const code = crypto.randomInt(100000, 1000000).toString();
    const now = Date.now();
    const addressId = hash('institution:' + email);
    const rate = await ensure(service, 'school-mail-limits', addressId, () => ({ sent: 0, reset: now + 3600000 }));
    const quota = rate.data.reset <= now ? { sent: 0, reset: now + 3600000 } : rate.data;
    requireValue(quota.sent < 3, 429, 'Wait before requesting another verification email.');
    await replace(service, 'school-mail-limits', rate, { ...quota, sent: quota.sent + 1 });
    // Capture the current assignment before sending. A transfer invalidates
    // earlier codes, even when both operations happen in one millisecond.
    const claim = await readPrivate(service, 'school-memberships', addressId);
    const saved = await replace(service, 'school-challenges', previous || { id, revision: 0 }, {
        schoolId: school.id, transferId: claim?.data.transferId || null, expiresAt: now + 300_000, remaining: 5, addressId, address: seal(email),
        digest: codeDigest(id, email, code),
    });
    try {
        await req.app.locals.sendMail(schoolMail(email, school.data.name, code, req.getLocale()));
    } catch (error) {
        await service.records.delete('school-challenges', id, { revision: saved.revision }).catch(() => {});
        throw error;
    }
    return { expiresIn: 300 };
}));

async function verifyEmail(req, school, enrollment) {
    const { service } = req.provider;
    const id = challengeKey(req, school);
    const code = z.string().regex(/^\d{6}$/).parse(req.body.otp);
    const email = address(req, school);
    const entry = await readPrivate(service, 'school-challenges', id);
    const challenge = entry?.data;
    requireValue(challenge?.digest && challenge.remaining > 0 && challenge.expiresAt > Date.now(),
        403, 'Request a new school email code.');
    if (codeDigest(id, email, code) !== challenge.digest) {
        await replace(service, 'school-challenges', entry, { ...challenge, remaining: challenge.remaining - 1 });
        requireValue(false, 403, 'Check the school email and code.');
    }
    return replace(service, 'school-challenges', entry, {
        schoolId: school.id, transferId: challenge.transferId || null, addressId: challenge.addressId,
        address: challenge.address, verified: true, enrollment, expiresAt: Date.now() + 600_000,
    });
}

const emailAttempts = limit(12, 300_000, perPerson);
router.post('/enroll', emailAttempts, endpoint(async req => {
    const school = await schoolById(req, req.body.schoolId);
    let proof;
    if (req.body.resume === true) {
        proof = await readPrivate(req.provider.service, 'school-challenges', challengeKey(req, school));
        requireValue(proof?.data.enrollment && proof.data.verified && proof.data.expiresAt > Date.now()
            && proof.data.addressId === hash('institution:' + address(req, school)), 403);
    } else {
        proof = await verifyEmail(req, school, true);
    }
    return finishEnrollment(req, school, proof);
}));

router.post('/transfers', limit(20, 60_000, perPerson), endpoint(transfers));
router.post('/transfer', limit(12, 60_000, perPerson), endpoint(decideTransfer));

// A student presents this opaque, short-lived code in person. It never
// contains their email or a URL and can never authorize enrollment.
async function issueCode(service, data) {
    const code = crypto.randomBytes(18).toString('base64url');
    const qr = await QRCode.toDataURL(code, { width: 400, margin: 4, errorCorrectionLevel: 'M' });
    // Older servers only understand office tickets. Separate storage also
    // prevents replay as an office ticket if that server is rolled back.
    const bucket = data.kind === 'membership' ? 'school-badges' : 'school-verifications';
    await create(service, bucket, hash(code), { ...data, expiresAt: Date.now() + 60_000 });
    return { code, qr, expiresIn: 60 };
}

router.post('/badge', limit(10, 60_000, perPerson), endpoint(async req => {
    const { school, member } = await schoolAccess(req, req.body.schoolId);
    return issueCode(req.provider.service, {
        kind: 'membership', school: school.id, issuer: perPerson(req), membership: member.revision,
    });
}));

router.post('/check-badge', limit(20, 60_000, perPerson), endpoint(async req => {
    const { service } = req.provider;
    const code = z.string().regex(/^[A-Za-z0-9_-]{24}$/).parse(req.body.code);
    const ticket = await readPrivate(service, 'school-badges', hash(code));
    const data = ticket?.data;
    requireValue(data?.kind === 'membership' && data.issuer !== perPerson(req)
        && !data.consumed && data.expiresAt > Date.now(), 403);

    // Check the current school, account and roster again before consuming
    // the ticket. A concurrent scan must lose the conditional write.
    const school = await schoolById(req, data.school);
    const member = await readPrivate(service, people(school), data.issuer);
    const account = await readPrivate(service, 'principals', data.issuer);
    requireValue(member && !member.data.disabled && member.revision === data.membership
        && account && !account.data.disabled && account.data.userInfoId === member.data.member, 403);
    const { name, surname, username } = await memberName(service, member.data.member);
    const checkedAt = Date.now();
    requireValue(data.expiresAt > checkedAt, 403);
    await replace(service, 'school-badges', ticket, { ...data, consumed: true });
    return {
        school: { name: school.data.name, domain: school.data.domain },
        member: { name, surname, username }, checkedAt,
    };
}));

// Old installations finish their original office-code flow. Those
// challenges and tickets cannot be used for in-person membership checks.
router.post('/verify-email', emailAttempts, endpoint(async req => {
    await verifyEmail(req, await schoolById(req, req.body.schoolId), false);
    return { expiresIn: 600 };
}));

router.post('/verification-code', limit(25, 60_000, perPerson), endpoint(async req => {
    const { school } = await schoolAccess(req, req.body.schoolId, true);
    return issueCode(req.provider.service, { school: school.id, issuer: perPerson(req) });
}));

router.post('/join', limit(15, 60_000, perPerson), endpoint(async req => {
    const { service } = req.provider;
    const school = await schoolById(req, req.body.schoolId);
    const person = perPerson(req);
    const id = challengeKey(req, school);
    const challenge = await readPrivate(service, 'school-challenges', id);
    requireValue(challenge?.data.verified && !challenge.data.enrollment && challenge.data.expiresAt > Date.now(), 403, 'Verify your school email first.');
    const { addressId, address: sealedAddress } = challenge.data;
    const code = z.string().regex(/^[A-Za-z0-9_-]{24}$/).parse(req.body.code);
    // Each verification email seals the address with a fresh nonce. Tie a
    // retry to this exact verified challenge, person and school. A second
    // verification, even for the same address, cannot reuse the badge.
    const receipt = hash(JSON.stringify([id, addressId, sealedAddress]));
    const verification = await readPrivate(service, 'school-verifications', hash(code));
    requireValue(verification && !verification.data.kind && verification.data.school === school.id && verification.data.expiresAt > Date.now()
        && (!verification.data.consumed || verification.data.receipt === receipt),
    403, 'Request a new QR code from your school.');
    const issuer = await get(service, 'principals', verification.data.issuer);
    requireValue(!issuer.data.disabled, 403);
    if (issuer.data.role !== 'admin') {
        const office = await readPrivate(service, people(school), issuer.id);
        requireValue(office && !office.data.disabled && school.data.administrators.includes(issuer.id), 403);
    }
    const previous = await readPrivate(service, people(school), person);
    requireValue(!previous || (!previous.data.disabled && previous.data.addressId === addressId), 409, 'Contact the school office.');
    if (!verification.data.consumed) {
        await replace(service, 'school-verifications', verification, { ...verification.data, consumed: true, receipt });
    }
    return finishEnrollment(req, school, challenge);
}));

router.post('/members', endpoint(async req => {
    const { school } = await schoolAccess(req, req.body.schoolId, true);
    const { service } = req.provider;
    const members = (await all(service, people(school))).filter(item => !item.data.released);
    return { data: await Promise.all(members.map(async item => ({
        id: item.id, name: await memberName(service, item.data.member), disabled: item.data.disabled,
        administrator: school.data.administrators.includes(item.id), revision: item.revision,
    }))) };
}));

router.post('/member', endpoint(async req => {
    const { school } = await schoolAccess(req, req.body.schoolId, true);
    const { service } = req.provider;
    const member = await get(service, people(school), req.body.id);
    requireValue(!member.data.released && member.id !== perPerson(req) && member.revision === req.body.revision, 409);
    const action = z.enum(['appoint', 'remove', 'disable', 'enable']).parse(req.body.action);
    if (action === 'appoint' || action === 'remove') {
        administrator(req);
        requireValue(!member.data.disabled || action === 'remove', 403);
        await amend(service, 'schools', school.id, data => ({
            ...data, administrators: action === 'appoint' ? [...new Set([...data.administrators, member.id])]
                : data.administrators.filter(id => id !== member.id),
        }));
    } else {
        requireValue(!school.data.administrators.includes(member.id), 403, 'Remove administrator access first.');
        await replace(service, people(school), member, { ...member.data, disabled: action === 'disable' });
    }
}));

async function schoolPublisher(req) {
    const { school } = await schoolAccess(req, req.body.schoolId);
    requireValue(school.data.administrators.includes(perPerson(req)), 403);
    return school;
}

router.post('/events', endpoint(async req => {
    const { school } = await schoolAccess(req, req.body.schoolId);
    const events = await visibleEvents(req.provider.service, school.id);
    return { data: events.map(calendarEntry).sort((a, b) => a.date.localeCompare(b.date)) };
}));

async function saveEvent(req, receipt) {
    const school = await schoolPublisher(req);
    const collection = 'events-' + school.id;
    const { service } = req.provider;
    const revision = z.number().int().nonnegative().parse(req.body.revision);
    const entry = req.body.id ? await get(service, collection, req.body.id) : undefined;
    requireValue(!entry?.data.archived && !entry?.data.preparing && !entry?.data.abandoned, 409);
    if (req.body.remove) {
        requireValue(!receipt && entry && entry.revision === revision, 409);
        const archived = { ...entry.data, archived: true };
        delete archived.media;
        return { data: calendarEntry(await removeWithMedia(service, collection, entry, archived)) };
    }
    const fields = { ...eventFields(req.body), description: text(req.body.description, 4000, true) };
    const key = receipt && hash(JSON.stringify([perPerson(req), receipt, revision, fields]));
    if (entry) {
        if (key && key === entry.data.calendarReceipt) return { receipt };
        requireValue(entry.revision === revision, 409);
        // A feed event may have media. Editing the calendar fields must
        // preserve its attachments, author and original publication time.
        const event = { ...entry.data, id: entry.id, ...fields, createdAt: entry.data.createdAt || Date.now() };
        if (key) event.calendarReceipt = key;
        else delete event.calendarReceipt;
        const saved = await replace(service, collection, entry, event);
        return receipt ? { receipt } : { data: calendarEntry(saved) };
    }

    requireValue(revision === 0, 409);
    const id = receipt ? hash(['calendar', school.id, perPerson(req), receipt].join(':')) : crypto.randomUUID();
    const event = { id, ...fields, createdAt: Date.now() };
    if (!receipt) return { data: calendarEntry(await create(service, collection, id, event)) };
    const saved = await ensure(service, collection, id, () => ({ ...event, calendarReceipt: key }));
    requireValue(!saved.data.archived && saved.data.calendarReceipt === key, 409);
    return { receipt };
}

router.post('/event', endpoint(req => saveEvent(req)));
router.post('/event/submit', limit(30, 60_000, perPerson), endpoint(async req => {
    const receipt = z.uuid().parse(req.body._mutation);
    requireValue(!req.body.remove && (req.body.id === undefined || Boolean(req.body.id)));
    return saveEvent(req, receipt);
}));

module.exports = { router, normalizeDomain, institutionalEmail, schoolPublisher };
