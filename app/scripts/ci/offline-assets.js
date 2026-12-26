// SPDX-License-Identifier: AGPL-3.0-only
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { extname } = require("node:path");

const types = {
    js: "text/javascript", css: "text/css", html: "text/html", json: "application/json",
    webmanifest: "application/manifest+json", png: "image/png", svg: "image/svg+xml",
    jpg: "image/jpeg", jpeg: "image/jpeg", ico: "image/x-icon", webp: "image/webp",
    woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", wasm: "application/wasm",
    bin: "application/octet-stream", gif: "image/gif", avif: "image/avif",
};

// A cold visit used to request every route, icon and screenshot separately.
// Concatenate only the small public files already approved for installation.
// Large bundles retain HTTP compression. The worker needs no archive library.
function offlineAssets(files, input) {
    const packs = [];
    const downloads = new Map();
    const parts = [];
    let members = [];
    let length = 0;

    function flush() {
        if (!parts.length) return;
        const bytes = Buffer.concat(parts, length);
        const digest = createHash("sha256").update(bytes).digest();
        const url = "/offline-" + digest.toString("hex") + ".bin";
        downloads.set(url, bytes);
        packs.push({ url, integrity: "sha256-" + digest.toString("base64"), members });
        parts.length = 0;
        members = [];
        length = 0;
    }

    for (const [url] of files) {
        const bytes = input.get(url.slice(1));
        if (url === "/index.html" || bytes.length > 192 * 1024) continue;
        const type = types[extname(url).slice(1).toLowerCase()];
        assert.ok(type && bytes.length, "Invalid public file " + url);
        if (length + bytes.length > 2 * 1024 * 1024) flush();
        members.push({ url, size: bytes.length, type });
        parts.push(bytes);
        length += bytes.length;
    }
    flush();
    return { packs, downloads };
}

module.exports = { offlineAssets, types };
