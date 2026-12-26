// SPDX-License-Identifier: AGPL-3.0-only
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const assert = require("node:assert/strict");
const { writeAccountReturn } = require("./account-return");
const { offlineAssets } = require("./offline-assets");
const { releaseSummary } = require("./release-data");
const draft = require("../../data/releaseDraft.json");

const app = path.resolve(__dirname, "../..");
const worker = fs.readFileSync(path.join(app, "public/service-worker.js"), "utf8");
const marker = "const SHELL = null;";
const digest = value => crypto.createHash("sha256").update(value);
const origin = "https://schoolmanager.expo.app";
const always = [
    "index.html", "manifest.webmanifest", "manifest-en.json", "manifest-it.json",
    "images/altdirect.png", "images/obtainium.png",
    "icons/school.svg", "icons/school-192.png", "icons/school-512.png", "icons/school-night.png",
    "icons/school-apple-touch.png", "icons/school-favicon.png", "icons/school-maskable-512.png", "icons/school-mono.png",
];

function publicAsset(filename) {
    if (filename.includes("..") || /[?#\\%]/.test(filename) || filename.split("/").some(part => part.startsWith("."))) return false;
    // Tauri packages the desktop frames in its binary. An installed
    // browser needs only the two responsive web sizes, even when offline.
    if (/^assets\/assets\/images\/tour-\w+-(?!webDesktop-|webMobile-)/.test(filename)) return false;
    return always.includes(filename) || filename === "favicon.ico"
        || /^_expo\/static\/(?:js|css)\/[\w./@+\[\]-]+\.(?:js|css)$/.test(filename)
        || /^assets\/[\w./@+-]+\.(?:png|webp|svg|jpe?g|woff2?|ttf|otf|gif|wasm|bin|avif)$/i.test(filename);
}

function pageMetadata(html, identity) {
    if (html.includes('name="school-manager"')) return html;
    const { revision, deployment } = identity;
    if (revision) assert.match(revision, /^[a-f0-9]{40}$/);
    if (deployment) assert.match(deployment, /^[a-z0-9]{4,24}$/);
    const metadata = [
        '<meta name="school-manager" content="' + draft.identity + '">',
        ...(revision ? ['<meta name="school-manager-revision" content="' + revision + '">'] : []),
        ...(deployment ? ['<meta name="school-manager-deployment" content="' + deployment + '">'] : []),
        '<title>School Manager</title>',
        '<meta name="description" content="Plan your timetable, homework, lessons and oral exams. Start offline or join a shared class with X-Center ID.">',
        '<meta name="theme-color" content="#5543bd">',
        '<meta name="application-name" content="School Manager">',
        '<meta name="apple-mobile-web-app-title" content="School Manager">',
        '<meta name="apple-mobile-web-app-capable" content="yes">',
        '<meta name="mobile-web-app-capable" content="yes">',
        '<meta property="og:title" content="School Manager">',
        '<meta property="og:description" content="One agenda for lessons, study sessions, homework and exams.">',
        '<meta property="og:image" content="' + origin + '/images/banner/Dark.png">',
        '<meta name="twitter:card" content="summary_large_image">',
        '<link rel="manifest" href="/manifest.webmanifest">',
        '<link rel="apple-touch-icon" href="/icons/school-apple-touch.png">',
    ];
    // Expo's single-page export generates its own index document.
    return html.replace(/<title>.*?<\/title>/i, "")
        .replace(/<meta name="viewport"[^>]+>/i, '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">')
        .replace(/<\/head>/i, metadata.join("\n") + "\n</head>")
        .replace(/<body([^>]*)>/i, '<body$1><noscript>School Manager needs JavaScript to display your agenda. '
            + '<a href="https://github.com/Xarber/school-manager#readme">Quick-start guide</a></noscript>');
}

function prepare(input, identity = {}) {
    assert.ok(input.has("index.html") && worker.includes(marker), "Missing index or worker template");
    const html = pageMetadata(input.get("index.html").toString("utf8"), identity);
    assert.ok(html.includes('name="school-manager"') && /<script\b[^>]*src=/i.test(html), "Missing web entry point");
    input.set("index.html", Buffer.from(html));
    const files = [];
    const assigned = [];
    let total = 0;
    for (const filename of [...input.keys()].filter(publicAsset).sort()) {
        const bytes = input.get(filename);
        const url = new URL("/" + filename, origin);
        assert.equal(url.origin, origin);
        const integrity = "sha256-" + digest(bytes).digest("base64");
        // The default and the corner gesture are available offline to
        // everyone. Do not include account-only filenames in the shell.
        if (/^assets\/assets\/icons\/icon-(?!default\/|exams\/)/.test(filename)) {
            const stamp = /\.([a-f0-9]{32})\.png$/.exec(filename);
            assert.ok(stamp, "Expected a versioned icon asset");
            assigned.push([stamp[1], integrity]);
            continue;
        }
        total += bytes.length;
        files.push([url.pathname, integrity]);
    }
    for (const entry of always) assert.ok(input.get(entry)?.length, "Missing " + entry);
    const allowed = new Set(files.map(item => item[0]));
    for (const match of html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="([^"]+)"[^>]*>/gi)) {
        const url = new URL(match[1], origin);
        if (url.origin === origin && /\.(?:css|js)$/.test(url.pathname)) {
            assert.ok(allowed.has(url.pathname) && !url.search, "Missing web chunk " + url.pathname);
        }
    }
    const notes = releaseSummary();
    const { packs, downloads } = offlineAssets(files, input);
    const requests = files.length + packs.length - packs.reduce((sum, pack) => sum + pack.members.length, 0);
    const { web } = require("../../../config/performance-budgets.json");
    assert.ok(requests <= web.offlineInstallRequests, "Review the PWA installation request budget");
    const manifest = { notes, files, assigned, packs };
    const id = digest(worker + JSON.stringify(manifest)).digest("hex").slice(0, 24);
    const code = worker.replace(marker, () => "const SHELL = " + JSON.stringify({ id, ...manifest }) + ";");
    return { html, code, id, files, total, downloads, requests };
}

