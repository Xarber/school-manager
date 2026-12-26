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

function sourceRevision(config = process.env) {
    const revision = config.RENDER_GIT_COMMIT || config.BUILD_COMMIT || '';
    return /^[a-f0-9]{40}$/i.test(revision) ? revision : null;
}

// During a live transition Render must keep the previous process serving
// traffic if either database or the exact identity registration is missing.
async function checkRollout(config, identity) {
    if (!config.LEGACY_ROLLOUT) return;
    if (config.LEGACY_ROLLOUT !== 'parallel' || !config.MONGODB_URI || !config.BRANCH ||
        !config.XCENTER_DATABASE_KEY || !config.XCENTER_CLIENT_SECRET ||
        config.XCENTER_CLIENT_ID !== school.clientId || config.XCENTER_REDIRECT_URI !== school.callback) {
        throw new Error('Review the account rollout configuration.');
    }
    const records = await identity.serviceRecords();
    await records.list('health', { signal: AbortSignal.timeout(10000) });
    await identity.oidc();
}

module.exports = { accountOrigin, sourceRevision, checkRollout };
