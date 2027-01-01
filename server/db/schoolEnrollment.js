// SPDX-License-Identifier: AGPL-3.0-only
const { randomUUID } = require('node:crypto');
const { z } = require('zod');
const { hash, unseal } = require('./xcenter');
const { all, ensure, get, replace, requireValue } = require('./records');
const { readPrivate } = require('./privateData');
const { memberName } = require('./principals');
const { schoolAccess } = require('./schoolAccess');

const claims = 'school-memberships';
const reviews = 'school-transfers';
const people = school => 'school-people-' + school.id;
const conflict = 'Contact the school office.';
const day = 24 * 60 * 60_000;

// A request must come from the mailbox challenge, never a search by email.
// Keep one current review per address. Another applicant cannot replace it.
async function requestTransfer(req, school, claim, proof) {
    const { service, principal } = req.provider;
    const id = hash('transfer:' + proof.addressId);
    const now = Date.now();
    const previous = await readPrivate(service, reviews, id);
    if (previous && (previous.data.approvedBy || previous.data.expiresAt > now)) {
        requireValue(previous.data.to === principal.id && !previous.data.denied, 409, conflict);
        return;
    }
    const owner = await readPrivate(service, people(school), claim.data.principal);
    requireValue(!owner?.data.disabled, 409, conflict);
    await replace(service, reviews, previous || { id, revision: 0 }, {
        // Recreated records can reuse a revision. Bind a decision to this
        // applicant and this request even when the address stays the same.
        requestId: randomUUID(), schoolId: school.id, address: proof.address, addressId: proof.addressId,
        from: claim.data.principal, to: principal.id, claimRevision: claim.revision,
        requestedAt: now, expiresAt: now + day,
    });
}

async function finishEnrollment(req, school, challenge) {
    const { service, client, principal } = req.provider;
    const person = principal.id;
    const { addressId, address, transferId, enrollment } = challenge.data;
    const previous = await readPrivate(service, people(school), person);
    requireValue(!previous || ((!previous.data.disabled || previous.data.released)
        && previous.data.addressId === addressId), 409, conflict);

    // One conditional insert wins even if two accounts prove the same
    // mailbox concurrently. The private document never grants access.
    const claim = await ensure(service, claims, addressId, () => ({
        principal: person, schoolId: school.id, verifiedAt: Date.now(),
    }));
    requireValue(claim.data.schoolId === school.id, 409, conflict);
    if (claim.data.principal !== person) {
        requireValue(enrollment, 409, conflict);
        await requestTransfer(req, school, claim, challenge.data);
        await service.records.delete('school-challenges', challenge.id, { revision: challenge.revision });
        return { joined: false, review: true };
    }

    // A code issued before the handover cannot activate the new owner.
    requireValue(!claim.data.transferId || transferId === claim.data.transferId, 403, 'Request a fresh email code.');
    requireValue(!previous?.data.released || claim.revision > previous.data.releasedRevision, 409, conflict);
    const email = unseal(address);
    const prior = await readPrivate(client, 'schools', school.id);
    const existingTime = previous && !previous.data.released ? previous.data.verifiedAt : undefined;
    const verifiedAt = existingTime ?? claim.data.verifiedAt ?? Date.now();
    if (prior?.data.email !== email || prior.data.verifiedAt !== verifiedAt || prior.data.name !== school.data.name) {
        await replace(client, 'schools', prior || { id: school.id, revision: 0 }, {
            ...prior?.data, schoolId: school.id, name: school.data.name, email, verifiedAt,
        });
    }

    // Publish last. A failed private write can be resumed with the verified
    // challenge. Only a new approved handover can revive a former holder.
    const data = { member: req.user.userinfo_id, addressId, verifiedAt, disabled: false };
    const member = previous?.data.released
        ? await replace(service, people(school), previous, data)
        : await ensure(service, people(school), person, () => data);
    requireValue(member.data.addressId === addressId && !member.data.disabled, 409, conflict);
    await service.records.delete('school-challenges', challenge.id, { revision: challenge.revision });
    return { id: school.id, joined: true };
}

