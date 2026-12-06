const express = require('express');
const { Account } = require('../models/Account');
const { UserData, UserInfo } = require('../models/User');
const { Debug } = require('../models/Debug');
const { Session } = require('../models/Session');
const { createSessionToken } = require('../session');
const authenticate = require('../middleware/auth');
const { canStartLegacyLink, migrationWindow } = require('../legacyMigration');
const { oidc, serviceRecords, userClient, seal, unseal, hash, validateIdentity, providerSession } = require('../xcenter');

const router = express.Router();
const transactions = 'login-transactions';
const sessions = 'issuer-sessions';
const issuer = 'https://id.xcenter.it';
const idleMs = 14 * 24 * 60 * 60 * 1000;
const maxAge = migrationWindow;

function fail(res, status, error) {
    return res.status(status).json({ success: false, error });
}

function completePage(res, message, returnUrl) {
    // No provider codes or product tokens are sent to the browser.
    if (returnUrl) return res.redirect(303, returnUrl);
    return res.type('text/plain').send(message);
}

function webReturn(value) {
    if (!value) return undefined;
    const url = new URL(value);
    const allowed = (process.env.XCENTER_WEB_ORIGINS || 'https://schoolmanager.expo.app').split(',');
    if (!allowed.includes(url.origin) || url.pathname !== '/welcome/account/login'
        || url.search || url.hash || url.username || url.password) throw new Error('Invalid web return');
    return url.href;
}

router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    next();
});

router.post('/xcenter/start', authenticate, async (req, res) => {
    try {
        const { challenge, returnUrl, migrate } = req.body;
        let legacyLink;
        if (migrate === true) {
            if (!canStartLegacyLink(req.user, req.session)) {
                return fail(res, 403, 'Verify your legacy account with an email code or a passkey before linking.');
            }
            legacyLink = { accountId: String(req.user.account_id), sessionId: req.session.tokenId,
                verifiedAt: req.session.legacyProofAt.getTime() };
        }
        if (typeof challenge !== 'string' || !/^[a-f0-9]{64}$/.test(challenge)) {
            return fail(res, 400, 'Invalid sign-in proof.');
        }
        const redirect = webReturn(returnUrl);
        const login = await (await oidc()).begin();
        const record = await serviceRecords();
        await record.put(transactions, login.transaction.state, {
            public: false,
            data: {
                challenge, status: 'pending',
                expiresAt: Date.now() + maxAge,
                transaction: seal(login.transaction),
                ...(redirect ? { returnUrl: redirect } : {}),
                ...(legacyLink ? { legacyLink } : {}),
            },
        }, { revision: 0 });
        res.json({ success: true, id: login.transaction.state, browserUrl: login.url.href });
    } catch (error) {
        console.error('X-Center start failed:', error.name);
        fail(res, 503, 'Sign-in is temporarily unavailable.');
    }
});

router.get('/callback', async (req, res) => {
    let record, entry;
    try {
        if (typeof req.query.state !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(req.query.state)) {
            return res.status(400).send('Invalid sign-in transaction.');
        }
        record = await serviceRecords();
        entry = await record.get(transactions, req.query.state);
        const data = entry.data;
        if (data.status !== 'pending' || data.expiresAt < Date.now()) {
            return res.status(400).send('Sign-in expired or already completed.');
        }
        // CAS prevents two callback requests from redeeming the same code.
        const claimed = await record.put(transactions, entry.id, {
            public: false, data: { ...data, status: 'processing' },
        }, { revision: entry.revision });
        entry = { ...entry, revision: claimed.revision };
        const callback = new URL(process.env.XCENTER_REDIRECT_URI);
        callback.search = new URL(req.originalUrl, callback.origin).search;
        const { tokens, identity } = await (await oidc()).complete(callback, unseal(data.transaction));
        validateIdentity(identity);
        await record.put(transactions, entry.id, {
            public: false,
            data: { challenge: data.challenge, status: 'ready', expiresAt: data.expiresAt,
                ...(data.legacyLink ? { legacyLink: data.legacyLink } : {}),
                result: seal({ tokens, identity }) },
        }, { revision: claimed.revision });
        return completePage(res, 'Sign-in complete. Return to School Manager.', data.returnUrl);
    } catch (error) {
        console.error('X-Center callback failed:', error.name);
        return res.status(400).type('text/plain').send('Sign-in could not be completed. Return to School Manager and try again.');
    }
});

async function accountFor(identity, accountId) {
    let account = await Account.findOne({ xcenterIssuer: issuer, xcenterSubject: identity.sub });
    if (account && accountId && String(account._id) !== accountId) {
        throw new Error('This X-Center ID is already linked to another account.');
    }
    if (!account && accountId) {
        account = await Account.findById(accountId);
        if (!account || !account.active || account.locked || account.xcenterSubject) {
            throw new Error('The existing account cannot be linked.');
        }
        const linked = await Account.findOneAndUpdate({
            _id: account._id, active: true, locked: { $ne: true }, xcenterSubject: { $exists: false },
        }, { $set: { xcenterIssuer: issuer, xcenterSubject: identity.sub } }, { new: true });
        if (!linked) throw new Error('Account link changed; please try again.');
        account = linked;
    }

    const email = identity.email.toLowerCase();
    if (!account) {
        // An existing email must be explicitly linked through a legacy session.
        if (await UserInfo.exists({ email })) {
            throw new Error('Sign into your existing School Manager account to migrate it.');
        }
        const userid = 'xid_' + hash(issuer + ':' + identity.sub);
        const dates = { addedAt: new Date().toISOString(), editedAt: Date.now() };
        const userInfo = await UserInfo.findOneAndUpdate({ userid }, {
            $setOnInsert: { userid, name: (identity.given_name || identity.name).slice(0, 30),
                surname: identity.family_name.slice(0, 40),
                email, role: 'student', ...dates },
        }, { upsert: true, new: true, setDefaultsOnInsert: true });
        const userData = await UserData.findOneAndUpdate({ userid }, {
            $setOnInsert: { userid, userInfo: userInfo._id, settings: {}, ...dates },
        }, { upsert: true, new: true, setDefaultsOnInsert: true });
        const debug = await Debug.findOneAndUpdate({ userid }, {
            $setOnInsert: { userid, ...dates },
        }, { upsert: true, new: true, setDefaultsOnInsert: true });
        account = await Account.findOneAndUpdate({ userid }, {
            $setOnInsert: { userid, userData: userData._id, userDebug: debug._id,
                xcenterIssuer: issuer, xcenterSubject: identity.sub, ...dates },
        }, { upsert: true, new: true, setDefaultsOnInsert: true });
    }
    if (!account.active || account.locked) throw new Error('Account unavailable.');
    const [userData, userInfo, debugData] = await Promise.all([
        UserData.findOne({ userid: account.userid }), UserInfo.findOne({ userid: account.userid }),
        Debug.findOne({ userid: account.userid }),
    ]);
    if (!userData || !userInfo || !debugData) throw new Error('Existing account requires repair.');
    return { account, userData, userInfo, debugData };
}

