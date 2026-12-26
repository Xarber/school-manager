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
            // Registry has its own Add subject action. Check Home's heading instead.
            await page.getByRole("heading", { name: "Home", exact: true })
                .waitFor({ state: index === 0 ? "visible" : "hidden" });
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
    await text(page, "Inscribed angles").first().click();
    await button(page, en.commonActions.edit).waitFor();
    await accessibility(page, "Lesson");
    assert.equal(await button(page, en.agenda.addWork).count(), 0);
    // A cross-tab deep link must keep the original registry reachable.
    const tab = name => page.getByRole("tab", { name, exact: true });
    await tab("Registry").click();
    await page.waitForURL(site + "/registry");
    await tab("Home").click();
    await text(page, "Inscribed angles").first().click();
    await button(page, en.commonActions.edit).click();
    await button(page, en.trash.lessons).click();
    await text(page, en.trash.offlinePrompt.replace("%{name}", "Inscribed angles")).waitFor();
    await button(page, en.trash.lessons).click();
    await page.waitForURL(site + "/registry");
    await tab("Home").click();
    await text(page, "Draw a triangle").first().waitFor();
    await text(page, "Inscribed angles").first().waitFor({ state: "hidden" });
    await tab("Profile").click();
    await button(page, /^Offline Class Active/).click();
    await button(page, en.trash.deletedItems).click();
    await text(page, "Inscribed angles").first().waitFor();
    await button(page, en.trash.restore).click();
    await button(page, en.trash.restore).click();
    await text(page, en.trash.empty).waitFor();
    await tab("Home").click();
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
    const themeMenu = page => page.getByRole("button", { name: /^App Theme / });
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

test("a teacher creates timetable bookings, a priority student books and a classmate cannot open the exam", async t => {
    const env = await lab(t, directory);
    const { teacher, alice, bob } = env.group;
    const staff = await signIn(env, teacher);
    await staff.getByRole("tab", { name: "Home", exact: true }).click();
    await button(staff, en.agenda.addWork).click();
    await button(staff, en.booking.scheduled).click();
    await field(staff, en.commonActions.title).fill("Shading");
    await button(staff, /^Assign to /).click();
    await staff.getByRole("radio", { name: en.booking.priorityOnly }).click();
    const review = button(staff, /^Review selected slots/);
    await review.click();
    // Two periods per week for the next four weeks. A period that has
    // already begun today is intentionally omitted from the first week.
    const options = staff.getByRole("checkbox", { name: /8:00 AM/ });
    await options.first().waitFor();
    const count = await options.count();
    assert.ok(count === 7 || count === 8);
    assert.equal(await options.first().getAttribute("aria-checked"), "true");
    const day = await options.first().innerText();
    await options.last().click();
    assert.equal(await options.last().getAttribute("aria-checked"), "false");
    await accessibility(staff, "Teacher exam form");
    await review.click();
    await button(staff, "Create").click();
    await staff.waitForURL(/\/registry\/lessons\/[0-9a-f]{24}$/);
    const url = staff.url();
    await text(staff, "0 of 1 booked").waitFor();

    const student = await signIn(env, alice, mobile);
    await student.goto(url);
    const seats = student.getByRole("radio");
    await seats.first().waitFor();
    assert.equal(await seats.count(), count - 1);
    assert.equal((await seats.first().innerText()).split("\n")[0], day.split("\n")[0]);
    await seats.first().click();
    assert.equal(await seats.first().getAttribute("aria-checked"), "true");
    await accessibility(student, "Student booking");
    await button(student, /^Confirm /).click();
    await student.getByText(/^Your booking · /).waitFor();
    await button(staff, en.commonActions.refresh).click();
    await text(staff, "1 of 1 booked").waitFor();

    const peer = await signIn(env, bob);
    await peer.goto(url);
    await text(peer, en.examSchedule.lessonUnavailable).waitFor();
    assert.equal(await text(peer, "Shading").count(), 0);
    assert.equal(await peer.getByRole("radio").count(), 0);
    await peer.goto(env.site + "/home");
    await text(peer, "Group 4").first().waitFor();
    assert.doesNotMatch(await peer.locator("body").innerText(), /Shading|Colour theory|Art history/);
});

