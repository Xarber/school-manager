const jwt = require('jsonwebtoken');
const { hash } = require('./xcenter');
const { approvedPreview, origin: previewOrigin } = require('./previewAccess');

const name = '__Host-schoolmanager';
// The established Expo web host and API are on different sites. Bind the
// session to the top-level site on browsers that support partitioned cookies.
const cookie = { httpOnly: true, sameSite: 'none', secure: true, path: '/', partitioned: true };

// Tauri loads packaged content at a local origin. These clients can only
// present a bearer proof, never a browser session cookie.
function desktopOrigin(origin) {
    return ['tauri://localhost', 'http://tauri.localhost', 'https://tauri.localhost'].includes(origin);
}

function allowedOrigin(origin) {
    if (desktopOrigin(origin) || origin === previewOrigin) return false;
    const allowed = (process.env.XCENTER_WEB_ORIGINS || 'https://schoolmanager.expo.app')
        .split(',').map(value => value.trim());
    return Boolean(origin && allowed.includes(origin));
}

function trustedOrigin(req) {
    const origin = req.get('Origin');
    if (origin) return allowedOrigin(origin) || approvedPreview(req);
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
    const marker = req.get('X-School-Session');
    if (!/^[a-f0-9]{64}$/.test(marker || '')) return;
    // During an upgrade a browser may send both the previous and the
    // partitioned cookie. Only accept the session selected by this tab.
    for (const pair of (req.get('Cookie') || '').split(';')) {
        const value = pair.trim();
        if (!value.startsWith(name + '=')) continue;
        const token = value.slice(name.length + 1);
        if (token && hash(token) === marker) return token;
    }
}

function deliverToken(req, res, token, expiresAt, persistent = false) {
    if (!browserRequest(req)) return token;
    const expires = expiresAt || new Date(jwt.decode(token).exp * 1000);
    res.cookie(name, token, { ...cookie, ...(persistent ? { expires } : {}) });
    return 'web.' + hash(token);
}

function clearCookie(req, res) {
    if (!browserRequest(req)) return;
    res.clearCookie(name, { ...cookie, partitioned: false });
    res.clearCookie(name, cookie);
}

module.exports = { desktopOrigin, allowedOrigin, trustedOrigin, browserRequest, receiveToken, deliverToken, clearCookie };
