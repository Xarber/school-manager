module.exports = (req, res, next) => {
    if (!req.user) return res.status(401).json({ code: 'SESSION_EXPIRED', error: req.t('errors.invalid_token') });
    next();
};
