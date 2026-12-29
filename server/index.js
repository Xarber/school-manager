const express = require('express');
const mongoose = require('mongoose');
const MongoMemoryServer = require('mongodb-memory-server').MongoMemoryServer;
const dotenv = require('dotenv');
const cors = require("cors");
const i18n = require("i18n");
const path = require('path');
if (require.main === module) dotenv.config({ quiet: true });

const useLocalDB = process.argv.includes("-l") || process.argv.includes("--local");
let mongod;

const branch = process.env.BRANCH;

i18n.configure({
    locales: ['en', 'it'],
    defaultLocale: 'en',
    directory: path.join(__dirname, 'locales'),
    objectNotation: true,
    autoReload: process.env.RELOAD_LOCALES === 'true',
    updateFiles: false,
    api: {
        '__': 't',
        '__n': 'tn'
    }
});

const paths = require('./db/routes/paths.js');

const auth = require("./db/middleware/auth");
const { withMessageBudget } = require('./db/recordFetch');
const { createFeedQueue } = require('./db/feedQueue');
const { createBookingQueue } = require('./db/examBookings');
const authEnforce = require("./db/middleware/authenforce.js");
const { validLegacyRead } = require('./db/legacyMigration');
const { legacyWrite, parallel } = require('./db/legacyRollout');
const { checkSourceFiles } = require('./db/legacyFiles');
const { legacyClassroom } = require('./db/legacyClassroom');
const { fromPreview, approvePreview } = require('./db/previewAccess');
const { checkRollout, sourceRevision } = require('./db/accountEndpoints');
const debugTest = require("./db/middleware/test");
const locales = require("./db/middleware/locales.js");

const userRoutes = require('./db/routes/users');
const accountRoutes = require('./db/routes/account');
const { router: xcenterRoutes } = require('./db/routes/xcenter');
const debugRoutes = require('./db/routes/debug');
const authRoutes = require('./db/routes/auth');

const classesRoutes = require('./db/routes/classes/classes');
const comunicationsRoutes = require('./db/routes/classes/comunications');
const gradesRoutes = require('./db/routes/classes/grades');
const homeworkRoutes = require('./db/routes/classes/homework');
const lessonsRoutes = require('./db/routes/classes/lessons');
const scheduledRoutes = require('./db/routes/classes/scheduled');
const materialsRoutes = require('./db/routes/classes/materials');
const subjectsRoutes = require('./db/routes/classes/subjects');
const invitationRoutes = require('./db/routes/invitation');
const uploadRoutes = require('./db/routes/db/upload');
const passkeyRoutes = require('./db/routes/passkeys');
const managedRoutes = require('./db/routes/managed');
const { desktopOrigin, allowedOrigin, trustedOrigin } = require('./db/webSession');
const { installAppLinks } = require('./db/appLinks');
const { configuredServer } = require('./db/serverIdentity');
const { serverChallenge } = require('./db/routes/hosting');
const { limit } = require('./db/middleware/limits');
const crypto = require('node:crypto');
const { requestMetrics } = require('./db/metrics');

async function connectDB() {
    let mongoDBuri = process.env.MONGODB_URI
    if (useLocalDB) {
        let port = Number(paths.dbPort) + 1;
        port = (port > 65535) ? 65534 : port;
        mongod = await MongoMemoryServer.create({
            instance: {
                dbPath: "./db/files/mongo",
                port
            }
        });
        mongoDBuri = mongod.getUri();
        console.warn("[DB] Using the local development database.");
    }

    if (!mongoDBuri) return;
    await mongoose.connect(mongoDBuri, {
        dbName: `schoolmanager-${branch}`,
        appName: "SchoolManager-API",
        // An API preview must not modify indexes on the original database.
        ...(process.env.LEGACY_ROLLOUT ? { autoCreate: false, autoIndex: false } : {}),
    });
}

async function disconnectDB() {
    try {
        await mongoose.disconnect();
    } catch {
        console.warn("The legacy database did not close cleanly.");
    }

    if (useLocalDB) try {
        await mongod.stop();
    } catch {
        console.warn("The legacy database did not close cleanly.");
    }
}

