// SPDX-License-Identifier: AGPL-3.0-only
// Chrome's standalone window does not always publish WebView nodes to
// UI Automator. Attach only after the launcher icon has been tapped on
// our empty AVD. Never open a tab, navigate to the site or emulate a mode.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");
const { chromium } = require("playwright-core");
const { requireRunner } = require("./prepare-capture");
const { button, readyWorker, text } = require("./browser-helpers");
const en = require("../../locales/en.json");

const site = "http://127.0.0.1:19087";

async function activeWindow(browser) {
    const end = Date.now() + 45000;
    let visible = false;
    while (Date.now() < end) {
        const pages = browser.contexts().flatMap(context => context.pages());
        for (const page of pages) {
            if (!page.url().startsWith(site + "/")) continue;
            const state = await page.evaluate(expected => ({
                visible: location.origin === expected && document.visibilityState === "visible",
                installed: matchMedia("(display-mode: standalone)").matches,
            }), site).catch(() => null);
            if (!state?.visible) continue;
            visible = true;
            if (state.installed) return page;
        }
        await delay(500);
    }
    throw new Error(visible ? "The launcher opened an ordinary browser tab" : "No visible School Manager window");
}

async function check(browser, phase) {
    const page = await activeWindow(browser);
    page.setDefaultTimeout(45000);
    console.log("The launcher opened the standalone School Manager window", phase);
    await readyWorker(page);
    if (phase === "online") {
        await text(page, en.install.offline.ready).waitFor();
        await button(page, /^Open web app/).first().click();
        await button(page, en.introduction.skip).click();
    } else {
        assert.equal(await page.evaluate(() => navigator.onLine), false);
    }
    await button(page, en.agenda.addSubject).first().waitFor();
    assert.equal(await button(page, en.introduction.skip).count(), 0);
    if (phase === "offline") {
        await page.getByRole("tab", { name: "Registry", exact: true }).click();
        await button(page, en.agenda.lessonsList).waitFor();
    }
    console.log("Verified the installed guest interface", phase);
}

async function main(port, phase) {
    requireRunner(process.env, execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim());
    assert.equal(process.platform, "linux");
    assert.equal(process.env.EXPO_PUBLIC_API_URL, "https://school.invalid");
    assert.equal(process.env.PREVIEW_IMAGE, "system-images;android-35;google_apis_playstore;x86_64");
    assert.ok(["online", "offline"].includes(phase));
    assert.match(port, /^[1-9][0-9]{3,4}$/);
    assert.ok(Number(port) <= 65535);
    const endpoint = "http://127.0.0.1:" + port;
    let browser;
    for (let attempt = 0; attempt < 12 && !browser; attempt++) {
        if (attempt) await delay(1000);
        browser = await chromium.connectOverCDP(endpoint, { timeout: 5000, noDefaults: true }).catch(() => null);
    }
    assert.ok(browser, "The emulator did not expose a Chrome test session");
    try {
        await check(browser, phase);
    } finally {
        await browser.close();
    }
}

if (require.main === module) main(...process.argv.slice(2)).catch(error => {
    console.error(error.message.slice(0, 360));
    process.exitCode = 1;
});

module.exports = { activeWindow, check };