function readAssets(directory) {
    const root = path.resolve(directory);
    const files = new Map();
    for (const entry of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const full = path.join(entry.parentPath, entry.name);
        const filename = path.relative(root, full).split(path.sep).join("/");
        // Router splits dynamic paths into [id], [page] and [action] files.
        // Fail the export if Expo ever emits a new, unrecognized route name.
        if (filename.startsWith("_expo/static/") && /\.(js|css)$/.test(filename)) {
            assert.ok(publicAsset(filename), "Uncached Expo route " + filename);
        }
        if (publicAsset(filename)) files.set(filename, fs.readFileSync(full));
    }
    return files;
}

function verifyBadgeReader(files) {
    const { ZXING_WASM_SHA256 } = require("barcode-detector");
    const readers = [...files.keys()].filter(file => /(?:^|\/)zxing_reader\.[a-f0-9]{32}\.wasm$/.test(file));
    assert.equal(readers.length, 1, "Missing or ambiguous local badge reader");
    assert.equal(digest(files.get(readers[0])).digest("hex"), ZXING_WASM_SHA256,
        "Badge reader differs from the locked camera dependency");
}

function write(directory) {
    const root = path.resolve(directory);
    const files = readAssets(root);
    verifyBadgeReader(files);
    const result = prepare(files, {
        revision: process.env.BUILD_COMMIT || process.env.GITHUB_SHA, deployment: process.env.SCHOOL_DEPLOYMENT,
    });
    writeAccountReturn(root);
    for (const [url, bytes] of result.downloads) fs.writeFileSync(path.join(root, url.slice(1)), bytes);
    fs.writeFileSync(path.join(root, "index.html"), result.html);
    fs.writeFileSync(path.join(root, "service-worker.js"), result.code);
    console.log(JSON.stringify({ shell: result.id, files: result.files.length, bytes: result.total, requests: result.requests }));
}

if (require.main === module) write(process.argv[2] || path.join(app, "dist"));
module.exports = { prepare, publicAsset, readAssets, always, releaseSummary, verifyBadgeReader };
