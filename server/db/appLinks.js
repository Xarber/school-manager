// The OAuth authorization code always goes to the API. Only the empty
// completion URL is handled by the installed Android application.
const returnPath = '/welcome/account/login';
const debugSigner = 'FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C';

function androidReturn() {
    const callback = new URL(process.env.XCENTER_REDIRECT_URI);
    if (callback.protocol !== 'https:' || callback.pathname !== '/api/account/callback') return null;
    return callback.origin + returnPath;
}

function associations(value = process.env.ANDROID_APP_SIGNING_SHA256) {
    const certificates = (value || '').split(',').map(item => item.trim().toUpperCase());
    // The historical debug keystore is not an app identity. Fail closed on
    // incomplete configuration, including a mixed debug/release list.
    if (!certificates.every(item => /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(item) && item !== debugSigner)) return [];
    return [{
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: 'com.xarber.schoolmanager',
            sha256_cert_fingerprints: [...new Set(certificates)] },
    }];
}

function installAppLinks(app) {
    app.get('/.well-known/assetlinks.json', (req, res) => res.json(associations()));
    app.get(returnPath, (req, res) => {
        // Browsers also reach this URL if the user disabled opening links.
        res.set('Referrer-Policy', 'no-referrer');
        res.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
        const italian = req.acceptsLanguages('en', 'it') === 'it';
        const title = italian ? 'Torna a School Manager' : 'Return to School Manager';
        const body = italian ? 'Chiudi questa scheda e completa l’accesso nell’app.'
            : 'Close this tab and finish signing in from the app.';
        res.type('html').send('<!doctype html><html lang="' + (italian ? 'it' : 'en') + '"><meta charset="utf-8">'
            + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>' + title + '</title>'
            + '<main><h1>' + title + '</h1><p>' + body + '</p></main></html>');
    });
}

module.exports = { installAppLinks, androidReturn, associations, returnPath };
