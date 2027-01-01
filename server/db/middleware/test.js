const router = require('express').Router();
const authenticate = require('./auth');
const { capabilities } = require('../chatUploads');
const { resourceUploads } = require('../uploadPolicy');

function connectionTest(req, res) {
    res.json({
        success: true,
        authenticated: Boolean(req.user),
        serverTime: Date.now(),
        uploadsEnabled: process.env.ALLOW_UPLOADS === 'true',
        resourceUploadsEnabled: resourceUploads(),
        chatUploadsEnabled: capabilities().maxBytes > 0,
        overrideOnline: process.argv.includes('-o') || process.argv.includes('--force-online'),
    });
}

for (const path of ['/', '/connectiontest']) {
    router.get(path, authenticate, connectionTest);
    router.post(path, authenticate, connectionTest);
}

module.exports = router;