function createApp({ authenticate = auth, hosting = configuredServer(), identity = require('./db/xcenter'), sendMail = require('./db/mail').sendMail } = {}) {
    const app = express();
    const revision = sourceRevision();
    app.locals.identity = identity;
    app.locals.reserveExam = createBookingQueue();
    app.locals.metrics = requestMetrics();
    app.locals.hosting = hosting;
    app.locals.sendMail = sendMail;
    app.disable('x-powered-by');
    // Use the nearest forwarded address on Render's managed ingress. Never
    // use an arbitrary client-supplied prefix as the rate-limit identity.
    if (process.env.RENDER === 'true' && process.env.RENDER_SERVICE_TYPE === 'web') app.set('trust proxy', 1);
    else if (process.env.TRUST_LOCAL_PROXY === 'true') app.set('trust proxy', 'loopback');
    app.use((req, res, next) => {
        const finishRequest = app.locals.metrics.start();
        const requestId = crypto.randomUUID();
        const started = Date.now();
        res.set('X-Request-ID', requestId);
        res.set('Cache-Control', 'private, no-store');
        res.set('X-Content-Type-Options', 'nosniff');
        res.once('close', () => finishRequest(0));
        res.once('finish', () => {
            finishRequest(res.statusCode);
            if (res.statusCode < 500 && process.env.REQUEST_LOGS !== 'true') return;
            console.info(JSON.stringify({
                time: new Date().toISOString(), level: res.statusCode >= 500 ? 'error' : 'info',
                service: 'school-manager', version: require('./package.json').version,
                deployment: revision || 'local', requestId,
                operation: req.method + ' ' + (req.route?.path || 'other'),
                status: res.statusCode, durationMs: Date.now() - started,
            }));
        });
        next();
    });
    installAppLinks(app);
    app.get('/.well-known/school-manager', cors({ origin: '*', credentials: false }), limit(100), serverChallenge);
    app.use(i18n.init);
    app.use(cors((req, done) => {
        const origin = req.get('Origin');
        const desktop = desktopOrigin(origin);
        done(null, { origin: !origin || desktop || allowedOrigin(origin) || fromPreview(req), credentials: !desktop });
    }));
    const previewLimit = limit(240);
    app.use((req, res, next) => fromPreview(req)
        ? previewLimit(req, res, () => approvePreview(req, res, next).catch(next)) : next());
    app.use((req, res, next) => {
        if (desktopOrigin(req.get('Origin')) && req.get('X-School-Client') !== 'web') return next();
        if ((req.get('Origin') || req.get('X-School-Client') === 'web') && !trustedOrigin(req)) {
            return res.status(403).json({ error: 'Unrecognized application origin.' });
        }
        next();
    });
    app.use(express.json());
    app.use(locales);
    app.use(debugTest);  // Debug middleware for metrics and testing
    app.use('/api/account', xcenterRoutes);
    app.get('/health/live', (req, res) => res.json({ ok: true, service: 'school-manager',
        version: require('./package.json').version, commit: revision }));
    app.get('/health/ready', limit(15), async (req, res) => {
        try {
            const { serviceRecords } = app.locals.identity;
            const records = await serviceRecords();
            await records.list('health', { signal: AbortSignal.timeout(4500) });
            if (process.env.MONGODB_URI && mongoose.connection.readyState !== 1) throw new Error();
            res.json({ ok: true });
        } catch {
            res.status(503).json({ ok: false });
        }
    });
    const legacyAvailable = (req, res, next) => mongoose.connection.readyState === 1
        ? next() : res.status(503).json({ error: 'Legacy access is unavailable on this server.' });
    app.use('/api/auth', legacyAvailable, authRoutes);

    // Include the two session lookups in the timeline's read budget.
    const enterFeed = createFeedQueue();
    app.post('/api/chat/messages', (req, res, next) => {
        if (req.body?.kind === 'school' || req.body?.kind === 'class') res.locals.enterFeed = enterFeed;
        withMessageBudget(next);
    });
    app.use(authenticate);
    app.use('/api/passkeys', legacyAvailable, limit(60), (req, res, next) => {
        if (req.provider) return res.status(403).json({ error: 'Manage credentials in X-Center ID.' });
        next();
    }, passkeyRoutes);
    app.use(authEnforce);

    app.use('/api', (req, res, next) => req.provider ? managedRoutes(req, res, next) : next());
    app.use((req, res, next) => {
        if (req.path.endsWith('/get') && /^\/api\/(?:classes|users|upload)\//.test(req.path) &&
            !validLegacyRead(req.body)) return res.status(400).json({ error: req.t('errors.bad_request') });
        if (req.user.parent && !req.path.endsWith('/get')) return res.sendStatus(403);
        if (!req.path.endsWith('/get') && !req.path.startsWith('/api/account/sessions')) {
            return legacyWrite(req, res, next);
        }
        next();
    });
    app.use('/api', legacyClassroom);
    app.use('/api/account', accountRoutes);  // todo: Delete account
    app.use('/api/users', userRoutes);  // Mount routes

    app.use('/api/debug', debugRoutes);

    app.use('/api/classes', classesRoutes);
    app.use('/api/classes/comunications', comunicationsRoutes);
    app.use('/api/classes/grades', gradesRoutes);
    app.use('/api/classes/homework', homeworkRoutes);
    app.use('/api/classes/lessons', lessonsRoutes);
    app.use('/api/classes/scheduled', scheduledRoutes);
    app.use('/api/classes/materials', materialsRoutes);
    app.use('/api/classes/subjects', subjectsRoutes);
    app.use('/api/invitation', invitationRoutes);
    app.use('/api/upload', uploadRoutes);

    // Invalid URL
    app.use((req, res) => {
        res.status(404).json({ error: req.t("errors.invalid_endpoint") });
    });

    app.use((error, req, res, next) => {
        if (res.headersSent) return next(error);
        const status = error.type === 'entity.parse.failed' ? 400 : error.status === 413 ? 413 : 503;
        res.status(status).json({ error: status === 503 ? 'Service temporarily unavailable.' : 'Invalid request.' });
    });
    return app;
}

async function startServer() {
    if (!process.env.JWT_SECRET) throw new Error('Missing product signing configuration.');
    const app = createApp();
    await checkRollout(process.env, app.locals.identity);
    await connectDB();
    if (parallel()) await checkSourceFiles();
    return app.listen(paths.dbPort, () => {
        console.warn(`Server is running on port ${paths.dbPort}.`);
    });
}

if (require.main === module) {
    startServer().then(server => {
        require('./db/pushWorker').startNotifications(server);
        require('./db/expiry').startExpiration(server);
        for (const signal of ['SIGINT', 'SIGTERM']) {
            process.once(signal, () => server.close(() => void disconnectDB()));
        }
    }).catch(async () => {
        console.error('School Manager startup failed. Check service and legacy database configuration.');
        process.exitCode = 1;
        await disconnectDB();
    });
}

module.exports = { createApp };
