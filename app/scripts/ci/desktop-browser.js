#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Test-only HTTPS handler for xdg-open on the disposable Linux runner.
// Accept only synthetic URLs. Never forward a request to an actual provider.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");
const { requireRunner } = require("./prepare-capture");

const preflight = "https://school.invalid/preview";
const identity = "https://id.xcenter.it/auth?client_id=xid-preview";

async function openPreview(url, executablePath) {
    if (url !== identity && url !== preflight) throw new Error("Unexpected preview URL");
    const browser = await chromium.launch({
        executablePath,
        args: ["--no-proxy-server", "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"],
    });
    try {
        const page = await browser.newPage({ serviceWorkers: "block" });
        await page.route("**/*", route => route.request().url() === url
            ? route.fulfill({ contentType: "text/html", body: "<title>Local sign-in preview</title>" })
            : route.abort());
        await page.goto(url);
        assert.equal(page.url(), url);
        assert.equal(await page.title(), "Local sign-in preview");
    } finally {
        await browser.close();
    }
}

async function handler() {
    requireRunner(process.env, process.env.BUILD_COMMIT);
    assert.equal(process.platform, "linux");
    const url = process.argv[2];
    await openPreview(url, "/usr/bin/google-chrome");
    const flag = url === preflight ? "browser-ready" : "browser-opened";
    fs.writeFileSync(path.join(process.env.RUNNER_TEMP, flag), "ok", { flag: "wx" });
}

// Do not tell xdg-open to fall back to another browser if the test fails.
// The driver requires a fresh confirmation from this process.
if (require.main === module) handler().catch(() => console.error("Desktop browser verification failed."));

module.exports = { openPreview, identity, preflight };
