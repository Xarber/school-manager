// SPDX-License-Identifier: AGPL-3.0-only
// Chrome integrates a web app with the operating system. Exercise that
// boundary only on a fresh hosted Linux desktop, with its own profile.
const assert = require("node:assert/strict");
const test = require("node:test");
const { execFileSync } = require("node:child_process");
const { requireRunner } = require("./prepare-capture");
const { lab } = require("./browser-lab");
const { readyWorker, directory, button, text } = require("./browser-helpers");
const en = require("../../locales/en.json");

test("Chrome launches School Manager as a standalone app with offline navigation", { timeout: 120000 }, async t => {
    requireRunner(process.env, execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim());
    assert.equal(process.platform, "linux");
    assert.equal(process.env.RUNNER_OS, "Linux");

    const { context, site } = await lab(t, directory, { regular: true, headless: false });
    const page = context.pages()[0] || await context.newPage();
    const session = await context.newCDPSession(page);
    await page.goto(site);
    await readyWorker(page);
    const manifest = await session.send("Page.getAppManifest");
    assert.deepEqual(manifest.errors, []);
    const manifestId = new URL(JSON.parse(manifest.data).id, site).href;
    assert.equal(manifestId, site + "/com.xarber.schoolmanager");
    const launch = async () => {
        const [window, target] = await Promise.all([
            context.waitForEvent("page", { timeout: 20000 }),
            session.send("PWA.launch", { manifestId }),
        ]);
        // Chrome returns the enclosing tab ID. A session attached to the
        // document has a different page ID, even in a standalone window.
        await window.waitForURL(site + "/**");
        await window.waitForFunction(() => matchMedia("(display-mode: standalone)").matches);
        await readyWorker(window);
        const { targetInfo } = await session.send("Target.getTargetInfo", { targetId: target.targetId });
        assert.equal(targetInfo.type, "tab");
        assert.equal(targetInfo.targetId, target.targetId);
        assert.equal(new URL(targetInfo.url).origin, site);
        const windows = await Promise.all(context.pages().map(tab =>
            tab.evaluate(() => matchMedia("(display-mode: standalone)").matches)));
        assert.equal(windows.filter(Boolean).length, 1);
        return window;
    };

    await session.send("PWA.install", { manifestId, installUrlOrBundleUrl: site + "/" });
    try {
        await session.send("PWA.getOsAppState", { manifestId });
        const installed = await launch();
        await installed.getByRole("button", { name: /Open web app/ }).first().waitFor();
        await button(installed, en.introduction.landing.install).click();
        assert.equal(await button(installed, en.install.action).count(), 0);
        await installed.getByRole("button", { name: /Open web app/ }).first().click();
        await text(installed, "Step 1 of 3").waitFor();
        await button(installed, en.introduction.skip).click();
        await button(installed, en.agenda.addSubject).first().waitFor();
        await installed.close();

        await context.setOffline(true);
        const offline = await launch();
        await offline.waitForURL(site + "/home");
        assert.equal(await offline.evaluate(() => navigator.onLine), false);
        await button(offline, en.agenda.addSubject).first().waitFor();
        await offline.getByRole("tab", { name: "Registry", exact: true }).click();
        await offline.waitForURL(site + "/registry");
        await button(offline, en.agenda.lessonsList).waitFor();
        await offline.close();
    } finally {
        await context.setOffline(false);
        await session.send("PWA.uninstall", { manifestId });
    }
    await assert.rejects(session.send("PWA.getOsAppState", { manifestId }),
        /not installed|not found|no app|unknown web-app manifest/i);
});
