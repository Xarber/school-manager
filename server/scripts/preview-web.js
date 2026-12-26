// SPDX-License-Identifier: AGPL-3.0-only
// Pair only the exported web client. Do not mount the checkout, serve local
// configuration, proxy user sessions or load the original Mongo database.
const path = require('node:path');
const { preview } = require('../../app/scripts/ci/preview');
const { previewAccess, origin } = require('../db/previewAccess');
const { serviceRecords } = require('../db/xcenter');
const school = require('../../app/constants/xcenter.json');

async function main() {
    require('dotenv').config({ path: path.resolve(__dirname, '../.env'), quiet: true });
    if (process.env.XCENTER_CLIENT_ID !== school.clientId || process.env.XCENTER_REDIRECT_URI !== school.callback) {
        throw new Error('Review School Manager registration.');
    }
    const access = previewAccess(await serviceRecords());
    const directory = path.resolve(__dirname, '../../app/.expo/preview');
    const site = await preview(directory, Number(new URL(origin).port), access);
    console.log('School Manager web preview', site.origin);
    const stop = async () => {
        site.close();
        await access.close().catch(() => console.warn('Preview access will expire automatically.'));
    };
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);
}

if (require.main === module) main().catch(error => {
    console.error('Unable to pair the local web preview.', error.code || error.name);
    process.exitCode = 1;
});
