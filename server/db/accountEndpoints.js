// SPDX-License-Identifier: AGPL-3.0-only
const school = require('../../app/constants/xcenter.json');

// The issuer sends the browser to the website. Only this public registration
// has a separate API origin. Independent schools own their entire callback.
function accountOrigin(redirect) {
    if (redirect === school.callback) return school.api;
    try {
        const { protocol, origin } = new URL(redirect);
        if (protocol === 'https:' && redirect === origin + '/api/account/callback') return origin;
    } catch {
        // Missing configuration must never fall back to a request header.
    }
    return null;
}

module.exports = { accountOrigin };
