const express = require('express');
const { limit } = require('../middleware/limits');

const router = express.Router();
const { router: hosting, enforcePolicy } = require('./hosting');
router.use('/hosting', hosting);
router.use(enforcePolicy);
router.use(require('./privateAccount').router);
router.use(require('./classes/registry').router);
router.use('/classes', require('./classes/trash'));
router.use('/classes/scheduled', require('./classes/bookings').router);
router.use('/classes', require('./classes/register').router);
router.use('/invitation', require('./classes/access'));
router.use('/ideas', require('./ideas'));
router.use('/family', require('./family'));
router.use('/management', require('./management'));
router.use('/chat', require('./chat'));
router.use('/notifications', require('./notifications').router);
router.use('/schools', require('./schools').router);
router.use('/resources', limit(100, 60_000, req => req.user.userinfo_id), require('./resources').router);

// Never fall through to a Mongo-backed operation if this client is managed.
router.use((req, res) => res.status(404).json({ error: 'Unsupported School Manager operation.' }));
module.exports = router;