router.post('/xcenter/pickup', async (req, res) => {
    try {
        const { id, verifier } = req.body;
        if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(id)
            || typeof verifier !== 'string' || !/^[a-f0-9]{64}$/.test(verifier)) {
            return fail(res, 400, 'Invalid sign-in proof.');
        }
        const record = await serviceRecords();
        const entry = await record.get(transactions, id);
        const data = entry.data;
        if (data.expiresAt < Date.now() || data.challenge !== hash(verifier)) {
            return fail(res, 403, 'Sign-in expired or proof rejected.');
        }
        if (data.status === 'pending' || data.status === 'processing') {
            return res.status(202).json({ success: false, pending: true });
        }
        if (data.status !== 'ready') return fail(res, 409, 'Sign-in already used.');
        // Claim the transaction before returning or creating a product token.
        await record.delete(transactions, id, { revision: entry.revision });
        const { tokens, identity } = unseal(data.result);
        if (data.legacyLink) {
            const { accountId, sessionId, verifiedAt } = data.legacyLink;
            const stillAuthorized = await Session.exists({
                account_id: accountId, tokenId: sessionId, revokedAt: null, xcenter: false,
                legacyProofAt: new Date(verifiedAt),
                expiresAt: { $gt: new Date() },
            });
            if (!stillAuthorized) return fail(res, 403, 'Verify your legacy account again before linking.');
        }
        const account = await accountFor(validateIdentity(identity), data.legacyLink?.accountId);
        const accessExpiry = Date.now() + Number(tokens.expires_in || 600) * 1000;
        const expiry = new Date(tokens.refresh_token ? Date.now() + idleMs : accessExpiry);
        const result = await createSessionToken({ ...account, req, xcenter: true, expiry });
        await record.put(sessions, result.session.tokenId, {
            public: false, data: { subject: identity.sub, expiry: expiry.getTime(),
                credentials: seal({ tokens, accessExpiry }) },
        }, { revision: 0 });
        res.json({ success: true, token: result.token, userid: account.account.userid });
    } catch (error) {
        console.error('X-Center pickup failed:', error.name);
        fail(res, 409, 'Sign-in could not be completed. If you already have an account, link it from your existing session.');
    }
});

router.get('/xcenter/profile', authenticate, async (req, res) => {
    try {
        const { client, subject } = req.provider || await providerSession(req);
        const profile = validateIdentity(await client.userInfo());
        if (profile.sub !== subject) return fail(res, 403, 'Invalid account identity.');
        res.json({ success: true, profile });
    } catch (error) {
        fail(res, 401, 'X-Center ID connection unavailable.');
    }
});

router.get('/xcenter/avatar', authenticate, async (req, res) => {
    try {
        const { client } = req.provider || await providerSession(req);
        const avatar = await client.avatar();
        const type = avatar.headers.get('content-type');
        if (!type?.startsWith('image/') || !avatar.ok) return fail(res, 404, 'No profile photo.');
        const bytes = Buffer.from(await avatar.arrayBuffer());
        if (bytes.length > 5 * 1024 * 1024) return fail(res, 413, 'Profile photo too large.');
        res.json({ success: true, photo: 'data:' + type.split(';')[0] + ';base64,' + bytes.toString('base64') });
    } catch {
        fail(res, 404, 'Profile photo unavailable.');
    }
});

router.get('/xcenter/friends', authenticate, async (req, res) => {
    try {
        const { client } = req.provider || await providerSession(req);
        const { friends } = await client.friends();
        res.json({ success: true, friends });
    } catch {
        fail(res, 403, 'Friends permission unavailable.');
    }
});

router.post('/xcenter/logout', authenticate, async (req, res) => {
    if (!req.session) return fail(res, 401, 'Not signed in.');
    try {
        await Session.updateOne({ _id: req.session._id }, { $set: { revokedAt: new Date() } });
        if (req.session.xcenter) {
            const record = await serviceRecords();
            const entry = await record.get(sessions, req.session.tokenId);
            const { tokens } = unseal(entry.data.credentials);
            await record.delete(sessions, entry.id, { revision: entry.revision });
            await (await oidc()).revoke(tokens.refresh_token || tokens.access_token,
                tokens.refresh_token ? 'refresh_token' : 'access_token');
        }
        res.json({ success: true });
    } catch (error) {
        fail(res, 503, 'Remote sign-out could not finish. Try again.');
    }
});

module.exports = { router, providerSession };
