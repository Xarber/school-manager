// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const { lab } = require("./browser-lab");
const { accessibility, layout, measure } = require("./browser-quality");
const en = require("../../locales/en.json");
const draft = require("../../data/releaseDraft.json");

const button = (page, name) => page.getByRole("button", { name, exact: true });
const text = (page, value) => page.getByText(value, { exact: true });
const field = (page, name) => page.getByRole("textbox", { name, exact: true });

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

test("the public page opens a keyboard accessible tour and returns to the guest workspace", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser);
    const tour = en.introduction;
    await page.goto(site);
    const start = page.getByRole("button", { name: /Open web app/ });
    await start.waitFor();
    await accessibility(page, "Landing");
    const repository = "https://github.com/Xarber/school-manager";
    assert.ok(await page.locator('a[href="' + repository + '"]').count());
    await start.press("Enter");
    await text(page, "Step 1 of 3").waitFor();
    await accessibility(page, "Introduction");
    await button(page, tour.continue).click();
    await text(page, "Step 2 of 3").waitFor();
    await button(page, tour.back).click();
    await text(page, "Step 1 of 3").waitFor();
    await button(page, tour.continue).click();
    await button(page, tour.continue).click();
    await text(page, "Step 3 of 3").waitFor();
    await button(page, tour.finish).click();
    await page.waitForURL(site + "/home");
    await button(page, en.agenda.addSubject).first().waitFor();
    await accessibility(page, "Home");
    await button(page, tour.landing.return).click();
    await start.click();
    await page.waitForURL(site + "/home");
    await page.goto(site);
    await page.waitForURL(site + "/home");
    await button(page, en.agenda.addSubject).first().waitFor();
    assert.equal(await button(page, en.releaseNotes.dismiss).count(), 0);

    await page.goto(site + "/profile/settings/all");
    await button(page, tour.replay).click();
    await button(page, tour.skip).click();
    await page.waitForURL(site + "/profile/settings/all");
    await accessibility(page, "Settings");
});

test("mobile onboarding and guest entry meet the local startup budgets", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser, mobile, { isMobile: true, hasTouch: true, colorScheme: "dark" });
    const trace = await measure(page, directory);
    await page.goto(site);
    const start = page.getByRole("button", { name: /Open web app/ });
    await start.waitFor();
    await layout(page, "Mobile landing");
    await trace.initialScripts();
    await start.tap();
    await button(page, en.introduction.continue).tap();
    await button(page, en.introduction.skip).tap();
    await button(page, en.agenda.addSubject).first().waitFor();
    await layout(page, "Mobile home");
    await trace.finish();
});

async function readyWorker(page) {
    await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 45_000 });
    const paths = await page.evaluate(async () => {
        const cache = (await caches.keys()).find(value => value.startsWith("school-manager-shell-"));
        if (!cache) return [];
        const entries = await (await caches.open(cache)).keys();
        return entries.map(item => new URL(item.url).pathname + new URL(item.url).search);
    });
    assert.ok(paths.includes("/index.html") && paths.includes("/manifest.webmanifest"));
    assert.ok(!paths.some(path => path.includes("?") || /^\/(api|welcome|profile|passkeys|registry)\//.test(path)));
}

async function createWork(page, kind, value) {
    const create = button(page, en.agenda[kind]).first();
    if (!await create.isVisible()) await button(page, en.agenda.addWork).first().click();
    await create.click();
    await field(page, en.commonActions.title).fill(value);
    await button(page, "Create").click();
    await page.waitForURL(/\/(home|registry)$/);
}

test("a guest can create and reopen work with the network disconnected", async t => {
    const { browser, site, events } = await lab(t, directory);
    const page = await openPage(browser, mobile, { isMobile: true, hasTouch: true });
    await page.goto(site + "/home");
    await button(page, en.agenda.addSubject).first().waitFor();
    await readyWorker(page);
    await page.context().setOffline(true);
    await button(page, en.agenda.addSubject).first().click();
    await field(page, "Subject Name").fill("Geometry");
    await button(page, "Create").click();
    await page.waitForURL(site + "/home");
    await button(page, en.agenda.addWork).first().waitFor();
    await createWork(page, "addLesson", "Inscribed angles");
    await createWork(page, "addHomework", "Draw a triangle");
    await page.reload();
    await text(page, "Draw a triangle").first().waitFor();
    await text(page, "Inscribed angles").first().waitFor();
    await page.goto(site + "/ai");
    await field(page, en.study.search).first().fill("triangle");
    await text(page, "Draw a triangle").first().waitFor();
    assert.deepEqual(events, []);
    await layout(page, "Offline search");
});

test("public version notes open offline and a direct technical link is gated", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser);
    await page.goto(site + "/profile/settings/technical-" + draft.identity);
    await page.waitForURL(site + "/profile/settings/all");
    await page.getByTestId("school-version").waitFor();
    assert.equal(await text(page, en.developer.title).count(), 0);
    await readyWorker(page);
    await page.context().setOffline(true);
    await page.goto(site + "/profile/settings/changelog-" + draft.identity);
    await text(page, en.releaseNotes.recovery.title).waitFor();
    assert.equal(await text(page, en.developer.technical).count(), 0);
    assert.doesNotMatch(await page.locator("body").innerText(), /rainbow|arcobaleno/i);
});