async function displayName(service, person) {
    const account = await get(service, 'principals', person);
    const { name, surname, username } = await memberName(service, account.data.userInfoId);
    return { name, surname, username };
}

async function transfers(req) {
    const { school } = await schoolAccess(req, req.body.schoolId, true);
    const { service, principal } = req.provider;
    const list = (await all(service, reviews)).filter(({ data }) =>
        data.schoolId === school.id && !data.denied && (data.approvedBy || data.expiresAt > Date.now()));
    const data = [];
    for (const review of list) {
        const { from, to, address, approvedBy } = review.data;
        if ([from, to].includes(principal.id)) continue;
        data.push({
            id: review.id, requestId: review.data.requestId, revision: review.revision,
            approved: !!approvedBy, email: unseal(address),
            from: await displayName(service, from), to: await displayName(service, to),
        });
    }
    return { data };
}

async function decideTransfer(req) {
    const { school } = await schoolAccess(req, req.body.schoolId, true);
    const { service, principal } = req.provider;
    let review = await readPrivate(service, reviews, z.string().regex(/^[a-f0-9]{64}$/).parse(req.body.id));
    const approve = z.boolean().parse(req.body.approve);
    requireValue(review && review.data.schoolId === school.id && review.revision === req.body.revision
        && review.data.requestId === req.body.requestId && !review.data.denied && (review.data.approvedBy || review.data.expiresAt > Date.now()), 409);
    const { from, to, addressId, claimRevision, requestId } = review.data;
    requireValue(![from, to].includes(principal.id), 403);
    if (!approve) {
        requireValue(!review.data.approvedBy, 409);
        await replace(service, reviews, review, {
            schoolId: school.id, denied: true, expiresAt: review.data.expiresAt,
        });
        return;
    }

    const claim = await get(service, claims, addressId);
    requireValue(claim.data.schoolId === school.id, 409);
    if (claim.data.principal === to && claim.data.transferId === requestId && review.data.approvedBy) {
        // The last write succeeded but the server lost the receipt.
        await service.records.delete(reviews, review.id, { revision: review.revision });
        return;
    }
    requireValue(claim.data.principal === from && claim.revision === claimRevision, 409);
    const previous = await readPrivate(service, people(school), from);
    const other = await readPrivate(service, people(school), to);
    requireValue(!previous || previous.data.addressId === addressId, 409);
    requireValue(!other || (other.data.released && other.data.addressId === addressId), 409);
    requireValue(!school.data.administrators.includes(from) && !school.data.administrators.includes(to), 409,
        'Remove school administrator privileges before transferring this address.');
    requireValue(!(await get(service, 'principals', to)).data.disabled, 403);

    // A decision locks this review before either membership changes. An
    // interrupted handover remains resumable. Never enable both accounts
    // or copy private data, school privileges or account credentials.
    if (!review.data.approvedBy) {
        requireValue(!previous?.data.disabled, 409);
        review = await replace(service, reviews, review, {
            ...review.data, approvedBy: principal.id, approvedAt: Date.now(), expiresAt: null,
        });
    }
    if (!previous?.data.disabled) {
        // The first holder may have lost connectivity after reserving the
        // mailbox. A conditional marker blocks a late first roster insert.
        const holder = previous?.data || {
            member: (await get(service, 'principals', from)).data.userInfoId, addressId,
        };
        await replace(service, people(school), previous || { id: from, revision: 0 }, {
            ...holder, disabled: true, released: requestId, releasedRevision: claim.revision,
        });
    } else {
        requireValue(previous.data.released === requestId, 409);
    }
    const now = Date.now();
    await replace(service, claims, claim, {
        schoolId: school.id, principal: to, transferredAt: now, verifiedAt: now,
        transferId: requestId, approvedBy: review.data.approvedBy,
    });
    await service.records.delete(reviews, review.id, { revision: review.revision });
}

module.exports = { people, finishEnrollment, transfers, decideTransfer };
