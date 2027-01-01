const jwt = require('jsonwebtoken');
const { Session } = require('../models/Session');
const { Account } = require('../models/Account');
const { authenticateProvider } = require('../providerSessions');
const { hasLegacyDatabase } = require('../principals');
const { RequestError } = require('../records');
const { receiveToken, deliverToken, browserRequest } = require('../webSession');
const { readPrivate } = require('../privateData');
const { slowPolling } = require('../feedQueue');

module.exports = async (req, res, next) => {
    if (req.user) return next();
    const token = receiveToken(req);
    if (!token) return next();

    let decoded;
    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
        if (typeof decoded.session_id !== 'string') return next();
    } catch {
        return next();
    }

    try {
        if (decoded.xcenter) {
            if (decoded.iss !== 'school-manager' || decoded.aud !== 'school-manager-api') return next();
            // Only signed requests can occupy a feed slot. Resolve the
            // current session and all permissions after the wait.
            if (res.locals?.enterFeed) {
                if (!await res.locals.enterFeed(decoded.principal, res)) {
                    if (res.destroyed) return;
                    return res.status(503).json({
                        code: 'STORAGE_BUSY', error: 'The feed is busy. Try again shortly.', slowPolling: slowPolling(res),
                    });
                }
                if (res.destroyed) return;
                if (decoded.exp !== undefined && decoded.exp <= Date.now() / 1000) return next();
            }
            const sessionOnly = req.baseUrl === '/api/account' && req.method === 'POST'
                && ['/xcenter/start', '/xcenter/logout'].includes(req.path);
            const authorized = await authenticateProvider(decoded, req.app.locals.identity, sessionOnly);
            if (authorized.session.renewed && browserRequest(req)) {
                deliverToken(req, res, token, authorized.session.expiresAt, true);
            }
            Object.assign(req, authorized);
            return next();
        }
        if (!hasLegacyDatabase()) return next();
        const session = await Session.findOne({
            tokenId: decoded.session_id, account_id: decoded.account_id, revokedAt: null,
            expiresAt: { $gt: new Date() },
        });
        if (!session || session.xcenter) return next();
        const account = await Account.findById(decoded.account_id).select('active locked xcenterSubject');
        if (!account || account.locked || !account.active || account.xcenterSubject) return next();

        if (process.env.XCENTER_DATABASE_KEY) {
            const owner = await readPrivate({ records: await req.app.locals.identity.serviceRecords() }, 'legacy-owners', decoded.account_id);
            if (owner) return next();
        }
        req.session = session;
        req.user = decoded;
        next();
    } catch (error) {
        if (error instanceof RequestError && [401, 404].includes(error.status)) return next();
        if (error.code === 'REAUTHORIZE') {
            if (req.baseUrl === '/api/account' && req.path === '/xcenter/connection' && req.method === 'GET') {
                return res.json({ success: true, status: 'email_reauthorization_required' });
            }
            return res.status(403).json({ code: 'REAUTHORIZE', error: 'Check the permissions for this account.' });
        }
        return res.status(503).json({ error: 'Account service is temporarily unavailable.' });
    }
};