test("account details use the signed-in profile and only imported friends can exchange messages", async t => {
    const env = await lab(t, directory);
    const { alice, bob } = env.group;
    const sender = await signIn(env, alice);
    await button(sender, "Settings").click();
    await button(sender, /Manage account & data/).click();
    const sheet = sender.getByRole("dialog");
    await text(sheet, "Sample first").first().waitFor();
    await text(sheet, "@first").first().waitFor();
    await text(sheet, "first@example.test").first().waitFor();
    const photo = sheet.getByRole("img", { name: "Profile photo" });
    await photo.waitFor();
    await sender.waitForFunction(() => Array.from(document.querySelectorAll('[role="dialog"] img'))
        .some(img => img.src.startsWith("data:image/png") && img.naturalWidth === 192));
    await sheet.getByText("512 KB of 10 MB").first().waitFor();
    assert.equal(await sheet.getByRole("switch").count(), 3);
    await button(sender, "Back to settings").click();

    const conversation = async (page, username) => {
        await page.goto(env.site + "/profile/chat");
        await button(page, "Import friends").waitFor();
        assert.equal(await button(page, username).count(), 0);
        await button(page, "Import friends").click();
        await button(page, username).click();
    };
    const message = "Can we study perspective tomorrow?";
    await conversation(sender, "@second");
    await field(sender, "Message").fill(message);
    await button(sender, en.commonActions.send).click();
    await text(sender, message).waitFor();
    await accessibility(sender, "Outgoing message");
    const receiver = await signIn(env, bob, mobile);
    await conversation(receiver, "@first");
    await text(receiver, message).waitFor();
    assert.equal(await button(receiver, /Message actions/).count(), 0);
    await button(sender, /Message actions/).click();
    await button(sender, en.chat.remove).click();
    await button(sender, en.chat.remove).click();
    await text(sender, en.chat.removed).waitFor();
    await button(receiver, en.commonActions.refresh).click();
    await text(receiver, en.chat.removed).waitFor();
    assert.equal(await text(receiver, message).count(), 0);
});

test("school admission requires the school's email domain, a verified email and a fresh office code", async t => {
    const env = await lab(t, directory);
    const { school } = en;
    const { id: schoolId } = await env.admin.request("schools/create", {
        name: "Evergreen Academy", city: "Sample City", domain: "school.example",
    });
    const page = await signIn(env, env.group.alice, mobile);
    await page.goto(env.site + "/profile/schools");
    await button(page, school.verify).click();
    await field(page, school.address).fill("first@other.example");
    assert.ok(await button(page, school.send).isDisabled());
    assert.equal(await button(page, school.join).count(), 0);
    await field(page, school.address).fill("first@school.example");
    await button(page, school.send).click();
    await field(page, school.otp).waitFor();
    assert.equal(env.mailbox.length, 1);
    // Both proofs belong to this isolated process. Never include them in
    // assertions, traces or screenshots.
    await field(page, school.otp).fill(env.mailbox[0].text.match(/\b\d{6}\b/)[0]);
    await button(page, school.check).click();
    await field(page, school.manual).waitFor();
    assert.ok(await button(page, school.join).isDisabled());
    const ticket = await env.admin.request("schools/verification-code", { schoolId });
    assert.equal(ticket.expiresIn, 60);
    await field(page, school.manual).fill(ticket.code);
    await button(page, school.join).click();
    await button(page, school.events).waitFor();
    await button(page, school.documents).click();
    await accessibility(page, "School documents");
    await page.reload();
    await button(page, school.open).waitFor();
});
