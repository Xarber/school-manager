const jwt = require('jsonwebtoken');
const { hash } = require('./xcenter');

const name = '__Host-schoolmanager';
const cookie = { httpOnly: true, sameSite: 'none', secure: true, path: '/' };

// Tauri loads packaged content at a local origin. These clients can only
// present a bearer proof, never a browser session cookie.
function desktopOrigin(origin) {
    return ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost'].includes(origin);
}

function allowedOrigin(origin) {
    if (desktopOrigin(origin)) return false;
    const allowed = (process.env.XCENTER_WEB_ORIGINS || 'https://schoolmanager.expo.app')
        .split(',').map(value => value.trim());
    return Boolean(origin && allowed.includes(origin));
}

function trustedOrigin(req) {
    const origin = req.get('Origin');
    if (origin) return allowedOrigin(origin);
    // Browsers omit Origin on same-origin GETs. Require Fetch Metadata
    // and an exact configured HTTPS host in that case, never Referer alone.
    return ['GET', 'HEAD'].includes(req.method) && req.get('Sec-Fetch-Site') === 'same-origin'
        && allowedOrigin('https://' + req.get('Host'));
}

function browserRequest(req) {
    return req.get('X-School-Client') === 'web' && trustedOrigin(req);
}

function receiveToken(req) {
    const authorization = req.get('Authorization');
    if (authorization) return /^Bearer ([\w.-]+)$/.exec(authorization)?.[1];
    if (!browserRequest(req)) return;
    const pair = (req.get('Cookie') || '').split(';').map(value => value.trim()).find(value => value.startsWith(name + '='));
    const token = pair?.slice(name.length + 1);
    // The marker is not a credential. It binds a tab to the session it
    // started and must be sent in a custom, CORS-preflighted header.
    if (token && req.get('X-School-Session') === hash(token)) return token;
}

function deliverToken(req, res, token, expiresAt, persistent = false) {
    if (!browserRequest(req)) return token;
    const expires = expiresAt || new Date(jwt.decode(token).exp * 1000);
    res.cookie(name, token, { ...cookie, ...(persistent ? { expires } : {}) });
    return 'web.' + hash(token);
}

function clearCookie(req, res) {
    if (browserRequest(req)) res.clearCookie(name, cookie);
}

module.exports = { desktopOrigin, allowedOrigin, trustedOrigin, browserRequest, receiveToken, deliverToken, clearCookie };