async function signIn(env, actor, viewport) {
    env.select(actor);
    const page = await openPage(env.browser, viewport);
    await page.goto(env.site + "/welcome/account/login");
    await button(page, en.welcome.account.migration.entry).waitFor();
    await button(page, "Continue with X-Center ID").click();
    await page.waitForURL(env.site + "/welcome/account/loggedin");
    await button(page, en.commonActions.next).click();
    await page.waitForURL(env.site + "/profile");
    await text(page, "Sample " + actor.subject).waitFor();
    await text(page, "@" + actor.subject).waitFor();
    return page;
}

async function assign(env, actor, theme) {
    const { data } = await env.admin.request("management/directory", { kind: "accounts", query: actor.subject });
    const principal = data.find(item => item.id === actor.id);
    assert.ok(principal);
    await env.admin.request("management/theme", { ...principal, theme });
}

test("appearance choices, private assignments and the corner are scoped to one account and screen", async t => {
    const env = await lab(t, directory);
    const { alice, bob } = env.group;
    const appearance = env.site + "/profile/settings/appearance";
    const labels = en.profile.settings.appearance;
    const corner = page => page.getByTestId("appearance-corner");
    const themeMenu = page => page.getByRole("button", { name: /^App Theme,/ });
    const icon = page => page.locator('link[rel="icon"]').first().getAttribute("href");

    const normal = await signIn(env, bob);
    assert.equal(await corner(normal).count(), 0);
    await normal.goto(appearance);
    await themeMenu(normal).click();
    const list = await normal.getByRole("radio").allTextContents();
    assert.equal(list.length, 4);
    assert.doesNotMatch(await normal.locator("body").innerText(), /rainbow|arcobaleno|red gradient|interrogazioni/i);
    const original = await icon(normal);
    await corner(normal).click();
    await text(normal, "Interrogazioni programmate").waitFor();
    await text(normal, en.developer.title).waitFor();
    assert.notEqual(await icon(normal), original);
    await normal.goto(env.site + "/profile/settings/all");
    await normal.getByTestId("school-version").waitFor();
    assert.equal(await corner(normal).count(), 0);

    await assign(env, alice, "rainbow");
    const locked = await signIn(env, alice, mobile);
    await locked.goto(appearance);
    await text(locked, labels.assigned).waitFor();
    assert.equal(await themeMenu(locked).count(), 0);
    assert.equal(await corner(locked).count(), 0);
    assert.equal(await button(locked, labels.restore).count(), 0);
    const assigned = await icon(locked);
    assert.notEqual(assigned, original);
    await locked.reload();
    await text(locked, labels.assigned).waitFor();
    assert.equal(await icon(locked), assigned);
    await normal.goto(appearance);
    await themeMenu(normal).click();
    assert.doesNotMatch(await normal.locator("body").innerText(), /rainbow|arcobaleno/i);
    assert.notEqual(await icon(normal), assigned);

    await assign(env, bob, "redgradient");
    await normal.reload();
    await text(normal, labels.redExit).waitFor();
    await themeMenu(normal).click();
    await normal.getByRole("radio", { name: labels.light.text, exact: true }).click();
    await text(normal, labels.redExit).waitFor({ state: "detached" });
    await normal.reload();
    await themeMenu(normal).click();
    assert.equal(await text(normal, labels.redgradient.text).count(), 0);
    assert.equal((await bob.request("account/get")).data.themeGrant, null);
});
