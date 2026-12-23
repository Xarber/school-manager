const express = require('express');
const { z } = require('zod');
const { randomUUID } = require('node:crypto');
const { endpoint, requireValue, replace } = require('../records');
const { readPrivate } = require('../privateData');
const { hash, seal } = require('../xcenter');
const { limit } = require('../middleware/limits');

const router = express.Router();
const targets = 'push-targets';
const preferences = 'notification-consent';
const hosts = new Set(['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com']);

function supportedEndpoint(value) {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && hosts.has(url.hostname) && !url.port
            && !url.username && !url.password && !url.hash && url.pathname.length > 10;
    } catch {
        return false;
    }
}

const subscription = z.discriminatedUnion('type', [
    z.object({
        type: z.literal('expo'),
        token: z.string().regex(/^(?:Exponent|Expo)PushToken\[[\w-]{10,180}\]$/),
    }),
    z.object({
        type: z.literal('web'),
        endpoint: z.string().max(2048).refine(supportedEndpoint),
        keys: z.object({
            auth: z.string().regex(/^[\w-]{22}$/),
            p256dh: z.string().regex(/^[\w-]{87}$/),
        }),
    }),
]);

function capabilities() {
    const enabled = process.env.SCHOOL_PUSH_ENABLED === 'true';
    const web = enabled && process.env.WEB_PUSH_SUBJECT && process.env.WEB_PUSH_PRIVATE_KEY
        && process.env.WEB_PUSH_PUBLIC_KEY;
    return { enabled, publicKey: web || null };
}

function binding(req) {
    const { principal } = req.provider;
    requireValue(req.session?.xcenter && req.session.tokenId && !req.user.parent, 403);
    return { owner: principal.id, session: req.session.tokenId, id: hash(req.session.tokenId) };
}

async function current(req, slot) {
    const { client, service } = req.provider;
    const consent = await readPrivate(client, preferences, slot.id);
    const id = consent?.data.endpoint;
    const target = /^[0-9a-f]{64}$/.test(id) ? await readPrivate(service, targets, id) : null;
    const active = target && target.data.owner === slot.owner && target.data.session === slot.session
        && target.data.registration === consent.data.registration;
    return { consent, matching: active ? target : null };
}

async function forget(service, target) {
    if (!target) return;
    try {
        await service.records.delete(targets, target.id, { revision: target.revision });
    } catch (error) {
        if (error.status !== 404) throw error;
    }
}

router.use(limit(30, 60_000, req => req.provider.principal.id));
router.get('/', endpoint(async req => {
    const { matching } = await current(req, binding(req));
    return { ...capabilities(), subscribed: !!matching };
}));

router.post('/subscribe', endpoint(async req => {
    const { enabled, publicKey } = capabilities();
    const slot = binding(req);
    const { client, service } = req.provider;
    const address = subscription.parse(req.body.address);
    const locale = z.enum(['en', 'it']).parse(req.body.locale);
    requireValue(enabled && (address.type !== 'web' || publicKey), 503, 'Notifications are unavailable.');
    const { consent, matching } = await current(req, slot);
    const id = hash(address.type === 'web' ? address.endpoint : address.token);
    if (req.body.rotate) requireValue(matching, 409, 'Notification permission changed.');
    if (matching?.id === id && matching.data.locale === locale
        && matching.data.fingerprint === hash(JSON.stringify(address))) return { subscribed: true };

    // The user's private container holds consent. Only a sealed transport
    // address tied to this exact session is usable by the delivery worker.
    const registration = randomUUID();
    const existing = await readPrivate(service, targets, id);
    const grant = { endpoint: id, registration, grantedAt: Date.now() };
    if (matching && matching.id !== id) await forget(service, matching);
    const updated = await replace(client, preferences, consent || { id: slot.id, revision: 0 }, grant);
    try {
        await replace(service, targets, existing || { id, revision: 0 }, {
            registration, owner: slot.owner, session: slot.session, locale, address: seal(address),
            fingerprint: hash(JSON.stringify(address)), createdAt: grant.grantedAt,
        });
    } catch (error) {
        // Keep a previous working device when a concurrent update wins.
        await replace(client, preferences, updated, matching?.id === id ? consent.data : { revokedAt: Date.now() });
        throw error;
    }
    return { subscribed: true };
}));

router.post('/unsubscribe', endpoint(async req => {
    const { client, service } = req.provider;
    const { consent, matching } = await current(req, binding(req));
    await forget(service, matching);
    if (consent && !consent.data.revokedAt) await replace(client, preferences, consent, { revokedAt: Date.now() });
    return { subscribed: false };
}));

module.exports = { router, capabilities, supportedEndpoint, targets, forget };
