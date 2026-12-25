// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const { lab } = require("./browser-lab");

const directory = process.env.SCHOOL_EXPORT || "dist";
const desktop = { width: 1366, height: 830 };
const mobile = { width: 390, height: 844 };

async function openPage(browser, viewport = desktop, preferences = {}) {
    const page = await browser.newPage({
        viewport, reducedMotion: "reduce", timezoneId: "Europe/Rome", locale: "en-GB", ...preferences,
    });
    page.setDefaultTimeout(10000);
    return page;
}

test("web tabs stay inside their column and keep the active route on resize", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser);
    const sidebar = page.getByTestId("web-sidebar");
    const routes = ["home", "calendar", "registry", "profile", "ai"];
    const tabs = page.getByRole("tablist").first().getByRole("tab");
    await page.goto(site + "/home");
    await sidebar.waitFor();
    await page.getByText("Add subject", { exact: true }).first().waitFor();

    for (const viewport of [desktop, { width: 1060, height: 500 }]) {
        await page.setViewportSize(viewport);
        const rail = await sidebar.boundingBox();
        assert.equal(await tabs.count(), routes.length);
        for (const index of [1, 2, 4, 0, 3]) {
            const tab = tabs.nth(index);
            const box = await tab.boundingBox();
            assert.ok(box.height >= 48 && box.y + box.height <= viewport.height);
            assert.ok(box.x >= rail.x && box.x + box.width <= rail.x + rail.width);
            if (index === 3) await tab.press("Enter");
            else await tab.click();
            await page.waitForURL(site + "/" + routes[index]);
            assert.equal(await tab.getAttribute("aria-selected"), "true");
        }
        await page.getByText("Your profile", { exact: true }).waitFor();
        await page.setViewportSize(mobile);
        await sidebar.waitFor({ state: "detached" });
        assert.equal(await tabs.nth(3).getAttribute("aria-selected"), "true");
        assert.ok((await tabs.nth(0).boundingBox()).y > mobile.height - 100);
        await page.setViewportSize(desktop);
        await sidebar.waitFor();
        assert.equal(page.url(), site + "/profile");
    }
});
