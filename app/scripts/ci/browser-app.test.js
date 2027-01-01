// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { lab } = require("./browser-lab");
const { accessibility, fieldContrast, layout, measure, saveExample } = require("./browser-quality");
const en = require("../../locales/en.json");
const { directory, desktop, mobile, openPage, button, text, field, chatRow, readyWorker, signIn, assign, confirm, tab, loseReceipt } = require("./browser-helpers");
const draft = require("../../data/releaseDraft.json");

test("closing the isolated preview releases a download still in progress", async t => {
    const { once } = require("node:events");
    const { PassThrough } = require("node:stream");
    const { get } = require("node:http");
    const { preview } = require("./preview");
    const source = await preview(directory);
    // Keep an asset open as a slow connection would, without relying
    // on the operating system's socket buffer or the size of the font.
    const file = new PassThrough();
    t.mock.method(require("node:fs"), "createReadStream", () => file);
    const request = get(source.origin + "/index.html");
    t.after(() => { request.destroy(); file.destroy(); source.close(); });
    file.write("first bytes");
    const [response] = await once(request, "response", { signal: AbortSignal.timeout(3000) });
    await once(response, "data", { signal: AbortSignal.timeout(3000) });
    const ended = once(file, "close", { signal: AbortSignal.timeout(2000) });
    source.close();
    await ended;
    assert.ok(file.destroyed);
});

test("the first sign-in works while the connection check is pending", async t => {
    const { browser, site, api, events } = await lab(t, directory);
    const page = await openPage(browser);
    const pending = Promise.withResolvers();
    const started = page.waitForRequest(api + "/");
    await page.route(api + "/", async route => {
        await pending.promise;
        await route.continue().catch(() => {});
    });

    try {
        await page.goto(site + "/welcome/account/login");
        await started;
        await button(page, "Continue with X-Center ID").click();
        await page.waitForURL(site + "/welcome/account/loggedin");
        assert.equal(events.filter(event => event === "exchange").length, 1);
    } finally {
        pending.resolve();
        await page.close();
    }
});

test("a slow return shows one sign-in in progress until the session is saved", async t => {
    const env = await lab(t, directory, { consent: true });
    const page = await openPage(env.browser, mobile);
    const release = Promise.withResolvers();
    let pickups = 0;
    await page.route(env.api + "/api/account/xcenter/pickup", async route => {
        pickups++;
        await release.promise;
        await route.continue().catch(() => {});
    });

    await page.goto(env.site + "/welcome/account/login");
    const signIn = button(page, "Continue with X-Center ID");
    await signIn.click();
    try {
        await button(page, "Allow").click();
        await text(page, en.accountSync.completing).waitFor();
        assert.equal(await signIn.count(), 0);
        assert.equal(await button(page, en.welcome.account.migration.entry).count(), 0);
    } finally {
        release.resolve();
    }

    await page.waitForURL(env.site + "/welcome/account/loggedin");
    await button(page, en.commonActions.next).click();
    await page.waitForURL(env.site + "/profile");
    assert.equal(pickups, 1);
    assert.deepEqual(env.events, ["exchange"]);
});

test("a throttled browser return offers a fresh attempt and keeps the response private", async t => {
    const env = await lab(t, directory, { consent: true });
    const page = await openPage(env.browser);
    await page.route(env.api + "/api/account/xcenter/pickup", route => route.fulfill({
        status: 429, body: "private details from the host", contentType: "text/html",
    }), { times: 1 });

    await page.goto(env.site + "/welcome/account/login");
    const start = button(page, "Continue with X-Center ID");
    await start.click();
    await button(page, "Allow").click();
    await text(page, en.accountSync.rateLimit).waitFor();
    assert.doesNotMatch(await page.locator("body").innerText(), /private details/);
    await start.click();
    await button(page, "Allow").click();
    await page.waitForURL(env.site + "/welcome/account/loggedin");
});

test("a rejected app credential after consent is distinct from cancelling the permission form", async t => {
    const env = await lab(t, directory, { consent: true });
    const page = await openPage(env.browser, mobile);
    const start = () => button(page, "Continue with X-Center ID").click();
    await page.goto(env.site + "/welcome/account/login");

    env.rejectNextExchange();
    await start();
    await button(page, "Allow").click();
    await text(page, en.accountSync.signInUnavailable).waitFor();
    assert.doesNotMatch(await page.locator("body").innerText(), /cancelled|invalid_client|Mock issuer/i);
    assert.deepEqual(env.events, []);

    await start();
    await button(page, "Cancel").click();
    await text(page, en.accountSync.cancelled).waitFor();
    assert.deepEqual(env.events, []);

    await start();
    await button(page, "Allow").click();
    await page.waitForURL(env.site + "/welcome/account/loggedin");
    assert.deepEqual(env.events, ["exchange"]);
});

test("tabs stay clear of cutouts when moving between a short screen and a sidebar", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser, desktop, { isMobile: true, hasTouch: true });
    const display = await page.context().newCDPSession(page);
    const insets = { left: 52, top: 36, right: 24, bottom: 32 };
    await display.send("Emulation.setSafeAreaInsetsOverride", { insets });
    await page.goto(site + "/home");
    const sidebar = page.getByTestId("web-sidebar");
    const tabs = page.getByRole("tablist").first().getByRole("tab");
    const profile = tabs.nth(3);
    await sidebar.waitFor();
    await profile.tap();
    await page.waitForURL(site + "/profile");
    const logo = button(sidebar, en.introduction.landing.return);
    const appearance = button(sidebar, en.searchActions.appearance);
    const first = await logo.boundingBox();
    assert.ok(first.y >= insets.top && first.x >= insets.left);
    const last = await appearance.boundingBox();
    assert.ok(last.y + last.height <= desktop.height - insets.bottom);
    await page.setViewportSize({ width: 1100, height: 550 });
    await sidebar.waitFor({ state: "detached" });
    assert.equal(await profile.getAttribute("aria-selected"), "true");
    const bottom = await profile.boundingBox();
    assert.ok(bottom.y + bottom.height <= 550 - insets.bottom);
    await page.setViewportSize(desktop);
    await sidebar.waitFor();
    assert.equal(await profile.getAttribute("aria-selected"), "true");
});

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
    await page.setViewportSize({ width: 1060, height: 500 });
    const appearance = button(sidebar, en.searchActions.appearance);
    const bounds = await appearance.boundingBox();
    assert.ok(bounds.height >= 48 && bounds.y + bounds.height <= 500);
    await appearance.press("Enter");
    await page.waitForURL(site + "/profile/settings/appearance");
    await page.getByRole("button", { name: /^App Theme / }).waitFor();
    assert.equal(await tabs.nth(3).getAttribute("aria-selected"), "true");
    await accessibility(page, "Appearance from the desktop sidebar");
    const colors = en.profile.settings.appearance;
    await page.getByRole("button", { name: new RegExp("^" + colors.accent) }).click();
    const violet = page.getByRole("radio", { name: colors.violet });
    await page.getByRole("radio", { name: colors.blue }).press("ArrowRight");
    await page.getByRole("radio", { name: colors.violet, checked: true }).waitFor();
    assert.ok(await violet.evaluate(control => document.activeElement === control));
});

test("desktop navigation leaves room for enlarged English and Italian labels", async t => {
    const { browser, site } = await lab(t, directory);
    for (const [locale, strings] of [["it-IT", require("../../locales/it.json")], ["en-GB", en]]) {
        const page = await openPage(browser, { width: 1060, height: 500 }, { locale });
        await page.goto(site + "/home");
        const side = page.getByTestId("web-sidebar");
        const appearance = button(side, strings.searchActions.appearance);
        await appearance.waitFor();
        await page.evaluate(() => document.fonts.ready);

        // Simulate text-only enlargement. Page zoom also changes the viewport,
        // which would switch to the bottom bar and miss a truncated tab.
        const labels = [
            "School Manager",
            ...Object.values(strings.root.tabs).map(tab => tab.label),
            strings.profile.settings.general.appearance.title,
        ];
        for (const name of labels) {
            await text(side, name).evaluate(node => {
                node.style.fontSize = parseFloat(getComputedStyle(node).fontSize) * 2 + "px";
            });
        }
        for (const name of labels) {
            const fits = await text(side, name).evaluate(node => {
                const row = node.closest('[role="tab"], [role="button"]');
                const bounds = row.getBoundingClientRect();
                const range = document.createRange();
                range.selectNodeContents(node);
                const label = range.getBoundingClientRect();
                return node.scrollWidth <= node.clientWidth + 1 && label.left >= bounds.left - 1
                    && label.right <= bounds.right + 1 && label.top >= 0 && label.bottom <= innerHeight;
            });
            assert.ok(fits, name + " was cut off");
        }
        await appearance.press("Enter");
        await page.waitForURL(site + "/profile/settings/appearance");
        await page.close();
    }
});

test("4B keeps the editor at the bottom and separates chat, class replies and school posts", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser, { width: 320, height: 568 }, { hasTouch: true, isMobile: true });
    const { samples, chat, schoolPost: post, sampleClass: demo } = en;
    const sends = [];
    page.on("request", request => {
        if (request.method() === "POST") sends.push(new URL(request.url()).pathname);
    });

    // A field below a long list is still "visible" to the browser. Check
    // both bounds before letting a click or focus scroll it into view.
    const bottom = async control => {
        await control.waitFor();
        const bounds = await control.boundingBox();
        assert.ok(bounds && bounds.y > 568 - 145 && bounds.y + bounds.height <= 568);
    };
    await page.goto(site + "/sample-class");
    const room = page.url();
    await button(page, samples.feed).click();
    const school = field(page, post.placeholder);
    await bottom(school);
    assert.equal(await button(page, post.post).count(), 0);
    await school.fill("School music group");
    await bottom(button(page, post.post));
    await button(page, demo.back).click();

    await button(page, samples.chat).click();
    const message = page.getByTestId("chat-draft");
    await message.fill("Chat only");
    await button(page, chat.postsTab).click();
    const editor = field(page, post.classPlaceholder);
    await bottom(editor);
    assert.equal(await editor.inputValue(), "");
    await button(page, post.reply + " · @lea").click();
    const answer = "I can bring the tuning forks.";
    await editor.fill(answer);
    await button(page, chat.noticesTab).click();
    await button(page, new RegExp("^" + samples.lab)).click();
    await text(page, samples.labNotice).waitFor();
    assert.equal(page.url(), room);
    assert.equal(await page.getByRole("textbox").count(), 0);
    await button(page, chat.backToNotices).click();
    await text(page, samples.labNotice).waitFor({ state: "hidden" });
    await button(page, chat.postsTab).click();
    await button(page, post.cancelReply).waitFor();
    assert.equal(await editor.inputValue(), answer);

    await button(page, post.post).click();
    const reply = page.getByRole("article").filter({ has: text(page, answer) });
    await text(reply, "@lea · " + samples.rulers).waitFor();
    await button(page, chat.chatTab).click();
    assert.equal(await message.inputValue(), "Chat only");
    await button(page, demo.back).click();
    await button(page, samples.feed).click();
    assert.equal(await school.inputValue(), "School music group");
    await button(page, post.post).click();
    await text(page, "School music group").waitFor();
    assert.equal(await text(page, answer).count(), 0);
    await layout(page, "4B school feed");

    await button(page, demo.back).click();
    await confirm(page, demo.reset, demo.resetPrompt);
    await button(page, samples.chat).click();
    assert.equal(await message.inputValue(), "");
    await button(page, chat.postsTab).click();
    assert.equal(await editor.inputValue(), "");
    assert.equal(await text(page, answer).count(), 0);
    assert.deepEqual(sends, []);
});

test("try a class before onboarding without sending work or seeding the offline class", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser);
    const demo = en.sampleClass;
    const visitor = "Demo watercolour lesson";
    const posts = [];
    await page.goto(site);
    await readyWorker(page);
    page.on("request", request => {
        if (request.method() !== "GET" && request.method() !== "OPTIONS") posts.push(request.method());
    });
    const sample = button(page, demo.try);
    await sample.press("Enter");
    await page.waitForURL(site + "/sample-class");
    const box = page.getByRole("checkbox", { name: /Exercises 8 to 12/ });
    await box.waitFor();
    await accessibility(page, "Guest class");
    await saveExample(page, "classroom-desktop");
    await box.press("Space");
    await text(page, "Homework done · 1 of 2").waitFor();
    const add = page.getByRole("button", { name: /^Add to 4B/ });
    await add.click();
    await button(page, en.agenda.addSubject).click();
    await field(page, demo.name).fill("Watercolour");
    await button(page, demo.save).click();
    await add.click();
    await button(page, en.agenda.addLesson).click();
    await text(page, "Watercolour").waitFor();
    await field(page, en.commonActions.title).fill(visitor);
    await button(page, demo.save).click();
    await text(page, visitor).waitFor();

    await button(page, en.samples.calendar).click();
    await text(page, visitor).waitFor();
    await page.locator('time[datetime="2027-04-13"]').click();
    await text(page, en.samples.algebra).waitFor();
    await button(page, en.samples.booking).click();
    await page.locator('time[datetime="2027-04-15"]').click();
    await page.getByRole("radio").press("Space");
    await page.getByRole("button", { name: /^Confirm .*2027/ }).click();
    await button(page, en.samples.calendar).click();
    await text(page, en.samples.topic).waitFor();
    assert.equal(await page.locator('td[aria-selected="true"] time').getAttribute("datetime"), "2027-04-15");

    await button(page, en.samples.chat).click();
    await page.getByTestId("chat-draft").fill("Demo question for 4B");
    await button(page, en.commonActions.send).click();
    await text(page, "Demo question for 4B").waitFor();
    await page.getByTestId("chat-draft").fill("Demo chat draft");
    await button(page, en.samples.feed).click();
    await page.getByTestId("school-post-draft").fill("Demo update for 4B");
    await button(page, en.schoolPost.post).click();
    await text(page, "Demo update for 4B").waitFor();
    await button(page, en.samples.chat).click();
    assert.equal(await page.getByTestId("chat-draft").inputValue(), "Demo chat draft");
    await button(page, en.samples.grades).click();
    await text(page, en.samples.physics).waitFor();
    await button(page, en.samples.study).click();
    await text(page, en.samples.topic).first().waitFor();
    await confirm(page, demo.reset, demo.resetPrompt);
    await box.waitFor();
    assert.equal(await box.isChecked(), false);
    assert.equal(await text(page, visitor).count(), 0);
    await button(page, en.samples.chat).click();
    assert.equal(await page.getByTestId("chat-draft").inputValue(), "");
    assert.equal(await text(page, "Demo question for 4B").count(), 0);
    await button(page, demo.close).click();
    await sample.waitFor();
    assert.deepEqual(posts, []);
    assert.equal(await page.evaluate(() => localStorage.getItem("schoolmanager.web.entered")), null);
    await page.getByRole("button", { name: /Open web app/ }).click();
    await text(page, "Step 1 of 3").waitFor();
    await button(page, en.introduction.skip).click();
    await page.waitForURL(site + "/home");
    await button(page, en.agenda.addSubject).first().waitFor();
    await sample.click();
    await box.check();
    await button(page, demo.close).click();
    await page.waitForURL(site + "/home");
    await button(page, en.agenda.addSubject).first().waitFor();
    const local = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
    assert.doesNotMatch(local, /sample:added:|Demo (question|update|chat|watercolour)|Watercolour/);
});

test("a signed-in student can try 4B without sharing a message or replacing their profile", async t => {
    const env = await lab(t, directory);
    const page = await signIn(env, env.group.alice);
    const sample = button(page, en.sampleClass.try);
    const draft = page.getByTestId("chat-draft");
    const marker = "PracticeChatFrom4B";
    let shared = false;
    await button(page, "Settings").click();
    await sample.waitFor();
    page.on("request", request => {
        if (request.url().includes(marker) || request.postData()?.includes(marker)) shared = true;
    });

    await sample.click();
    await button(page, en.samples.chat).click();
    await draft.fill(marker);
    await button(page, en.commonActions.send).click();
    await text(page, marker).waitFor();
    await draft.fill(marker + "Draft");
    await button(page, en.samples.feed).click();
    await page.getByTestId("school-post-draft").fill(marker + "Post");
    await button(page, en.schoolPost.post).click();
    await text(page, marker + "Post").waitFor();
    await button(page, en.sampleClass.close).click();

    await page.waitForURL(env.site + "/profile/settings/all");
    await sample.click();
    await button(page, en.samples.chat).click();
    assert.equal(await draft.inputValue(), "");
    assert.equal(await text(page, marker).count(), 0);
    await button(page, en.sampleClass.close).click();
    await page.waitForURL(env.site + "/profile/settings/all");
    await page.goto(env.site + "/profile");
    await text(page, "@" + env.group.alice.subject).waitFor();
    assert.equal(shared, false);
    const retained = await page.evaluate(value => JSON.stringify([localStorage, sessionStorage]).includes(value), marker);
    assert.equal(retained, false);
});

test("the Italian guest class opens offline on a phone and drops demo work on refresh", async t => {
    const { browser, site } = await lab(t, directory);
    const it = require("../../locales/it.json");
    const page = await openPage(browser, { width: 320, height: 568 }, { locale: "it-IT", colorScheme: "dark" });
    await page.goto(site);
    await button(page, it.sampleClass.try).waitFor();
    await readyWorker(page);
    await page.context().setOffline(true);
    await page.goto(site + "/sample-class");
    const first = page.getByRole("checkbox").first();
    await first.check();
    await accessibility(page, "Italian guest class on a small phone");
    await saveExample(page, "classroom-phone");
    await button(page, it.samples.chat).click();
    await page.getByTestId("chat-draft").fill("Domanda di prova");
    await button(page, it.commonActions.send).click();
    await text(page, "Domanda di prova").waitFor();
    await button(page, it.sampleClass.back).click();
    assert.ok(await first.isChecked());
    await page.reload();
    await first.waitFor();
    assert.equal(await first.isChecked(), false);
    await button(page, it.sampleClass.close).click();
    await button(page, it.sampleClass.try).waitFor();
});

test("the sample booking scrolls between the system bars on a small phone", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser, { width: 360, height: 640 }, { isMobile: true, hasTouch: true });
    const session = await page.context().newCDPSession(page);
    const insets = { top: 36, bottom: 48, left: 0, right: 0 };
    await session.send("Emulation.setSafeAreaInsetsOverride", { insets });
    await page.goto(site + "/sample-class");
    await button(page, en.samples.booking).click();
    await page.locator('time[datetime="2027-04-15"]').click();
    await page.getByRole("radio").tap();
    const confirmTime = button(page, /^Confirm .*2027/);
    await confirmTime.scrollIntoViewIfNeeded();

    // Padding at the ends of the list alone still lets a visible button
    // slide under the navigation bar partway through a scroll.
    const viewport = await confirmTime.evaluate(node => {
        for (let parent = node.parentElement; parent; parent = parent.parentElement) {
            if (getComputedStyle(parent).overflowY !== "auto" || parent.scrollHeight <= parent.clientHeight) continue;
            const { left, top, right, bottom } = parent.getBoundingClientRect();
            return { top, bottom: innerHeight - bottom, left, right: innerWidth - right, scrolled: parent.scrollTop > 0 };
        }
    });
    assert.deepEqual(viewport, { ...insets, scrolled: true });
    await confirmTime.tap();
    await page.getByText(/^Your booking .*15.*2027/).waitFor();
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
    // Both empty days remain identifiable by their visible wording. Include
    // the destination for people who can't see the chevron.
    for (const title of [en.agenda.today, en.home.tomorrow.title]) {
        const header = page.getByRole("button", { name: new RegExp("^" + title + " .*" + en.agenda.viewDay + "$") });
        await header.getByText(en.agenda.clear, { exact: true }).waitFor();
    }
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

test("a repeat Home shortcut selects today but a tab switch keeps the chosen date", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser, mobile);
    await page.goto(site);
    await page.getByRole("button", { name: /Open web app/ }).first().click();
    await button(page, en.introduction.skip).click();
    const shortcut = page.getByRole("button", { name: new RegExp("^" + en.agenda.today + " .*" + en.agenda.viewDay + "$") });
    const grid = page.getByRole("grid");
    const chosen = grid.locator('td[aria-selected="true"] time');
    const today = grid.locator('td[aria-selected="true"] button[aria-current="date"] time');
    await shortcut.click();
    const date = await today.getAttribute("datetime");
    assert.equal(new URL(page.url()).searchParams.get("day"), date);

    await button(page, en.monthGrid.next).click();
    const next = grid.locator('time[datetime$="-15"]');
    const other = await next.getAttribute("datetime");
    await next.click();
    assert.notEqual(date, other);
    assert.equal(await chosen.getAttribute("datetime"), other);
    await tab(page, "Home");
    await shortcut.waitFor();
    await tab(page, "Calendar");
    assert.equal(await chosen.getAttribute("datetime"), other);

    await button(page, en.monthGrid.previous).click();
    await tab(page, "Home");
    await shortcut.press("Enter");
    assert.equal(await today.getAttribute("datetime", { timeout: 5000 }), date);

    // Also reset the displayed month if there was no new selection.
    await button(page, en.monthGrid.next).click();
    await tab(page, "Home");
    await shortcut.click();
    assert.equal(await today.getAttribute("datetime", { timeout: 5000 }), date);
});

test("the tour keeps image proportions, keyboard scrolling and navigation on small screens", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser, { width: 320, height: 480 });
    const tour = en.introduction;

    async function fullPreview() {
        const image = page.getByRole("img", { name: en.samples.agenda, exact: true });
        await image.waitFor();
        assert.equal(await image.count(), 1);
        // A resize can finish decoding the phone image as the desktop frame
        // replaces it. Wait for the matching asset and measure that same image.
        const device = page.viewportSize().width >= 820 ? "webDesktop" : "webMobile";
        const asset = image.locator(`img[src*="tour-agenda-${device}-"]`);
        assert.equal(await asset.getAttribute("alt"), "");
        const delta = await asset.evaluate(async img => {
            await img.decode();
            const frame = img.closest('[role="img"]');
            return Math.abs(frame.clientHeight - frame.clientWidth * img.naturalHeight / img.naturalWidth);
        });
        assert.ok(delta < 2, "The preview frame must match the captured image ratio");
    }

    async function visible(name) {
        const target = await button(page, name).boundingBox();
        assert.ok(target.height >= 44 && target.y >= 0 && target.y + target.height <= page.viewportSize().height);
    }

    await page.goto(site);
    const start = page.getByRole("button", { name: /Open web app/ });
    await start.waitFor();
    await fullPreview();
    await start.press("Enter");
    await text(page, "Step 1 of 3").waitFor();
    await fullPreview();
    await accessibility(page, "320px introduction");
    const content = page.getByRole("region", { name: tour.offline.title });
    await button(page, tour.skip).focus();
    await page.keyboard.press("Tab");
    assert.ok(await content.evaluate(node => node === document.activeElement));
    await page.keyboard.press("End");
    await page.waitForFunction(() => document.activeElement.scrollTop > 0);
    await visible(tour.continue);

    for (const viewport of [mobile, { width: 700, height: 300 }, desktop]) {
        await page.setViewportSize(viewport);
        await fullPreview();
        await visible(tour.skip);
        await visible(tour.continue);
        await layout(page, "Responsive preview");
    }
    await page.setViewportSize({ width: 700, height: 300 });
    await button(page, tour.continue).press("Enter");
    await text(page, "Step 2 of 3").waitFor();
    await visible(tour.back);
    await visible(tour.continue);
    await accessibility(page, "Short landscape introduction");
    await button(page, tour.back).press("Enter");
    await text(page, "Step 1 of 3").waitFor();
    await button(page, tour.skip).press("Enter");
    await page.waitForURL(site + "/home");
});

test("offline status follows the installed window's cache without holding up entry", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser, mobile);
    await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
    const { preparing, ready, unavailable } = en.install.offline;
    const context = page.context();
    // Hold the first real offline pack. Never synthesize a worker
    // response or let this interception change the file contents.
    const gate = Promise.withResolvers();
    await context.route(site + "/offline-*.bin", async route => {
        await gate.promise;
        await route.continue();
    }, { times: 1 });
    try {
        await page.goto(site);
        await text(page, preparing).waitFor();
        await page.getByRole("button", { name: /^Open web app/ }).first().click();
        await button(page, en.introduction.skip).click();
        await button(page, en.agenda.addSubject).first().waitFor();
        await text(page, preparing).waitFor();
    } finally {
        gate.resolve();
    }

    await readyWorker(page);
    await text(page, preparing).waitFor({ state: "hidden" });
    await page.goto(site + "/?landing=1");
    await text(page, ready).waitFor();
    // Simulate eviction in this empty profile. A previous success is
    // insufficient if a file has since disappeared.
    assert.ok(await page.evaluate(async () => {
        const key = (await caches.keys()).find(name => name.startsWith("school-manager-shell-"));
        return (await caches.open(key)).delete("/icons/school-mono.png");
    }));
    await page.reload();
    await text(page, unavailable).waitFor();
    assert.equal(await text(page, ready).count(), 0);
    await page.getByRole("button", { name: /^Open web app/ }).first().click();
    await button(page, en.agenda.addSubject).first().waitFor();
});

test("a cold offline launch recovers the tour after a lost browser storage flush", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser, mobile);
    const entry = page.getByRole("button", { name: /Open web app/ }).first();
    await page.goto(site);
    await entry.waitFor();
    await readyWorker(page);
    await entry.click();
    await button(page, en.introduction.skip).waitFor();
    // Simulate an interrupted write only in this empty browser context.
    await page.evaluate(() => localStorage.removeItem("schoolmanager.web.entered"));
    await page.context().setOffline(true);
    await page.reload();
    await button(page, en.introduction.skip).click();
    await button(page, en.agenda.addSubject).first().waitFor();
    await page.evaluate(() => {
        for (const key of ["web.entered", "introduction.completed", "release.acknowledged"]) {
            localStorage.removeItem("schoolmanager." + key);
        }
    });
    await page.goto(site);
    await button(page, en.agenda.addSubject).first().waitFor();
    assert.equal(await button(page, en.introduction.skip).count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem("schoolmanager.release.acknowledged")), draft.identity);
});

test("keyboard focus reveals the tour controls at double zoom", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser);
    const tour = en.introduction;
    await page.goto(site);
    const start = page.getByRole("button", { name: /Open web app/ }).first();
    await start.waitFor();
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 });
    await start.press("Enter");
    await button(page, tour.skip).focus();
    await page.keyboard.press("Tab");
    assert.ok(await page.getByRole("region", { name: tour.offline.title })
        .evaluate(node => document.activeElement === node));

    async function checkFocus(name) {
        const bounds = await button(page, name).evaluate(node => {
            const rect = node.getBoundingClientRect();
            const { width, height, offsetLeft, offsetTop, scale } = visualViewport;
            return {
                focused: node === document.activeElement, scale,
                visible: rect.left >= offsetLeft && rect.top >= offsetTop
                    && rect.right <= width + offsetLeft && rect.bottom <= height + offsetTop,
            };
        });
        assert.deepEqual(bounds, { focused: true, scale: 2, visible: true }, name);
    }

    await page.keyboard.press("Tab");
    await checkFocus(tour.continue);
    await page.keyboard.press("Enter");
    await text(page, "Step 2 of 3").waitFor();
    await page.keyboard.press("Shift+Tab");
    await checkFocus(tour.back);
    await page.keyboard.press("Enter");
    await text(page, "Step 1 of 3").waitFor();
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

async function createWork(page, kind, value) {
    const create = button(page, en.agenda[kind]).first();
    if (!await create.isVisible()) await button(page, en.agenda.addWork).first().click();
    await create.click();
    await field(page, en.commonActions.title).fill(value);
    await button(page, "Create").click();
    await page.waitForURL(/\/(home|registry)$/);
}

test("a cold sign-in installs every offline route without a burst of file requests", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser, mobile);
    const requests = [];
    page.context().on("request", request => {
        const url = new URL(request.url());
        if (url.origin === site && request.serviceWorker()) requests.push(url.pathname);
    });
    await page.goto(site + "/welcome/account/migrate");
    await page.getByRole("textbox").first().waitFor();
    await readyWorker(page);
    const paths = await page.evaluate(async () => {
        const name = (await caches.keys()).find(key => key.startsWith("school-manager-shell-"));
        return (await (await caches.open(name)).keys()).map(item => new URL(item.url).pathname);
    });
    const worker = await readFile(directory + "/service-worker.js", "utf8");
    const shell = JSON.parse(/^const SHELL = (.+);$/m.exec(worker)[1]);
    assert.deepEqual(paths.sort(), shell.files.map(([path]) => path).sort());
    assert.ok(shell.packs.length && shell.packs.every(pack => requests.includes(pack.url)));
    const { web } = require("../../../config/performance-budgets.json");
    assert.ok(requests.length <= web.offlineInstallRequests, "The offline install exceeded its request budget");
    t.diagnostic(requests.length + " worker requests for " + paths.length + " cached files");
});

test("a guest upgrading from 1.0.5 can add a subject to the same offline class", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser, mobile);
    await page.goto(site + "/home");
    await button(page, en.agenda.addSubject).first().waitFor();
    await readyWorker(page);

    // The old app selected the class by storage key but left _id empty.
    const key = "@app:classData:oflclsid";
    const original = {
        _id: "", name: "Offline Class", teachers: [{ name: "Alex", surname: "Sample" }],
        students: [], schedule: [], comunications: [], material: [], files: [],
        homework: [], lessons: [], subjects: [], notes: ["Bring a sketchbook"], addedAt: "", editedAt: 0,
    };
    await page.evaluate(([key, group]) => localStorage.setItem(key, JSON.stringify(group)), [key, original]);
    await page.context().setOffline(true);
    await page.reload();
    const add = button(page, en.agenda.addSubject).first();
    await add.or(text(page, en.agenda.incomplete)).first().waitFor();
    assert.ok(await add.isVisible(), "A returning guest must be able to create a subject");
    const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
    assert.deepEqual(await saved(), { ...original, _id: "oflclsid" });
    await add.click();
    await field(page, "Subject Name").fill("Geometry");
    await button(page, "Create").click();
    await page.waitForURL(site + "/home");
    await page.reload();
    await button(page, en.agenda.addWork).first().waitFor();
    const group = await saved();
    assert.equal(group.subjects.length, 1);
    assert.deepEqual(group.teachers, original.teachers);
    assert.deepEqual(group.notes, original.notes);
});

test("a guest can delete a subject from Registry and restore it after an offline reload", async t => {
    const { browser, site, events } = await lab(t, directory);
    const page = await openPage(browser, mobile, { isMobile: true, hasTouch: true });
    const name = "Art history";
    const remove = button(page, en.trash.subjects + ", " + name);
    await page.goto(site + "/home");
    await button(page, en.agenda.addSubject).first().waitFor();
    await readyWorker(page);
    await page.context().setOffline(true);
    await button(page, en.agenda.addSubject).first().click();
    await field(page, "Subject Name").fill(name);
    await button(page, "Create").click();
    await page.waitForURL(site + "/home");
    await tab(page, "Registry");
    await button(page, "Subjects").click();
    await remove.waitFor();
    const registry = page.getByRole("tab", { name: "Registry", exact: true });
    await page.waitForURL(site + "/registry/subjects");
    assert.equal(await registry.getAttribute("aria-selected"), "true");
    await accessibility(page, "Offline subject list");
    await layout(page, "Offline subject list");
    await remove.click();
    await text(page, en.trash.offlinePrompt.replace("%{name}", name)).waitFor();
    await button(page, en.trash.subjects).click();
    await text(page, en.profile.class.noSubjects).waitFor();
    await page.reload();
    await text(page, en.profile.class.noSubjects).waitFor();
    await button(page, en.trash.deletedItems).click();
    await confirm(page, en.trash.restore, en.trash.restorePrompt.replace("%{name}", name));
    await remove.waitFor();
    await page.reload();
    await remove.waitFor();
    assert.equal(await registry.getAttribute("aria-selected"), "true");
    await page.getByRole("link", { name: /back$/ }).click();
    await page.waitForURL(site + "/registry");
    await button(page, "Subjects").waitFor();
    assert.deepEqual(events, []);
});

test("offline launcher shortcuts show the saved work and preserve the ordinary editor return path", async t => {
    const { browser, site, events } = await lab(t, directory);
    const page = await openPage(browser, mobile, { isMobile: true, hasTouch: true });
    const { shortcuts } = require("../../public/manifest-en.json");
    await page.goto(site + "/home");
    await button(page, en.agenda.addSubject).first().waitFor();
    await readyWorker(page);
    await page.context().setOffline(true);

    for (const [kind, title, route] of [
        ["homework", "Trace the diagram", "/registry/planner"],
        ["session", "Practice the proof", "/ai/history"],
    ]) {
        const shortcut = shortcuts.find(item => new URL(item.url, site).searchParams.get("add") === kind);
        await page.goto(site + shortcut.url);
        await field(page, en.planner.name).fill(title);
        if (kind === "homework") await button(page, en.planner.done).click();
        await button(page, en.commonActions.save).click();
        await page.waitForURL(url => url.pathname === route && !!url.searchParams.get("saved"));
        const saved = button(page, new RegExp("^" + title + " "));
        await saved.waitFor();
        await layout(page, "Launcher " + kind);
        await accessibility(page, "Launcher " + kind);
        if (kind === "session") {
            // Check the previous tab before a reload can lose its stack.
            const journal = page.url();
            await tab(page, "Registry");
            await page.waitForURL(url => ["/registry", "/registry/planner"].includes(url.pathname)
                && !url.searchParams.has("add"));
            await field(page, en.planner.name).waitFor({ state: "hidden" });
            await page.goto(journal);
            await saved.waitFor();
        }
        await page.reload();
        await saved.click();
        await page.waitForURL(url => url.pathname === "/modal/plan");
        assert.equal(await field(page, en.planner.name).inputValue(), title);
        await button(page, en.commonActions.cancel).click();
        await page.waitForURL(url => url.pathname === route && !!url.searchParams.get("saved"));
        await saved.waitFor();
    }
    assert.deepEqual(events, []);
});

test("the journal and calendar keep their place through a personal edit", async t => {
    const { browser, site, events } = await lab(t, directory);
    const page = await openPage(browser, mobile, { isMobile: true, hasTouch: true });
    await page.goto(site + "/ai/history");
    const create = button(page, en.study.new);
    await create.waitFor();
    await readyWorker(page);
    await page.context().setOffline(true);
    const title = field(page, en.planner.name);
    await create.click();
    await title.fill("Study the planets");
    await button(page, en.commonActions.save).click();
    await page.waitForURL(site + "/ai/history");
    const session = button(page, /^Study the planets /);
    await session.click();
    await title.fill("Draft only");
    await page.goBack();
    await page.waitForURL(site + "/ai/history");
    await session.waitFor();

    // A non-default date catches a remounted calendar that silently
    // selects tomorrow. The disclosure must also remain open.
    const calendar = site + "/calendar?day=2030-04-04";
    await page.goto(calendar);
    const add = button(page, en.agenda.create);
    await add.click();
    await button(page, en.agenda.ownExam).click();
    await title.fill("Planetary motion");
    await button(page, en.commonActions.save).click();
    await page.waitForURL(calendar);
    const exam = text(page, "Planetary motion").first();
    await exam.waitFor();
    assert.equal(await add.getAttribute("aria-expanded"), "true");
    await exam.click();
    await title.waitFor();
    await button(page, en.commonActions.cancel).click();
    await page.waitForURL(calendar);
    await exam.waitFor();
    assert.deepEqual(events, []);
});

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

    // Both records now depend on Geometry. Removing the subject must
    // explain the conflict and preserve the lesson and the homework.
    await tab("Registry").click();
    await button(page, en.profile.class.subjects.header.title).click();
    const removeSubject = button(page, en.trash.subjects + ", Geometry");
    await removeSubject.click();
    await text(page, en.trash.offlinePrompt.replace("%{name}", "Geometry")).waitFor();
    await button(page, en.trash.subjects).click();
    await text(page, en.trash.errors.SUBJECT_IN_USE).waitFor();
    await removeSubject.waitFor();
    await tab("Home").click();
    // The tab event precedes the router's history update. Reload the
    // actual Home URL, then check both records against a fresh page.
    await page.waitForURL(site + "/home");
    await page.reload();
    await text(page, "Inscribed angles").first().waitFor();
    await text(page, "Draw a triangle").first().waitFor();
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

test("appearance choices, private assignments and the corner are scoped to one account and screen", async t => {
    const env = await lab(t, directory);
    const { alice, bob } = env.group;
    const appearance = env.site + "/profile/settings/appearance";
    const labels = en.profile.settings.appearance;
    const corner = page => page.getByTestId("appearance-corner");
    const themeMenu = page => page.getByRole("button", { name: /^App Theme / });
    // The title can paint before LauncherIcons updates the document head.
    // Wait for this theme's artwork, then check that the browser can read it.
    const icon = async (page, theme) => {
        const link = page.locator('link[rel="icon"][href*="/icon-' + theme + '/"]');
        const href = await link.getAttribute("href");
        assert.equal(await page.locator('link[rel="icon"]').first().getAttribute("href"), href);
        const size = await link.evaluate(async element => {
            const image = new Image();
            image.src = element.href;
            await image.decode();
            return [image.naturalWidth, image.naturalHeight];
        });
        assert.ok(size[0] > 0 && size[0] === size[1]);
        return { href, size };
    };

    const normal = await signIn(env, bob);
    await readyWorker(normal);
    const cachePaths = page => page.evaluate(async () => {
        const paths = [];
        for (const name of await caches.keys()) {
            const cache = await caches.open(name);
            for (const request of await cache.keys()) paths.push(new URL(request.url).pathname);
        }
        return paths;
    });
    assert.ok((await cachePaths(normal)).some(path => path.includes("icon-default")));
    assert.doesNotMatch((await cachePaths(normal)).join(" "), /rainbow|redgradient/i);
    assert.equal(await corner(normal).count(), 0);
    await normal.goto(appearance);
    await themeMenu(normal).click();
    const list = await normal.getByRole("radio").allTextContents();
    assert.equal(list.length, 4);
    assert.doesNotMatch(await normal.locator("body").innerText(), /rainbow|arcobaleno|red gradient|interrogazioni/i);
    const original = await icon(normal, "default");
    await corner(normal).click();
    await text(normal, "Interrogazioni programmate").waitFor();
    await text(normal, en.developer.title).waitFor();
    const exams = await icon(normal, "exams");
    assert.notEqual(exams.href, original.href);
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
    await readyWorker(locked);
    const assigned = await icon(locked, "rainbow");
    assert.notEqual(assigned.href, original.href);
    const fingerprint = /\.([a-f0-9]{32})\.png$/.exec(assigned.href)[1];
    assert.ok((await cachePaths(locked)).includes("/icons/" + fingerprint + ".png"));
    assert.ok(!(await cachePaths(normal)).includes("/icons/" + fingerprint + ".png"));
    await locked.context().setOffline(true);
    await locked.reload();
    await text(locked, labels.assigned).waitFor();
    assert.deepEqual(await icon(locked, "rainbow"), assigned);
    await locked.context().setOffline(false);
    await normal.goto(appearance);
    await themeMenu(normal).click();
    assert.doesNotMatch(await normal.locator("body").innerText(), /rainbow|arcobaleno/i);
    assert.deepEqual(await icon(normal, "exams"), exams);

    await assign(env, bob, "redgradient");
    await normal.reload();
    await text(normal, labels.redExit).waitFor();
    await icon(normal, "redgradient");
    await themeMenu(normal).click();
    await normal.getByRole("radio", { name: labels.light.text, exact: true }).click();
    await text(normal, labels.redExit).waitFor({ state: "detached" });
    await normal.reload();
    await themeMenu(normal).click();
    assert.equal(await text(normal, labels.redgradient.text).count(), 0);
    await icon(normal, "default");
    assert.equal((await bob.request("account/get")).data.themeGrant, null);
});

test("exam headings follow the activity and manual dates stay readable on a narrow phone", async t => {
    const env = await lab(t, directory);
    const page = await signIn(env, env.group.teacher, { width: 340, height: 650 }, {
        isMobile: true, hasTouch: true, colorScheme: "light",
    });
    const heading = name => page.getByRole("heading", { name, exact: true }).waitFor();
    const choose = async name => {
        await button(page, /^Activity /).click();
        await page.getByRole("radio", { name, exact: true }).click();
    };
    await tab(page, "Home");
    await button(page, en.agenda.addWork).click();
    await button(page, en.booking.scheduled).click();
    await field(page, "Title").fill("Geometry");
    await heading(en.agenda.addExam);
    const date = page.locator("input[type=date]").first();
    await fieldContrast(page, date);
    const through = page.getByLabel(/^Last day · /);
    const end = new Date(await through.inputValue());
    end.setUTCDate(end.getUTCDate() + 42);
    await through.fill(end.toISOString().slice(0, 10));
    const review = button(page, /^Review selected slots/);
    await review.click();
    const periods = page.getByRole("checkbox", { name: /8:00 AM/ });
    await periods.first().waitFor();
    assert.equal(await periods.count(), 12);
    await button(page, /^Show more options/).click();
    assert.ok(await periods.count() > 12);
    const last = periods.last();
    const title = (await last.innerText()).split("\n")[0];
    await last.click();
    const search = field(page, en.commonActions.search);
    await search.fill("no matching period");
    await text(page, en.commonActions.noResults).waitFor();
    await search.fill(title);
    assert.equal(await periods.count(), 1);
    assert.equal(await periods.first().getAttribute("aria-checked"), "false");
    await search.fill("");
    assert.equal(await periods.count(), 12);
    await review.click();
    await choose(en.booking.lesson);
    await heading(en.modal.lesson.create.stack.title);
    await choose(en.booking.exam);
    await heading(en.agenda.addExam);
    assert.equal(await field(page, "Title").inputValue(), "Geometry");

    await button(page, /^Choose from the timetable /).click();
    await page.getByRole("radio", { name: en.booking.custom, exact: true }).click();
    const time = page.locator("input[type=time]");
    for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme });
        await page.waitForFunction(scheme => getComputedStyle(document.querySelector('input[type="time"]')).colorScheme === scheme,
            colorScheme);
        for (const input of [date, time]) {
            assert.match(await input.evaluate(node => getComputedStyle(node).fontFamily), /system-ui/);
            await fieldContrast(page, input);
        }
    }
    await date.focus();
    assert.ok(await date.evaluate(node => document.activeElement === node && getComputedStyle(node).outlineStyle !== "none"));
    await page.setViewportSize({ width: 640, height: 320 });
    await accessibility(page, "Manual exam date in landscape");
    await page.close();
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
    assert.equal(await seats.count(), 1);
    assert.equal((await seats.first().innerText()).split("\n")[0], day.split("\n")[0]);
    const choices = new Set();
    for (let index = 0; index < count - 1; index++) {
        const next = button(student, en.seatCalendar.next);
        if (index === 2) {
            const previous = button(student, en.seatCalendar.previous);
            const [back, forward] = await Promise.all([previous.boundingBox(), next.boundingBox()]);
            assert.ok([back, forward].every(rect => rect.width >= 44 && rect.height >= 44));
            assert.ok(Math.abs(back.y - forward.y) <= 2 && back.x + back.width < forward.x);
            await next.press("Enter");
        } else if (index) await next.click();
        choices.add(await seats.first().innerText());
    }
    assert.equal(choices.size, count - 1);
    assert.equal(await button(student, en.seatCalendar.next).count(), 0);
    await seats.first().click();
    await button(student, /^Confirm /).waitFor();
    await button(student, en.seatCalendar.previous).click();
    assert.equal(await button(student, /^Confirm /).count(), 0);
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

test("offline sign-out keeps the warning and sends pending chat only as the original student", async t => {
    const env = await lab(t, directory);
    const { chat, accountSync } = en;
    const { teacher, alice, bob, classid } = env.group;
    const context = await env.browser.newContext({
        viewport: mobile, reducedMotion: "reduce", timezoneId: "Europe/Rome", locale: "en-GB",
    });
    const shared = { ...env, browser: context };
    const room = env.site + "/profile/chat?classId=" + encodeURIComponent(classid);
    const message = "Which portfolio should I bring?";
    const waiting = page => button(page, accountSync.waiting + " · 1");
    const messages = async () => (await teacher.request("chat/messages", { kind: "class", target: classid })).messages;
    const logout = async page => {
        await page.goto(env.site + "/welcome/account/logout");
        await confirm(page, en.welcome.account.logout.continue, en.welcome.account.logout.description);
    };

    const first = await signIn(shared, alice, mobile);
    await first.goto(room);
    await text(first, chat.empty).waitFor();
    await readyWorker(first);
    await context.setOffline(true);
    await field(first, chat.message).fill(message);
    await button(first, en.commonActions.send).click();
    await waiting(first).click();
    await text(first, message).waitFor();
    await logout(first);
    await text(first, accountSync.revokedLocally).waitFor();
    assert.equal(await text(first, message).count(), 0);
    await first.close();

    // Reuse storage and the service worker across both changes of account.
    await context.setOffline(false);
    const second = await signIn(shared, bob, mobile);
    await second.goto(room);
    await text(second, chat.empty).waitFor();
    assert.equal(await waiting(second).count(), 0);
    assert.deepEqual(await messages(), []);
    await logout(second);
    await second.waitForURL(env.site + "/profile");
    assert.equal(await text(second, accountSync.revokedLocally).count(), 0);
    await second.close();

    const sent = context.waitForEvent("response", { predicate: r => r.url() === env.api + "/api/chat/send" &&
        r.request().method() === "POST" && r.status() === 200 });
    const [owner] = await Promise.all([signIn(shared, alice, mobile), sent]);
    await owner.goto(room);
    await text(owner, message).waitFor();
    await waiting(owner).waitFor({ state: "hidden" });
    assert.deepEqual((await messages()).map(item => [item.username, item.text]), [[alice.subject, message]]);
});

test("Account Overview reports local sign-out when the server cannot confirm it", async t => {
    const env = await lab(t, directory);
    const page = await signIn(env, env.group.alice, mobile);
    await button(page, "Settings").click();
    await button(page, /Manage account & data/).click();
    const sheet = page.getByRole("dialog");
    await page.route(env.api + "/api/account/xcenter/logout", route => route.abort());
    await button(sheet, "Sign out").click();
    await sheet.waitFor({ state: "hidden" });
    await text(page, en.accountSync.revokedLocally).waitFor();
    await button(page, "Continue with X-Center ID").waitFor();
});

test("account details use the signed-in profile and only imported friends can exchange messages", async t => {
    const env = await lab(t, directory);
    const { alice, bob } = env.group;
    const sender = await signIn(env, alice);
    let totalsRequests = 0;
    sender.on("request", req => { if (req.url().endsWith("/api/account/overview")) totalsRequests++; });
    await button(sender, "Settings").click();
    await button(sender, /Manage account & data/).click();
    const sheet = sender.getByRole("dialog");
    await text(sheet, "Sample first").first().waitFor();
    await text(sheet, "@first").first().waitFor();
    await text(sheet, "first@example.test").first().waitFor();
    const photo = sheet.getByRole("img", { name: "Profile photo" });
    await photo.waitFor();
    assert.equal(await photo.count(), 1);
    assert.equal(await photo.getAttribute("alt"), "Profile photo");
    assert.equal(await sheet.locator('div[aria-label="Profile photo"]:not([role])').count(), 0);
    await sender.waitForFunction(() => Array.from(document.querySelectorAll('[role="dialog"] img'))
        .some(img => img.src.startsWith("data:image/png") && img.naturalWidth === 192));
    assert.equal(totalsRequests, 0);
    assert.equal(await sheet.getByText(/Connected apps/).count(), 0);
    assert.equal(await sheet.getByRole("switch").count(), 3);
    await button(sender, "Back to settings").click();

    const conversation = async (page, username) => {
        await page.goto(env.site + "/profile/chat");
        await button(page, "Import friends").waitFor();
        assert.equal(await chatRow(page, username).count(), 0);
        await button(page, "Import friends").click();
        await chatRow(page, username).click();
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
    await text(sender, en.chat.removed).last().waitFor();
    await button(receiver, en.commonActions.refresh).click();
    await text(receiver, en.chat.removed).waitFor();
    assert.equal(await text(receiver, message).count(), 0);
});

test("classmates can reply in Posts without mixing chat drafts or private notices", async t => {
    const env = await lab(t, directory);
    const { chat, schoolPost: post, commonActions } = en;
    const { alice, bob, teacher } = env.group;
    const student = await signIn(env, alice, mobile);
    const classmate = await signIn(env, bob, desktop);
    for (const page of [student, classmate]) {
        await page.bringToFront();
        await page.goto(env.site + "/profile/chat");
        await chatRow(page, "Group 4").click();
        await text(page, chat.empty).waitFor();
        await field(page, chat.message).fill("Only in chat");
        await button(page, chat.postsTab).click();
        await text(page, post.classEmpty).waitFor();
    }
    const question = "Which brushes should I bring?";
    await student.bringToFront();
    const draft = field(student, post.classPlaceholder);
    await draft.fill(question);
    await button(student, chat.chatTab).click();
    assert.equal(await field(student, chat.message).inputValue(), "Only in chat");
    await button(student, chat.postsTab).click();
    assert.equal(await draft.inputValue(), question);
    await button(student, post.post).click();
    await text(student, question).waitFor();
    await classmate.bringToFront();
    await button(classmate, commonActions.refresh).click();
    await button(classmate, post.reply + " · @" + alice.subject).click();
    const answer = "A round one";
    await field(classmate, post.classPlaceholder).fill(answer);
    await button(classmate, post.post).click();
    await text(classmate, answer).waitFor();
    await accessibility(classmate, "Class posts with a reply");
    await saveExample(classmate, "class-posts");
    await student.bringToFront();
    await button(student, commonActions.refresh).click();
    await text(student, answer).waitFor();
    await saveExample(student, "class-posts-phone");
    await layout(student, "Class posts on mobile");

    const { classid } = env.group;
    const scope = { kind: "classFeed", target: classid };
    const { messages } = await teacher.request("chat/messages", scope);
    const original = messages.find(item => item.text === question);
    assert.equal(messages.find(item => item.text === answer).replyTo, original.id);
    await teacher.request("chat/remove", { ...scope, id: original.id, revision: original.revision });
    await button(classmate, commonActions.refresh).click();
    await text(classmate, post.removed).first().waitFor();
    assert.ok(!(await classmate.locator("body").innerText()).includes(question));
    await text(classmate, answer).waitFor();
    await student.bringToFront();
    await button(student, chat.chatTab).click();
    await text(student, chat.empty).waitFor();
    await button(student, chat.noticesTab).click();
    await text(student, en.registry.comunications.warn.nocomunications.text).waitFor({ timeout: 5500 });
    assert.equal(new URL(student.url()).pathname, "/profile/chat");
    await button(student, chat.chatTab).click();
    assert.equal(await field(student, chat.message).inputValue(), "Only in chat");
});

test("Notices stays in the selected conversation and keeps replies private", async t => {
    const env = await lab(t, directory);
    const { teacher, alice, bob, classid } = env.group;
    const { chat, registry: { comunications: notices } } = en;
    const { data: second } = await teacher.request("classes/add", { name: "Group 5" });
    const invite = await teacher.request("invitation/add", {
        targetid: second, for: "class", joinAs: "student", maxUsage: 2,
    });
    for (const student of [alice, bob]) await student.request("invitation/update", { code: invite.data });

    const active = async actor => (await actor.request("account/get", {})).data.settings.activeClassId;
    const initial = await active(alice);
    const other = initial === classid ? second : classid;
    const title = "Friday workshop";
    const { data: id } = await teacher.request("classes/comunications/add", {
        classid: other, title, content: "Meet outside the lab.", requiresConfirmation: true, confirmationType: "message",
    });
    await teacher.request("classes/comunications/add", {
        classid: initial, title: "Other group", content: "Room 3",
    });
    const root = env.site + "/profile/chat?classId=" + other;
    const openNotice = async (actor, size) => {
        const page = await signIn(env, actor, size);
        await page.goto(root);
        await button(page, chat.noticesTab).click({ timeout: 6000 });
        const row = button(page, /^Friday workshop/);
        await row.waitFor({ timeout: 6000 });
        assert.equal(await button(page, /^Other group/).count(), 0);
        assert.equal(page.url(), root);
        await row.click();
        await text(page, "Meet outside the lab.").waitFor();
        return page;
    };
    const student = await openNotice(alice, mobile);
    assert.equal(await button(student, notices.create.title).count(), 0);
    const answer = "I can bring the material.";
    const message = field(student, notices.reply.message);
    await message.waitFor();
    await accessibility(student, "Private notice in a second class");
    await saveExample(student, "class-notices");
    await message.fill(answer);
    await button(student, chat.postsTab).click();
    assert.equal(await field(student, en.schoolPost.classPlaceholder).inputValue(), "");
    await button(student, chat.noticesTab).click();
    await button(student, /^Friday workshop/).click();
    assert.equal(await message.inputValue(), answer);
    await button(student, notices.reply.send).click();
    await text(student, answer).waitFor();
    await button(student, chat.backToNotices).click();
    await text(student, "Meet outside the lab.").waitFor({ state: "hidden" });
    await button(student, chat.chatTab).click();
    await field(student, chat.message).waitFor();
    assert.equal(student.url(), root);
    assert.equal(await active(alice), initial);

    const peer = await openNotice(bob, desktop);
    await field(peer, notices.reply.message).waitFor();
    assert.equal(await text(peer, answer).count(), 0);
    const instructor = await openNotice(teacher, mobile);
    await text(instructor, answer).waitFor();
    await text(instructor, notices.responses.title).waitFor();
    assert.equal((await teacher.request("classes/comunications/get", { comunicationid: id })).data.responses.length, 1);
    const compose = en.modal.comunication.create;
    const name = "Field trip";
    const before = await active(teacher);
    await button(instructor, notices.create.title).click();
    await field(instructor, compose.input.name.title).fill(name);
    await field(instructor, compose.input.description.title).fill("Bring a sketchbook.");
    await button(instructor, compose.confirm).click();
    const trip = button(instructor, /^Field trip/);
    await trip.waitFor();
    assert.equal(instructor.url(), root);
    await trip.click();
    await text(instructor, "Bring a sketchbook.").waitFor();
    await confirm(instructor, en.trash.comunications, en.trash.itemPrompt.replace("%{name}", name));
    await trip.waitFor({ state: "hidden" });
    await button(instructor, /^Friday workshop/).waitFor();
    assert.equal(instructor.url(), root);
    assert.equal(await active(teacher), before);
});

test("a busy conversation keeps its draft during a manual retry", async t => {
    const env = await lab(t, directory);
    const page = await signIn(env, env.group.alice, mobile);
    await page.goto(env.site + "/profile/chat");
    await chatRow(page, "Group 4").click();
    await text(page, en.chat.empty).waitFor();
    const composer = field(page, en.chat.message);
    const refresh = button(page, en.commonActions.refresh);
    const draft = "Did the room change?";
    await composer.fill(draft);

    const messages = env.api + "/api/chat/messages";
    for (const status of [429, 503]) {
        await page.route(messages, route => route.fulfill({
            status, json: { success: false, error: "Internal service detail" },
        }), { times: 1 });
        await refresh.click();
        await text(page, en.chat.busy).waitFor();
        assert.equal(await composer.inputValue(), draft);
        assert.equal(await text(page, "Internal service detail").count(), 0);
        await refresh.click();
        await text(page, en.chat.busy).waitFor({ state: "hidden" });
        assert.equal(await composer.inputValue(), draft);
    }
    await page.close();
});

test("the chat stays in the visible area when a mobile browser pans above its keyboard", async t => {
    const env = await lab(t, directory);
    const page = await signIn(env, env.group.alice, mobile, { isMobile: true, hasTouch: true });
    const display = await page.context().newCDPSession(page);
    const insets = { top: 44, bottom: 34 };
    await display.send("Emulation.setSafeAreaInsetsOverride", { insets });
    await page.goto(env.site + "/profile/chat");
    await chatRow(page, "Group 4").click();
    await text(page, en.chat.empty).waitFor();
    const input = field(page, en.chat.message);
    const send = button(page, en.commonActions.send);
    const back = button(page, en.chat.all);
    const draft = "Where should we meet?";
    await input.fill(draft);
    const initial = await send.boundingBox();
    assert.ok((await back.boundingBox()).y >= insets.top);
    assert.ok(initial.y + initial.height <= mobile.height - insets.bottom);

    // Simulate only the visual viewport, as happens when the OS keyboard
    // covers the bottom of a page. A normal window resize hides this bug.
    async function viewport(height, offsetTop, scale = 1) {
        await page.evaluate(metrics => {
            for (const [key, value] of Object.entries(metrics)) {
                if (metrics.height) Object.defineProperty(visualViewport, key, { configurable: true, value });
                else delete visualViewport[key];
            }
            visualViewport.dispatchEvent(new Event("resize"));
            visualViewport.dispatchEvent(new Event("scroll"));
        }, { height, offsetTop, scale });
    }

    for (const [height, top] of [[470, 0], [434, 114], [434, 296]]) {
        await viewport(height, top);
        await page.waitForFunction(([send, back]) => {
            const button = label => document.querySelector('[aria-label="' + label + '"]');
            const bottom = button(send)?.getBoundingClientRect().bottom;
            const top = button(back)?.getBoundingClientRect().top;
            return top >= visualViewport.offsetTop && bottom <= visualViewport.offsetTop + visualViewport.height;
        }, [en.commonActions.send, en.chat.all]);
        assert.ok((await back.boundingBox()).y >= top);
        const box = await send.boundingBox();
        assert.ok(box.y > top && box.y + box.height <= top + height);
        assert.equal(await input.inputValue(), draft);
    }
    // Zoom should not reflow the message list into the magnified area.
    await viewport(400, 50, 2);
    await page.waitForFunction(([name, y]) => {
        return document.querySelector('[aria-label="' + name + '"]')?.getBoundingClientRect().top === y;
    }, [en.commonActions.send, initial.y]);
    await viewport(0, 0);
    assert.deepEqual(await send.boundingBox(), initial);
});

test("mobile conversations show later replies and keep drafts separate across rooms and sizes", async t => {
    const env = await lab(t, directory);
    const { chat, commonActions } = en;
    async function inbox(actor, friend) {
        const page = await signIn(env, actor, mobile, { colorScheme: "dark", hasTouch: true });
        await page.goto(env.site + "/profile/chat");
        await button(page, chat.import).click();
        await chatRow(page, friend).waitFor();
        return page;
    }
    async function send(page, value, shortcut = false) {
        const composer = field(page, chat.message);
        await composer.fill(value);
        // The text area contains the same text until the server accepts it.
        const sent = page.waitForResponse(response => response.url().endsWith("/api/chat/send"));
        if (shortcut) await composer.press("Control+Enter");
        else await button(page, commonActions.send).click();
        assert.equal((await sent).status(), 200);
        await page.waitForFunction(label => [...document.querySelectorAll("textarea")].some(input =>
            input.getAttribute("aria-label") === label && input.value === ""), chat.message);
        await text(page, value).waitFor();
        assert.equal(await composer.inputValue(), "");
    }

    const first = await inbox(env.group.alice, "@second");
    const search = field(first, chat.search);
    await chatRow(first, "Group 4").waitFor();
    await accessibility(first, "Mobile inbox");
    assert.equal(await search.getAttribute("placeholder"), chat.search);
    await search.fill("unknown");
    await text(first, chat.noResults).waitFor();
    await search.fill("@SEC");
    assert.equal(await chatRow(first, "Group 4").count(), 0);
    await button(first, chat.clear).click();
    await chatRow(first, "@second").click();
    await text(first, chat.empty).waitFor();
    assert.equal(await search.count(), 0);
    await send(first, "Are you going to the library?");
    await send(first, "I have the maths notes.", true);

    // The test provider puts only two records on each page. Fetching
    // just the first page after a reply used to silently drop messages.
    const second = await inbox(env.group.bob, "@first");
    await chatRow(second, "@first").click();
    await text(second, "I have the maths notes.").waitFor();
    await send(second, "Yes, just after lunch.");
    await send(second, "I can bring the exercises.");
    await button(first, commonActions.refresh).click();
    await text(first, "I can bring the exercises.").waitFor();
    await text(first, "Yes, just after lunch.").waitFor();
    assert.equal(await button(first, /Message actions/).count(), 2);
    await accessibility(first, "Mobile message history");
    await button(first, chat.all).click();
    await text(first, "I can bring the exercises.").waitFor();
    await chatRow(first, "@second").click();
    await text(first, "Yes, just after lunch.").waitFor();

    const composer = field(first, chat.message);
    const draft = "I'll save us a table.\nSee you soon!";
    await composer.fill(draft);
    await button(first, chat.all).click();
    await chatRow(first, "Group 4").click();
    await text(first, chat.empty).waitFor();
    assert.equal(await composer.inputValue(), "");
    await button(first, chat.all).click();
    await chatRow(first, "@second").click();
    assert.equal(await composer.inputValue(), draft);
    await first.setViewportSize({ width: 320, height: 480 });
    await composer.fill("A longer draft with line breaks.\n".repeat(12));
    // The browser updates visualViewport before React Native receives its
    // resize event. Measure the input after the new height limit applies.
    await first.waitForFunction(label => [...document.querySelectorAll("textarea")].some(input =>
        input.getAttribute("aria-label") === label &&
        parseFloat(getComputedStyle(input).maxHeight) <= window.visualViewport.height / 4
    ), chat.message, { timeout: 1500 });
    const box = await composer.boundingBox();
    assert.ok(box.height <= 120 && box.height > 46, "The composer should grow within a quarter of the viewport");
    const focus = await composer.evaluate(input => ({
        stroke: getComputedStyle(input.parentElement).outlineWidth,
        inner: getComputedStyle(input).outlineStyle,
        scroll: input.scrollHeight > input.clientHeight,
    }));
    assert.deepEqual(focus, { stroke: "2px", inner: "solid", scroll: true });
    await composer.fill("Short");
    assert.equal((await composer.boundingBox()).height, 46);
    await send(first, "x".repeat(150));
    await layout(first, "Narrow conversation");
    const outOfBounds = await text(first, "x".repeat(150)).evaluate(node => node.scrollWidth > node.clientWidth + 1);
    assert.equal(outOfBounds, false);
    await first.setViewportSize(desktop);
    await search.waitFor();
    await chatRow(first, "Group 4").waitFor();
    assert.equal(await composer.isVisible(), true);
    await accessibility(first, "Split conversation");

    await composer.fill("Private unfinished text");
    await first.route(env.api + "/api/chat/messages", route => route.fulfill({
        status: 403, json: { success: false, error: "Membership revoked" },
    }));
    await button(first, commonActions.refresh).click();
    await text(first, chat.unavailable).waitFor();
    assert.equal(await composer.count(), 0);
    assert.doesNotMatch(await first.locator("body").innerText(), /Private unfinished|going to the library|x{80}/);
});

test("a separately granted administration fixture can also show the provider storage total", async t => {
    const env = await lab(t, directory, { administrative: true });
    const page = await signIn(env, env.group.alice);
    await button(page, "Settings").click();
    await button(page, /Manage account & data/).click();
    await page.getByRole("dialog").getByText("512 KB of 10 MB").first().waitFor();
});

// A textarea already contains the post text. Wait for the school's
// receipt and the cleared editor before checking the actual timeline.
async function publishPost(page, shortcut = false, route = "send") {
    const sent = page.waitForResponse(response => response.request().method() === "POST"
        && response.url().endsWith("/api/chat/" + route));
    if (shortcut) await field(page, en.schoolPost.placeholder).press("Control+Enter");
    else await button(page, en.schoolPost.post).click();
    assert.equal((await sent).status(), 200);
    await page.waitForFunction(label => [...document.querySelectorAll("textarea")].some(input =>
        input.getAttribute("aria-label") === label && input.value === ""), en.schoolPost.placeholder);
}

test("unknown school domains go to the administrator inbox without the personal address", async t => {
    const env = await lab(t, directory);
    const { school } = en;
    const { id } = await env.admin.request("schools/create", {
        name: "Evergreen Academy", city: "Sample City", domain: "school.example",
    });
    const page = await signIn(env, env.group.alice, mobile);
    await page.goto(env.site + "/profile/schools?schoolId=" + id);
    const email = field(page, school.address);
    await email.waitFor();
    assert.equal(await text(page, "Evergreen Academy").count(), 0);
    const domain = "other.example";
    await email.fill("first@" + domain);
    assert.equal(env.mailbox.length, 0);
    await email.press("Enter");
    await text(page, school.reported.replace("%{domain}", domain)).waitFor();
    assert.equal(env.mailbox.length, 0);
    assert.equal(await field(page, school.otp).count(), 0);
    await accessibility(page, "School domain warning");
    await saveExample(page, "school-missing");
    await email.fill("first@school.example");
    assert.ok(await button(page, school.send).isEnabled());

    const office = await signIn(env, env.admin, mobile);
    await office.goto(env.site + "/profile/schools");
    await button(office, school.manage).waitFor();
    assert.equal(await text(office, "Evergreen Academy").count(), 0);
    assert.equal(await button(office, domain).count(), 0);
    await button(office, school.manage).click();
    await button(office, domain).waitFor();
    assert.equal(await office.getByText(/first@/).count(), 0);
    await accessibility(office, "School domain reports");
    await button(office, domain).click();
    assert.equal(await field(office, school.domain).inputValue(), domain);
    await button(office, en.commonActions.cancel).click();
    await confirm(office, school.dismissDomain, school.dismissNotice.replace("%{domain}", domain));
    await button(office, domain).waitFor({ state: "hidden" });
    await button(office, "Evergreen Academy Sample City · school.example").waitFor();
});

test("school admission verifies only the school mailbox and lets a peer check a badge without joining", async t => {
    const env = await lab(t, directory);
    const { school, library, commonActions } = en;
    const office = await signIn(env, env.admin);
    await office.goto(env.site + "/profile/schools");
    await button(office, school.manage).click();
    await button(office, school.create).click();
    await field(office, school.name).fill("Evergreen Academy");
    await field(office, school.city).fill("Sample City");
    await field(office, school.domain).fill("school.example");
    const creating = office.waitForResponse(response => response.url().endsWith("/api/schools/create"));
    await button(office, school.create).click();
    const { id: schoolId } = await (await creating).json();
    await button(office, school.transfers).waitFor();
    assert.equal(await button(office, school.feed).count(), 0);
    const page = await signIn(env, env.group.alice, mobile);
    await page.goto(env.site + "/profile/schools");
    await field(page, school.address).waitFor();
    assert.equal(await text(page, "Evergreen Academy").count(), 0);
    assert.equal(await button(page, school.manage).count(), 0);
    await field(page, school.address).fill("first@incomplete");
    await field(page, school.address).press("Tab");
    await text(page, school.invalidAddress).waitFor();
    assert.ok(await button(page, school.send).isDisabled());
    assert.equal(await button(page, school.check).count(), 0);
    await field(page, school.address).fill("first@school.example");
    await button(page, school.send).click();
    await field(page, school.otp).waitFor();
    assert.equal(env.mailbox.length, 1);
    await saveExample(page, "school-check");
    // The code stays inside the isolated process. Never put it in traces.
    await field(page, school.otp).fill(env.mailbox[0].text.match(/\b\d{6}\b/)[0]);
    await text(page, school.reviewNotice).waitFor();
    await accessibility(page, "School email verification");
    await loseReceipt(page, env.api + "/api/schools/enroll", async () => {
        await button(page, school.check).click();
        await button(page, school.events).waitFor();
    });
    await button(page, school.badge).click();
    await button(page, school.generate).waitFor();
    await saveExample(page, "school-badge");
    const peer = await signIn(env, env.group.bob, mobile);
    await peer.goto(env.site + "/profile/schools");
    await button(peer, school.checkBadge).click();
    await button(peer, school.typeCode).waitFor();
    await saveExample(peer, "school-scan");
    await button(peer, school.typeCode).click();
    const manual = field(peer, school.manual);
    const outlines = {};
    for (const colorScheme of ["dark", "light"]) {
        await peer.emulateMedia({ colorScheme });
        await peer.waitForFunction(({ label, background }) => {
            const input = document.querySelector('input[aria-label="' + label + '"]');
            return input && getComputedStyle(input).backgroundColor === background;
        }, { label: school.manual, background: colorScheme === "dark" ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)" });
        outlines[colorScheme] = (await fieldContrast(peer, manual)).toFixed(2);
    }
    console.log("School badge input minimum contrast", outlines);
    await manual.fill("unfinished");
    assert.equal(await text(peer, school.invalidQR).count(), 0);
    await manual.press("Tab");
    await text(peer, school.invalidQR).waitFor();
    assert.ok(await button(peer, school.validate).isDisabled());
    const ticket = await env.group.alice.request("schools/badge", { schoolId });
    assert.equal(ticket.expiresIn, 60);
    const grouped = ticket.code.match(/.{4}/g).join(" ");
    await field(peer, school.manual).fill(grouped);
    assert.equal(await text(peer, school.invalidQR).count(), 0);
    await accessibility(peer, "School badge confirmation");
    await manual.press("Enter");
    await text(peer, school.confirmed).waitFor();
    await peer.getByText(/@first/).waitFor();
    await accessibility(peer, "School badge result");
    await button(peer, school.checkAnother).click();
    await button(peer, school.typeCode).click();
    await field(peer, school.manual).fill(ticket.code);
    await button(peer, school.validate).click();
    await text(peer, school.expired).waitFor();
    assert.equal(await manual.inputValue(), "");
    await button(peer, school.all).click();
    await field(peer, school.address).waitFor();
    assert.equal(await text(peer, "Evergreen Academy").count(), 0);

    await button(page, school.documents).click();
    await accessibility(page, "School documents");
    await page.reload();
    await button(page, "Evergreen Academy Sample City · school.example").waitFor();
    await saveExample(page, "school-list");
    await accessibility(page, "My schools");

    await button(office, school.all).click();
    await button(office, "Evergreen Academy Sample City · school.example").click();
    await confirm(office, school.appoint, school.appointInfo);
    await button(office, school.demote).waitFor();
    await button(page, "Evergreen Academy Sample City · school.example").click();
    await button(page, school.newEvent).click();
    await field(page, commonActions.title).fill("Science evening");
    await field(page, school.location).fill("Room 2");
    await page.context().setOffline(true);
    await text(page, en.accountSync.queueHint).waitFor();
    assert.equal(await field(page, commonActions.title).inputValue(), "Science evening");
    await button(page, school.publish).click();
    await text(page, en.accountSync.waiting).waitFor();
    await page.context().setOffline(false);
    await text(page, en.accountSync.waiting).waitFor({ state: "hidden" });
    await text(page, "Science evening").waitFor();
    await button(page, school.documents).click();
    await button(page, library.add).click();
    await button(page, library.form).click();
    await field(page, library.url).fill("https://school.example/consent");
    await field(page, commonActions.title).fill("Parent consent");
    await button(page, school.publish).click();
    await button(page, /^Parent consent /).waitFor();
    await button(page, school.feed).click();
    await page.getByRole("article").filter({ hasText: "Science evening" }).waitFor();
    assert.equal(await text(page, en.schoolPost.empty).count(), 0);
    await field(page, en.schoolPost.placeholder).fill("The form is available.");
    await publishPost(page);
    await text(page, "The form is available.").waitFor();
    await confirm(office, school.demote, school.demoteInfo);
    await button(office, school.disable).waitFor();
    await button(page, commonActions.back).click();
    await page.waitForURL(env.site + "/profile/schools");
    await button(page, /^Parent consent /).waitFor();
    await button(page, library.add).waitFor({ state: "hidden" });
    await confirm(office, school.disable, school.disableInfo);
    await button(office, school.enable).waitFor();
    await button(page, commonActions.refresh).click();
    await text(page, school.suspended).waitFor();
    for (const name of [school.feed, school.badge, school.verify, school.office, /^Parent consent /]) {
        assert.equal(await button(page, name).count(), 0);
    }
    await confirm(office, school.enable, school.enableInfo);
    await button(office, school.disable).waitFor();
    await button(page, commonActions.refresh).click();
    await button(page, /^Parent consent /).waitFor();
    assert.equal(await button(page, library.add).count(), 0);
});

test("an email transfer needs an independent administrator and a second proof after approval", async t => {
    const env = await lab(t, directory);
    const { school } = en;
    const { id: schoolId } = await env.admin.request("schools/create", {
        name: "Evergreen Academy", city: "Sample City", domain: "school.example",
    });
    const email = "shared@school.example";
    const code = () => env.mailbox.at(-1).text.match(/\b\d{6}\b/)[0];
    await env.group.alice.request("schools/email", { schoolId, email });
    await env.group.alice.request("schools/enroll", { schoolId, email, otp: code() });

    const page = await signIn(env, env.group.bob, mobile);
    await page.goto(env.site + "/profile/schools");
    await field(page, school.address).fill(email);
    await button(page, school.send).click();
    await field(page, school.otp).waitFor();
    await field(page, school.otp).fill(code());
    await button(page, school.check).click();
    await text(page, school.reviewSent).waitFor();
    assert.equal(await button(page, school.events).count(), 0);

    const office = await signIn(env, env.admin, mobile);
    await office.goto(env.site + "/profile/schools?view=office&schoolId=" + schoolId);
    await button(office, school.transfers).click();
    await office.getByText(/@first/).waitFor();
    await office.getByText(/@second/).waitFor();
    await layout(office, "Review email transfers");
    await accessibility(office, "Review email transfers");
    await confirm(office, school.approveTransfer, school.approveInfo);
    await text(office, school.noTransfers).waitFor();
    for (const actor of [env.group.alice, env.group.bob]) await actor.request("schools/events", { schoolId }, 403);
    await button(page, school.resend).click();
    await field(page, school.otp).waitFor();
    await field(page, school.otp).fill(code());
    // Simulate storage throttling *after* the one-time code was consumed.
    // The member can finish later without entering a second code.
    const records = env.group.bob.client.records;
    const save = records.put;
    records.put = async (...args) => {
        if (args[0] === "schools") throw Object.assign(new Error("Busy"), { status: 429 });
        return save(...args);
    };
    try {
        await button(page, school.check).click();
        await text(page, school.limited).waitFor();
    } finally {
        records.put = save;
    }
    await button(page, school.resume).click();
    await button(page, school.events).waitFor();
    await env.group.alice.request("schools/events", { schoolId }, 403);
});

test("the download cards use verified package links and explain stale or unavailable releases", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser, mobile);
    const labels = en.introduction.landing;
    const repository = "https://github.com/Xarber/school-manager";
    const source = repository + "/releases/download/0.0/apps.json";
    const releases = "https://api.github.com/repos/Xarber/school-manager/releases?per_page=50";
    const stable = require("../../data/publishedReleases.json").find(item => item.tag === "v1.0.5");
    // Replay the established legacy package contract. The browser never
    // fetches a real APK, opens a store or leaves the isolated test origin.
    const assets = Object.entries(stable.legacyAssets).map(([platform, info]) => {
        const name = "school-manager-" + stable.tag + (platform === "ios" ? "-ios.ipa" : "-android.apk");
        return { name, state: "uploaded", digest: "sha256:" + info.sha256, size: info.size,
            browser_download_url: repository + "/releases/download/" + stable.tag + "/" + name };
    });
    const good = { tag_name: stable.tag, draft: false, prerelease: false, published_at: "2026-08-19T22:35:50Z", assets };
    const catalog = [{ ...good, tag_name: "0.0" }, { ...good, draft: true }, good];
    let offline = false;
    await page.route(releases, route => route.fulfill({
        status: offline ? 503 : 200, json: offline ? {} : catalog, headers: { "Access-Control-Allow-Origin": "*" },
    }));
    await page.goto(site);
    await button(page, labels.install).click();
    await text(page, labels.debug).waitFor();
    const links = page.locator(".sm-packages .sm-download");
    assert.equal(await links.count(), 2);
    for (const asset of assets) {
        const link = page.locator('a[href="' + asset.browser_download_url + '"]');
        assert.match(await link.innerText(), /Download v1\.0\.5/);
        assert.ok(!(await link.innerText()).includes(asset.name));
    }
    const add = page.getByRole("link", { name: labels.alt });
    assert.equal(await add.getAttribute("href"), "https://altdirect.app/?url=" + encodeURIComponent(source));
    assert.equal(await page.getByRole("link", { name: labels.obtainium }).getAttribute("href"),
        "obtainium://add/" + encodeURIComponent(repository));
    assert.equal(await page.getByRole("link", { name: "AltSource JSON" }).getAttribute("href"), source);
    await page.waitForFunction(() => Array.from(document.querySelectorAll(".sm-badges img")).every(img => img.naturalWidth));
    await accessibility(page, "Mobile download cards");
    await page.setViewportSize(desktop);
    await accessibility(page, "Desktop download cards");

    offline = true;
    await page.evaluate(() => {
        const key = "schoolmanager.public.releases.v1";
        const cached = JSON.parse(localStorage.getItem(key));
        localStorage.setItem(key, JSON.stringify({ ...cached, checked: Date.now() - 3_700_000 }));
    });
    await page.reload();
    await text(page, labels.stale).waitFor();
    assert.equal(await links.count(), 2);
    await page.evaluate(() => localStorage.removeItem("schoolmanager.public.releases.v1"));
    await page.reload();
    await text(page, labels.unavailable).waitFor();
    assert.equal(await links.count(), 0);

    // Test a release signed with the managed key. The 1.0.5 APK cannot
    // be replaced in place, so show the data warning before downloading.
    const { describe } = require("./generate-release-notes");
    const { context, fileName } = require("./build-context");
    const revision = "a".repeat(40);
    const info = context("master", revision, stable.commit, { GITHUB_RUN_NUMBER: "87" });
    const artifacts = Object.fromEntries(info.formats.map((kind, index) => [kind, {
        name: fileName(info, kind), size: 8000 + index, sha256: String(index).repeat(64),
    }]));
    Object.assign(artifacts.apk, { universal: true, minSdk: 24, certificate: "b".repeat(64) });
    Object.assign(artifacts.ipa, { unsigned: true, minimum: "16.4" });
    catalog.unshift({
        ...good, tag_name: info.tag, body: describe(info, { revision, build: info.number, artifacts }),
        assets: Object.values(artifacts).map(file => ({
            name: file.name, state: "uploaded", digest: "sha256:" + file.sha256, size: file.size,
            browser_download_url: repository + "/releases/download/" + info.tag + "/" + file.name,
        })),
    });
    offline = false;
    await page.setViewportSize(mobile);
    await page.reload();
    await text(page, labels.olderAndroid).waitFor();
    assert.equal(await text(page, labels.debug).count(), 0);
    assert.equal(await links.count(), 2);
    await accessibility(page, "Android signing change");
});

test("Chrome accepts the installable manifest and offers its own installation event", async t => {
    const { context, site } = await lab(t, directory, { regular: true });
    const page = context.pages()[0] || await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Page.enable");
    await page.addInitScript(() => {
        window.addEventListener("beforeinstallprompt", event => { window.canInstall = event.isTrusted; });
    });
    await page.goto(site);
    await readyWorker(page);
    const manifest = await cdp.send("Page.getAppManifest");
    for (const meta of ["application-name", "apple-mobile-web-app-title"]) {
        const label = page.locator('meta[name="' + meta + '"]');
        assert.equal(await label.getAttribute("content"), "School Manager");
    }
    assert.equal(manifest.url, site + "/manifest.webmanifest");
    assert.deepEqual(manifest.errors, []);
    const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
    assert.deepEqual(installabilityErrors, []);

    // A user interaction can be required. Do not actually install a
    // loopback app into the developer's operating system.
    await button(page, en.introduction.landing.install).click();
    await page.waitForFunction(() => window.canInstall);
    await button(page, en.install.action).waitFor();
    await accessibility(page, "Browser installation");
});

test("a simulated desktop overlay hides both installation choices", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser);
    // Keep this UI test independent of the actual Linux PWA installation.
    await page.addInitScript(() => {
        const match = window.matchMedia.bind(window);
        window.matchMedia = query => query.includes("(display-mode: window-controls-overlay)")
            ? match("all") : match(query);
    });
    await page.goto(site);
    await button(page, en.introduction.landing.install).click();
    assert.equal(await button(page, en.install.action).count(), 0);
    assert.equal(await text(page, en.install.menu).count(), 0);
});

test("skipped updates wait for Home, fit a short screen and acknowledge one release", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser, { width: 695, height: 318 }, { colorScheme: "dark" });
    const key = "schoolmanager.release.acknowledged";
    const seen = () => page.evaluate(name => localStorage.getItem(name), key);
    const previous = "1.0.4-dev";
    const notes = en.releaseNotes;
    await page.goto(site + "/profile");
    await page.evaluate(({ key, previous }) => {
        localStorage.setItem("schoolmanager.introduction.completed", "yes");
        localStorage.setItem(key, previous);
    }, { key, previous });
    await page.goto(site + "/profile/settings/all");
    await page.getByTestId("school-version").waitFor();
    assert.equal(await seen(), previous);
    assert.equal(await text(page, notes.whatsNew).count(), 0);

    await tab(page, "Home");
    const dialog = page.getByRole("dialog");
    await text(dialog, notes.skipped).waitFor();
    await text(dialog, notes.whatsNew).waitFor();
    assert.equal(await seen(), previous);
    assert.equal(await dialog.getByRole("button").count(), 2);
    await accessibility(page, "Skipped releases");
    await button(dialog, notes.dismiss).focus();
    await page.keyboard.press("Tab");
    assert.equal(await button(dialog, notes.full).evaluate(node => document.activeElement === node), true);
    await page.keyboard.press("Enter");
    await page.waitForURL(site + "/profile/settings/changelog-" + draft.identity);
    await text(page, notes.recovery.title).waitFor();
    assert.equal(await seen(), draft.identity);

    await page.goto(site + "/home");
    await button(page, en.agenda.addSubject).first().waitFor();
    // Give the delayed after-startup announcement a chance to repeat.
    await page.waitForTimeout(800);
    assert.equal(await page.getByRole("dialog").count(), 0);
});

test("offline idea exchange keeps duplicates out and expiry removes private tools from Back", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser);
    const ideas = en.ideas;
    const tools = en.developer;
    const title = "Group assessments by learning period";
    await page.goto(site + "/profile");
    await button(page, "Settings").click();
    await readyWorker(page);
    await page.context().setOffline(true);
    const version = page.getByTestId("school-version");
    await version.click({ clickCount: 3, delay: 75 });
    await button(page, tools.title).click();
    await button(page, ideas.title).click();
    await button(page, ideas.add).click();
    await field(page, "Title").fill(title);
    await button(page, "Save").click();
    await text(page, title).waitFor();
    await button(page, ideas.tools).click();
    const [download] = await Promise.all([page.waitForEvent("download"), button(page, ideas.export).click()]);
    const buffer = await readFile(await download.path());
    const exported = JSON.parse(buffer);
    assert.equal(exported.ideas.length, 1);
    assert.equal(exported.ideas[0].title, title);
    const [picker] = await Promise.all([page.waitForEvent("filechooser"), button(page, ideas.import).click()]);
    await picker.setFiles({ name: "IDEAS.json", mimeType: "application/json", buffer });
    await page.getByText(ideas.same + " · 1").waitFor();
    assert.ok(await button(page, ideas.apply + " · 0").isDisabled());
    await tab(page, "Calendar");
    await tab(page, "Profile");
    await page.waitForURL(site + "/profile/settings/all");
    await version.waitFor();
    assert.equal(await button(page, tools.title).count(), 0);
    assert.equal(await page.getByRole("link", { name: /Developer Options/ }).count(), 0);
    await page.getByRole("link", { name: /back$/ }).click();
    await page.waitForURL(site + "/profile");
    await button(page, "Settings").click();
    await version.click({ clickCount: 3, delay: 75 });
    await button(page, tools.title).click();
    await button(page, ideas.title).click();
    await text(page, title).waitFor();
});

test("the desktop content policy permits app styles and icons but blocks unrelated CSS", async t => {
    const { prepareStyles, readStyles, checkStyles } = require("./desktop-styles");
    const { csp } = require("../../src-tauri/tauri.conf.json").app.security;
    const nonce = require("node:crypto").randomBytes(20).toString("base64");
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser, { width: 1180, height: 800 }, { serviceWorkers: "block" });
    // The local export has no Rust process. Apply the same per-document
    // style nonce Tauri assigns before opening the window.
    await page.route(site + "/**", async route => {
        if (route.request().resourceType() !== "document") return route.continue();
        const source = await readFile(require("node:path").resolve(directory, "index.html"), "utf8");
        const body = prepareStyles(source).replace(/<style /g, '<style nonce="' + nonce + '" ');
        const policy = csp.replace("style-src 'self'", "style-src 'self' 'nonce-" + nonce + "'");
        await route.fulfill({ contentType: "text/html", body, headers: { "content-security-policy": policy } });
    });
    await page.addInitScript(() => {
        window.blockedStyles = [];
        document.addEventListener("securitypolicyviolation", event => {
            if (event.effectiveDirective === "style-src-elem") window.blockedStyles.push(event.blockedURI);
        });
    });
    await page.goto(site + "/profile/settings/all");
    await page.getByTestId("school-version").click({ clickCount: 3, delay: 75 });
    await button(page, en.developer.title).click();
    await page.getByRole("checkbox", { name: en.samples.enable, exact: true }).check();
    await button(page, en.samples.title).click();
    const agenda = page.getByTestId("sample-agenda-light");
    await agenda.waitFor();
    await page.evaluate(() => document.fonts.ready);
    checkStyles(await page.evaluate(readStyles));
    assert.ok((await agenda.boundingBox()).width >= 820);
    await button(page, "Render · 1").click();
    await button(page, en.samples.zip).waitFor();
    assert.deepEqual(await page.evaluate(() => window.blockedStyles), []);
    assert.ok(await page.evaluate(() => document.getElementById("expo-image-styles")?.sheet?.cssRules.length > 0));
    assert.match(csp, /(?:^|; )media-src 'self' blob:;/);
    const accepted = await page.evaluate(() => {
        const style = document.createElement("style");
        style.textContent = "body { --unexpected: value; }";
        document.head.append(style);
        return Boolean(style.sheet);
    });
    assert.equal(accepted, false);
});

test("a verified campus is local to the signed-out tab and never receives account credentials", async t => {
    const env = await lab(t, directory, { campus: true });
    const { site, group, api, campus } = env;
    const label = en.hosting;
    const common = en.commonActions;
    async function settings(page) {
        await page.goto(site + "/profile/settings/all");
        await page.getByTestId("school-version").click({ clickCount: 3, delay: 75 });
        await button(page, en.developer.title).click();
        await button(page, label.title).click();
        await text(page, label.active).waitFor();
    }
    const signedIn = await signIn(env, group.alice);
    await settings(signedIn);
    await button(signedIn, label.new).click();
    await field(signedIn, label.name).fill("Classroom");
    await field(signedIn, label.code).fill(campus.code);
    await button(signedIn, label.test).click();
    await text(signedIn, label.verified).waitFor();
    await text(signedIn, label.signedIn).waitFor();
    assert.equal(await button(signedIn, label.switch).count(), 0);

    // These two tabs share local storage while keeping their own server.
    const context = await env.browser.newContext({ viewport: desktop, locale: "en-GB", reducedMotion: "reduce" });
    context.setDefaultTimeout(10000);
    const page = await context.newPage();
    await settings(page);
    await button(page, label.new).click();
    await field(page, label.name).fill("School lab");
    await field(page, label.code).fill(campus.code.replace(campus.origin, "https://unavailable.test"));
    await button(page, label.test).click();
    await text(page, label.failed).waitFor();
    assert.equal(await button(page, label.switch).count(), 0);
    assert.ok(await button(page, common.save).isDisabled());
    await field(page, label.code).fill(campus.code);
    await button(page, label.test).click();
    await text(page, label.verified).waitFor();
    await text(page, /^Campus lab ·/).waitFor();
    await button(page, label.fingerprint).click();
    await text(page, "xid-campus-test").waitFor();
    await button(page, common.save).click();
    await button(page, /^School lab/).click();
    await button(page, label.test).click();
    const checks = page.waitForResponse(response => response.url() === campus.origin + "/");
    await confirm(page, label.switch, label.warn + " " + campus.origin);
    assert.ok((await checks).ok());
    await settings(page);
    await text(page, label.override + " · " + common.online).waitFor();
    assert.ok(campus.requests.filter(item => item.path === "/.well-known/school-manager").length >= 3);
    assert.ok(campus.requests.some(item => item.path === "/"));
    const other = await context.newPage();
    await settings(other);
    await text(other, label.default + " · " + common.online).waitFor();
    await text(other, api).first().waitFor();
    const restored = page.waitForResponse(response => response.url() === api + "/");
    await confirm(page, label.reset, label.warn + " " + api);
    assert.ok((await restored).ok());
    await settings(page);
    await text(page, label.default + " · " + common.online).waitFor();
    await button(page, /^School lab/).click();
    await confirm(page, common.remove, label.remove);
    await button(page, label.new).waitFor();
    assert.equal(await button(page, /^School lab/).count(), 0);
    assert.ok(campus.requests.every(item => !item.credentials));
});

test("a web update rejects an incomplete release and preserves a lesson draft in another tab", async t => {
    const { browser, release, site } = await lab(t, directory, { webRelease: true });
    const context = await browser.newContext({ viewport: desktop, locale: "en-GB", reducedMotion: "reduce" });
    context.setDefaultTimeout(15000);
    const editor = await context.newPage();
    await editor.goto(site + "/home");
    await readyWorker(editor);
    await button(editor, en.agenda.addSubject).first().click();
    await field(editor, "Subject Name").fill("Geometry");
    await button(editor, "Create").click();
    await editor.waitForURL(site + "/home");
    await button(editor, en.agenda.addWork).first().click();
    await button(editor, en.agenda.addLesson).first().click();
    const draftTitle = "The median of a triangle";
    const title = field(editor, en.commonActions.title);
    await title.fill(draftTitle);

    const page = await context.newPage();
    const check = button(page, en.updates.check);
    const marker = page.locator('meta[name="school-lab"]');
    const shells = () => page.evaluate(async () => (await caches.keys())
        .filter(name => name.startsWith("school-manager-shell-")).map(name => name.slice(-24)).sort());

    await page.goto(site + "/profile/settings/updates");
    await text(page, en.updates.current).waitFor();
    if (process.env.SCHOOL_DEPLOYMENT?.startsWith("smtest")) {
        const { version } = require("../../app.json").expo;
        const number = process.env.BUILD_NUMBER;
        assert.match(number || "", /^[1-9]\d*$/);
        const installed = [version, en.updates.build + " " + number, en.releaseNotes.development].join(" · ");
        assert.equal(await text(page, installed).isVisible(), true, "Expected " + installed + " in Updates and history");
    }
    assert.deepEqual(await shells(), [release.previous]);
    release.interrupt();
    await check.click();
    await text(page, en.updates.error.check).waitFor();
    assert.deepEqual(await shells(), [release.previous]);
    assert.equal(await marker.count(), 0);

    release.publish();
    await check.click();
    await button(page, en.updates.action.web).waitFor({ timeout: 45000 });
    assert.deepEqual(await shells(), [release.previous, release.id].sort());
    assert.equal(await marker.count(), 0);
    for (const change of require("./web-shell").releaseSummary().en.highlights) {
        await text(page, change.title).waitFor();
    }
    await button(page, en.updates.action.web).click();
    await text(page, en.updates.confirm.web).waitFor();
    assert.equal(await marker.count(), 0);
    await button(page, en.updates.action.web).click();
    await marker.waitFor({ state: "attached" });
    await check.waitFor();
    assert.equal(await marker.getAttribute("content"), "next");
    assert.deepEqual(await shells(), [release.id]);

    assert.equal(await title.inputValue(), draftTitle);
    assert.equal(await editor.locator('meta[name="school-lab"]').count(), 0);
    await context.setOffline(true);
    await button(editor, "Create").click();
    await editor.waitForURL(site + "/home");
    await text(editor, draftTitle).first().waitFor();
    assert.equal(await button(editor, en.updates.action.web).count(), 0);
    const previousFiles = await editor.evaluate(async () => {
        const name = (await caches.keys()).find(key => key.startsWith("school-manager-previous-"));
        if (!name) return [];
        return (await (await caches.open(name)).keys()).map(file => new URL(file.url).pathname);
    });
    assert.ok(previousFiles.includes(release.planner));
    assert.ok(previousFiles.every(file => /^\/_expo\/static\/js\/web\/(planner|entry)-[a-f0-9]{32}\.js$/.test(file)));
    // A tab still running the old entry point requests the old chunk name.
    await tab(editor, "Registry");
    await button(editor, en.planner.title + " " + en.agenda.personalHint).click();
    await editor.getByRole("heading", { name: en.planner.title, exact: true }).waitFor();
    await tab(editor, "Home");
    await editor.waitForURL(site + "/home");
    await text(editor, draftTitle).first().waitFor();
    await editor.reload();
    await text(editor, draftTitle).first().waitFor();
    assert.equal(await editor.locator('meta[name="school-lab"]').getAttribute("content"), "next");
});

test("two offline tabs see each other's lessons without losing edits or stale form text", async t => {
    const { browser, site } = await lab(t, directory);
    const context = await browser.newContext({ viewport: desktop, locale: "en-GB", reducedMotion: "reduce" });
    context.setDefaultTimeout(12000);
    const writer = await context.newPage();
    await writer.goto(site + "/home");
    await readyWorker(writer);
    const peer = await context.newPage();
    await peer.goto(site + "/home");
    await button(peer, en.agenda.addSubject).first().waitFor();
    assert.equal(await peer.evaluate(() => !!navigator.locks), true);
    await context.setOffline(true);

    await button(writer, en.agenda.addSubject).first().click();
    await field(writer, "Subject Name").fill("Geometry");
    await button(writer, "Create").click();
    await writer.waitForURL(site + "/home");
    await button(peer, en.agenda.addWork).first().waitFor();
    const tabs = [writer, peer];
    await Promise.all(tabs.map(async (page, index) => {
        await button(page, en.agenda.addWork).first().click();
        await button(page, en.agenda.addLesson).first().click();
        await field(page, en.commonActions.title).fill(index ? "Bisectors" : "Parallels");
    }));
    await Promise.all(tabs.map(page => button(page, "Create").click()));
    for (const page of tabs) {
        await page.waitForURL(site + "/home");
        await text(page, "Bisectors").first().waitFor();
        await text(page, "Parallels").first().click();
        await button(page, en.commonActions.edit).click();
    }
    const mine = field(peer, en.commonActions.title);
    await mine.fill("Draft in the other tab");
    await field(writer, en.commonActions.title).fill("Parallel lines");
    await button(writer, en.commonActions.save).click();
    await text(peer, en.booking.assignmentChanged).waitFor();
    assert.equal(await mine.inputValue(), "Draft in the other tab");
    assert.ok(await button(peer, en.commonActions.save).isDisabled());
    await button(peer, en.commonActions.cancel).first().click();
    await peer.goto(site + "/home");
    for (const title of ["Parallel lines", "Bisectors"]) await text(peer, title).first().waitFor();
});

test("a guest can cancel a period then fill and reopen a week without the network", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser, mobile, { isMobile: true, hasTouch: true });
    const week = en.weekPlan;
    await page.goto(site + "/home");
    await readyWorker(page);
    await page.context().setOffline(true);
    await button(page, en.agenda.addSubject).first().click();
    await field(page, "Subject Name").fill("Music");
    await button(page, "Create").click();
    await page.waitForURL(site + "/home");
    await page.goto(site + "/registry/schedule");
    await button(page, week.title).first().click();
    await button(page, week.add).click();
    await button(page, week.back).click();
    assert.ok(await button(page, week.save).isDisabled());
    await button(page, week.add).click();
    await button(page, week.apply).click();
    await button(page, /^Day /).click();
    await page.getByRole("radio", { name: "Wednesday" }).click();
    await page.getByRole("checkbox", { name: /Free period/ }).click();
    await layout(page, "Guest week planner");
    await button(page, week.save).click();
    await page.waitForURL(site + "/registry/schedule");
    await page.reload();
    await button(page, week.title).first().click();
    await button(page, /^Day /).click();
    await page.getByRole("radio", { name: "Wednesday" }).click();
    await text(page, /08:00 – 09:00 · Music/).first().waitFor();
});

test("guest Search handles an invalid time and opens a lesson draft while offline", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser);
    await page.goto(site + "/ai");
    await readyWorker(page);
    await page.context().setOffline(true);
    await field(page, en.study.search).fill("New lesson at 33:25: A river");
    await text(page, en.searchActions.invalidDate).waitFor();
    await field(page, en.study.search).fill("New lesson at 13:15: A river");
    await button(page, /^Review for my offline class /).click();
    await page.waitForURL(site + "/modal/review");
    assert.equal(await field(page, "Title").inputValue(), "A river");
    await page.reload();
    await text(page, en.searchActions.expired).waitFor();
    assert.equal(await field(page, "Title").count(), 0);
});

test("saved themes follow one account and never appear as an escape from a locked appearance", async t => {
    const env = await lab(t, directory);
    const { alice, bob } = env.group;
    const url = env.site + "/profile/settings/appearance";
    const labels = en.savedThemes;
    const page = await signIn(env, alice);
    const save = target => target.waitForResponse(item =>
        item.url() === env.api + "/api/account/update" && item.status() === 200);
    const mode = async (target, name) => {
        await button(target, /^App Theme /).click();
        const saved = save(target);
        await target.getByRole("radio", { name, exact: true }).click();
        await saved;
    };
    await page.goto(url);
    await mode(page, "Dark");
    await button(page, labels.title).click();
    await field(page, labels.name).fill("Cinema");
    const saved = save(page);
    await button(page, labels.save).click();
    await saved;
    await field(page, labels.name).fill("cinema");
    await text(page, labels.duplicate).waitFor();
    assert.ok(await button(page, labels.save).isDisabled());
    await mode(page, "Light");

    const second = await signIn(env, alice, mobile);
    await second.goto(url);
    await button(second, labels.title).click();
    await button(second, "Saved appearance Cinema").waitFor();
    const applied = save(second);
    await button(second, labels.apply).click();
    await applied;
    await button(second, "App Theme Dark").waitFor();
    const peer = await signIn(env, bob);
    await peer.goto(url);
    await button(peer, labels.title).click();
    assert.equal(await button(peer, "Saved appearance Cinema").count(), 0);

    await assign(env, alice, "rainbow");
    await second.reload();
    await text(second, en.profile.settings.appearance.assigned).waitFor();
    assert.equal(await button(second, labels.title).count(), 0);
    await assign(env, alice, null);
    await second.reload();
    await button(second, labels.title).click();
    await button(second, "Saved appearance Cinema").waitFor();
    const removed = save(second);
    await confirm(second, en.commonActions.remove, labels.confirm);
    await removed;
    await button(second, "Saved appearance Cinema").waitFor({ state: "hidden" });
    await button(second, "App Theme Dark").waitFor();
});

test("the keyboard calendar separates focus from selection and keeps one tab stop", async t => {
    const { browser, site } = await lab(t, directory);
    const page = await openPage(browser);
    await page.goto(site + "/calendar?day=2028-01-31");
    const month = page.getByRole("grid");
    const cursor = month.locator('button[tabindex="0"]');
    const chosen = month.locator('td[aria-selected="true"] time');
    const position = () => cursor.locator("time").getAttribute("datetime");
    await month.getByRole("columnheader", { name: "Monday" }).waitFor();
    assert.equal(await position(), "2028-01-31");
    await cursor.focus();
    await page.keyboard.press("PageDown");
    assert.equal(await position(), "2028-02-29");
    await page.keyboard.press("ArrowRight");
    assert.equal(await position(), "2028-03-01");
    assert.equal(await chosen.count(), 0);
    await page.keyboard.press("Home");
    assert.equal(await position(), "2028-02-28");
    await page.keyboard.press("Enter");
    assert.equal(await chosen.getAttribute("datetime"), "2028-02-28");
    await page.keyboard.press("End");
    assert.equal(await position(), "2028-03-05");
    await page.keyboard.press("Space");
    assert.equal(await chosen.getAttribute("datetime"), "2028-03-05");
    assert.equal(await month.getByRole("button").count(), 35);
    await accessibility(page, "Keyboard calendar");

    const next = button(page, en.monthGrid.next);
    await next.click();
    assert.ok(await next.evaluate(element => element === document.activeElement));
    await button(page, en.monthGrid.previous).click();
    assert.equal(await chosen.getAttribute("datetime"), "2028-03-05");
    await button(page, en.agenda.today).click();
    await month.locator('td[aria-selected="true"] button[aria-current="date"]').waitFor();
    await page.setViewportSize({ width: 320, height: 480 });
    await page.emulateMedia({ colorScheme: "dark" });
    await layout(page, "Small calendar");
    await accessibility(page, "Small dark calendar");
    await page.addStyleTag({ content: "html{font-size:200% !important}" });
    await text(page, en.monthGrid.scroll).waitFor();
    await cursor.focus();
    await page.keyboard.press("Home");
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => {
        const viewport = document.querySelector(".sm-month-viewport");
        const selected = viewport.querySelector('td[aria-selected="true"] time');
        if (!selected) return false;
        const frame = viewport.getBoundingClientRect();
        const date = selected.getBoundingClientRect();
        return frame.right >= date.right && frame.left <= date.left;
    });
    assert.ok(await month.locator("time").evaluateAll(entries => entries.every(time =>
        time.getBoundingClientRect().width + 4 < time.closest("td").getBoundingClientRect().width
    )));
    await accessibility(page, "Double-size keyboard calendar");
});

test("school post actions and replies work from the keyboard with either motion preference", async t => {
    const env = await lab(t, directory, { sample: true });
    const post = en.schoolPost;
    const author = "@" + env.group.teacher.subject;
    const focused = async item => assert.ok(await item.evaluate(node => document.activeElement === node));

    for (const reducedMotion of ["reduce", "no-preference"]) {
        const page = await signIn(env, env.group.alice, desktop, { reducedMotion });
        await page.goto(env.site + "/profile/chat?schoolId=" + encodeURIComponent(env.schoolId));
        const article = page.getByRole("article").filter({ has: page.getByText(/^The gallery visit form/) });
        const options = button(article, post.options + " · " + author);
        const reply = button(article, post.reply + " · " + author);
        const copy = button(article, post.copy);
        const editor = field(page, post.placeholder);

        if (reducedMotion === "reduce") {
            await article.evaluate(node => {
                node.addEventListener("animationstart", () => { node.dataset.motion = "played"; });
            });
        }
        await options.focus();
        await page.keyboard.press("Enter");
        await copy.waitFor();
        assert.equal(await options.getAttribute("aria-expanded"), "true");
        await focused(options);
        await page.keyboard.press("Tab");
        await focused(reply);
        await page.keyboard.press("Tab");
        await focused(copy);
        if (reducedMotion === "reduce") assert.equal(await article.getAttribute("data-motion"), null);

        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Shift+Tab");
        await focused(options);
        await page.keyboard.press("Space");
        await copy.waitFor({ state: "detached" });
        assert.equal(await options.getAttribute("aria-expanded"), "false");
        await page.keyboard.press("Tab");
        await focused(reply);
        await page.keyboard.press("Enter");
        await focused(editor);
        await page.keyboard.type("See you there.");
        await page.keyboard.press("Enter");
        assert.equal(await editor.inputValue(), author + " See you there.\n");
        await page.close();
    }
});

test("long links wrap inside individual and grouped messages and school posts", async t => {
    const env = await lab(t, directory, { sample: true });
    const page = await signIn(env, env.group.alice, { width: 320, height: 568 }, { hasTouch: true });
    const link = "https://library.example.invalid/units/" + "c".repeat(220);

    // A clipped bubble can pass the page width check. Measure the actual
    // lines in the delivered message, excluding the draft in the textarea.
    const wrapped = async name => {
        const body = text(page, link).and(page.locator("div, span"));
        await body.scrollIntoViewIfNeeded();
        await layout(page, name);
        const fits = await body.evaluate(node => {
            const range = document.createRange();
            range.selectNodeContents(node);
            const lines = Array.from(range.getClientRects());
            const box = node.getBoundingClientRect();
            return lines.length > 1 && box.left >= -1 && box.right <= document.documentElement.clientWidth + 1
                && lines.every(line => line.left >= box.left - 1 && line.right <= box.right + 1);
        });
        assert.ok(fits, name);
    };

    await page.goto(env.site + "/profile/chat");
    await chatRow(page, "Group 4").click();
    for (const message of [link, "Bring your worksheet"]) {
        await field(page, en.chat.message).fill(message);
        await button(page, en.commonActions.send).click();
        await text(page, message).and(page.locator("div, span")).waitFor();
        await wrapped(message === link ? "Message" : "Grouped message");
    }

    await page.goto(env.site + "/profile/chat?schoolId=" + encodeURIComponent(env.schoolId));
    await field(page, en.schoolPost.placeholder).fill(link);
    await publishPost(page);
    await wrapped("School post");
});

test("school and class feeds keep Post out of the empty editor at the bottom", async t => {
    const env = await lab(t, directory, { sample: true });
    await env.group.teacher.request("chat/send", {
        kind: "classFeed", target: env.group.classid, id: crypto.randomUUID(),
        text: "We’ll sketch the gallery entrance on Friday. Bring a pencil and a notebook.",
    });
    const page = await signIn(env, env.group.alice, { width: 375, height: 720 }, { hasTouch: true });
    const { schoolPost: post } = en;
    for (const isClass of [false, true]) {
        const path = isClass ? "classId=" + env.group.classid : "schoolId=" + env.schoolId;
        await page.goto(env.site + "/profile/chat?" + path);
        if (isClass) await button(page, en.chat.postsTab).click();
        const editor = field(page, isClass ? post.classPlaceholder : post.placeholder);
        const audience = text(page, isClass ? post.classAudience : post.audience);
        const submit = button(page, post.post);
        const add = button(page, en.media.add);
        await editor.waitFor();
        const initial = await editor.boundingBox();
        assert.ok(initial.y > 720 - 185, "Keep the editor against the bottom edge of the room");
        assert.equal(await submit.count(), 0);
        if (!isClass) await saveExample(page, "school-posts-phone");
        await editor.tap();
        await audience.waitFor();
        await editor.fill("   ");
        assert.equal(await submit.count(), 0);
        await editor.fill("Field trip photos");
        await submit.waitFor();
        const writing = await editor.boundingBox();
        const publish = await submit.boundingBox();
        assert.ok(writing.width >= initial.width - 1);
        assert.ok(publish.y >= writing.y + writing.height);
        assert.ok(publish.height >= 44 && publish.x + publish.width <= 375);
        assert.ok(await submit.isEnabled());
        await saveExample(page, isClass ? "class-composer" : "school-composer");
        if (await add.count()) {
            await add.click();
            await button(page, en.media.library).waitFor();
            await add.click();
            assert.equal(await editor.inputValue(), "Field trip photos");
        }
        await editor.fill("");
        await editor.blur();
        await audience.waitFor({ state: "hidden" });
        assert.ok(Math.abs((await editor.boundingBox()).y - initial.y) <= 1);
        assert.equal(await submit.count(), 0);
        await layout(page, isClass ? "New class post" : "New school post");
    }
});

test("replying from further down the feed keeps the keyboard in the editor", async t => {
    const env = await lab(t, directory, { sample: true });
    const { schoolId, group: { teacher, alice } } = env;
    const { schoolPost: post } = en;
    await teacher.request("chat/send", {
        kind: "school", target: schoolId, id: crypto.randomUUID(), text: "Details " + "x".repeat(380),
    });
    for (let i = 1; i <= 4; i++) await alice.request("chat/send", {
        kind: "school", target: schoolId, id: crypto.randomUUID(), text: "Room " + i + " will be open after lunch.",
    });
    const page = await signIn(env, alice, { width: 320, height: 480 }, { hasTouch: true });
    await page.goto(env.site + "/profile/chat?schoolId=" + encodeURIComponent(schoolId));
    const original = page.getByRole("article").filter({ has: page.getByText(/^The gallery visit form/) });
    const reply = button(original, post.reply + " · @" + teacher.subject);
    await reply.waitFor();
    await layout(page, "School timeline with a long word");
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 });
    const scrollPosition = item => item.evaluate(node => {
        for (let parent = node.parentElement; parent; parent = parent.parentElement) {
            if (getComputedStyle(parent).overflowY === "auto" && parent.scrollHeight > parent.clientHeight) return parent.scrollTop;
        }
        return 0;
    });
    const editor = field(page, post.placeholder);
    const dock = await editor.boundingBox();
    await reply.scrollIntoViewIfNeeded();
    const offset = await scrollPosition(reply);
    assert.ok(offset > 0);
    assert.equal((await editor.boundingBox()).y, dock.y);
    await reply.press("Enter");

    // Let focus settle without refocusing through Locator.fill. Reply
    // should not scroll the feed all the way back to its first item.
    await button(page, post.post).waitFor();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.ok(await scrollPosition(reply) >= offset - 1);
    assert.ok(await editor.evaluate(input => document.activeElement === input));
    await page.keyboard.type("Thank you");
    assert.equal(await editor.inputValue(), "@" + teacher.subject + " Thank you");
    await page.keyboard.press("Tab");
    // The attachment control stays to the right of the editor. Its
    // position and tab order must not change after the first character.
    const add = button(page, en.media.add);
    if (await add.count()) {
        assert.ok(await add.evaluate(control => document.activeElement === control));
        await page.keyboard.press("Tab");
    }
    assert.ok(await button(page, post.post).evaluate(control => document.activeElement === control));
});

test("the school and class audience, draft and Post fit above tall and landscape keyboards", async t => {
    const env = await lab(t, directory, { sample: true });
    const page = await signIn(env, env.group.alice, mobile, { isMobile: true, hasTouch: true });
    const { schoolPost: post } = en;
    for (const isClass of [false, true]) {
        const path = isClass ? "classId=" + env.group.classid : "schoolId=" + env.schoolId;
        await page.goto(env.site + "/profile/chat?" + path);
        if (isClass) await button(page, en.chat.postsTab).click();
        const editor = field(page, isClass ? post.classPlaceholder : post.placeholder);
        await editor.waitFor();
        const draft = "The last bus leaves at five.\n".repeat(135);
        await editor.fill(draft);

        const submit = button(page, post.post);
        const audience = text(page, isClass ? post.classAudience : post.audience);
        const remaining = text(page, String(4000 - draft.length));
        // Rotate with the keyboard up. The full page is taller than the
        // visual viewport, even when the keyboard covers most of the room.
        for (const [width, height, visible] of [[736, 360, 125], [320, 576, 194], [375, 640, 230]]) {
            await page.setViewportSize({ width, height });
            await page.evaluate(value => {
                Object.defineProperty(visualViewport, "height", { configurable: true, value });
                visualViewport.dispatchEvent(new Event("resize"));
            }, visible);
            await page.waitForFunction(label => {
                const button = document.querySelector('[aria-label="' + label + '"]');
                return button?.getBoundingClientRect().bottom <= visualViewport.height;
            }, post.post, { timeout: 5000 });
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            for (const control of [audience, editor, remaining, submit]) {
                const box = await control.boundingBox();
                assert.ok(box && box.y > 0 && box.y + box.height <= visible && box.x >= 0 && box.x + box.width <= width);
            }
            // Padding and the attachment button used to consume the entire
            // text area even though its rounded container was still visible.
            const space = await editor.evaluate(input => {
                const style = getComputedStyle(input);
                return input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
            });
            assert.ok(space >= 120, `${space} px left to write at ${width} px`);
            assert.ok(await editor.evaluate(input => document.activeElement === input));
            await layout(page, isClass ? "Short class editor" : "Short school editor");
        }
        await page.evaluate(() => {
            delete visualViewport.height;
            visualViewport.dispatchEvent(new Event("resize"));
        });
        await page.waitForFunction(label =>
            document.querySelector('[aria-label="' + label + '"]')?.getBoundingClientRect().top > 230, post.post);
        assert.equal(await editor.inputValue(), draft);
    }
});

test("a school reply keeps the entire pending draft and retries a lost receipt without posting twice", async t => {
    const env = await lab(t, directory, { sample: true });
    const { alice, teacher } = env.group;
    const { schoolPost: post } = en;
    const page = await signIn(env, alice, { width: 320, height: 480 }, { hasTouch: true, colorScheme: "dark" });
    await page.goto(env.site + "/profile/chat?schoolId=" + encodeURIComponent(env.schoolId));

    // At the input limit, adding the author's name would truncate the draft.
    const editor = field(page, post.placeholder);
    const full = "📚".repeat(2000);
    const author = "@" + teacher.subject;
    const reply = button(page, post.reply + " · " + author);
    await editor.fill(full);
    await reply.click();
    await text(page, post.full).waitFor();
    assert.ok(await editor.inputValue() === full);

    const question = "What time does the workshop start? È alle 15? 📚";
    await editor.fill(question);
    await reply.click();
    const expected = author + " " + question;
    assert.equal(await editor.inputValue(), expected);
    const pending = button(page, en.accountSync.waiting + " · 1");
    await loseReceipt(page, env.api + "/api/chat/send", async () => {
        await button(page, post.post).click();
        await pending.waitFor();
    });
    await pending.click();
    await text(page, expected).first().waitFor();
    await text(page, en.accountSync.unconfirmed).waitFor();
    assert.equal(await editor.inputValue(), "");

    // Check the reader's copy as well as the writer's visible timeline.
    const copies = async () => {
        const { messages } = await teacher.request("chat/messages", { kind: "school", target: env.schoolId });
        return messages.filter(item => item.text === expected).map(item => item.id);
    };
    const original = await copies();
    assert.equal(original.length, 1);
    const retried = page.waitForResponse(response => response.url() === env.api + "/api/chat/send" &&
        response.request().method() === "POST");
    await button(page, en.accountSync.retrySend).click();
    assert.equal((await (await retried).json()).message.id, original[0]);
    await pending.waitFor({ state: "hidden" });
    const delivered = page.getByRole("article").filter({ hasText: expected });
    await delivered.first().waitFor();
    assert.equal(await delivered.count(), 1);
    assert.deepEqual(await copies(), original);
});

test("school posts run newest first, preserve drafts and enforce membership and moderation", async t => {
    const env = await lab(t, directory, { sample: true });
    const { schoolId, group, admin } = env;
    const { schoolPost: post, commonActions } = en;
    const author = "@" + group.teacher.subject;
    const feed = env.site + "/profile/chat?schoolId=" + encodeURIComponent(schoolId);
    const student = await signIn(env, group.alice, mobile, { colorScheme: "dark", hasTouch: true });
    await student.goto(feed);
    const firstPost = student.getByText(/^The gallery visit form/);
    await firstPost.waitFor();
    assert.equal(await field(student, en.chat.message).count(), 0);
    const article = student.getByRole("article").filter({ has: firstPost });
    assert.equal(await article.count(), 1);
    const published = article.locator("time");
    const instant = new Date(await published.getAttribute("datetime"));
    assert.ok(Number.isFinite(instant.getTime()) && instant.getFullYear() > 2000);
    const fullDate = await published.getAttribute("title");
    assert.ok(fullDate.includes(String(instant.getFullYear())));
    assert.ok((await article.ariaSnapshot()).includes(fullDate), "The accessible post should include the full date");
    const options = button(student, post.options + " · " + author);
    await options.click();
    await button(student, post.copy).waitFor();
    assert.equal(await button(student, post.remove).count(), 0);
    await options.click();
    await accessibility(student, "School feed");

    const composer = field(student, post.placeholder);
    assert.equal(await composer.getAttribute("placeholder"), post.placeholder);
    const reply = author + " Thanks for the reminder!";
    await composer.fill("Thanks for the reminder!");
    await button(student, post.reply + " · " + author).click();
    assert.equal(await composer.inputValue(), reply);
    await text(student, post.audience).waitFor();
    await publishPost(student);
    const sent = text(student, reply);
    await sent.waitFor();
    assert.equal(await composer.inputValue(), "");
    assert.ok((await sent.boundingBox()).y < (await firstPost.boundingBox()).y);

    const staff = await signIn(env, group.teacher, desktop);
    await staff.goto(feed);
    await text(staff, reply).waitFor();
    await button(staff, post.options + " · @" + group.alice.subject).click();
    await accessibility(staff, "Moderating a school post");
    await confirm(staff, post.remove, post.confirm);
    await text(staff, post.removed).waitFor();
    await button(student, commonActions.refresh).click();
    await text(student, post.removed).waitFor();
    assert.equal(await sent.count(), 0);
    // The moderation tombstone is not a post. The calendar entry remains.
    assert.equal(await student.getByRole("article").count(), 2);
    await text(student, "Art gallery visit").waitFor();

    const long = "Workshop details\n" + "Bring a notebook and a pencil. ".repeat(20);
    const editor = field(staff, post.placeholder);
    await editor.fill(long);
    await publishPost(staff, true);
    await button(staff, post.more).click();
    await button(staff, post.less).waitFor();
    await student.setViewportSize({ width: 320, height: 480 });
    await composer.fill("Private draft");
    await layout(student, "Small school post editor");

    const members = await admin.request("schools/members", { schoolId });
    const member = members.data.find(person => !person.administrator);
    await admin.request("schools/member", {
        schoolId, id: member.id, revision: member.revision, action: "disable",
    });
    await button(student, commonActions.refresh).click();
    await text(student, en.chat.unavailable).waitFor();
    assert.equal(await composer.count(), 0);
    assert.equal(await firstPost.count(), 0);
    assert.equal(await text(student, "Private draft").count(), 0);
});

async function chooseAttachments(page, source, files) {
    await button(page, en.media.add).click();
    await button(page, source).waitFor();
    const picker = page.waitForEvent("filechooser");
    await button(page, source).click();
    await (await picker).setFiles(files);
    await button(page, en.media.discard + " " + files.length).waitFor();
}

test("offline class chat shows the queued copy, cancels an attachment and delivers only the next message", async t => {
    const env = await lab(t, directory);
    const { alice, teacher, classid } = env.group;
    const { chat, media, commonActions, accountSync } = en;
    const page = await signIn(env, alice, mobile);
    await page.goto(env.site + "/profile/chat?classId=" + encodeURIComponent(classid));
    await text(page, chat.empty).waitFor();
    const editor = field(page, chat.message);
    const pending = button(page, accountSync.waiting + " · 1");
    const messages = async () => (await teacher.request("chat/messages", { kind: "class", target: classid })).messages;
    await chooseAttachments(page, media.files, [{ name: "Notes.txt", mimeType: "text/plain", buffer: Buffer.from("Sample") }]);
    await editor.fill("Not ready to share");
    await page.context().setOffline(true);
    await button(page, commonActions.send).click();
    await pending.click();
    await text(page, "Not ready to share").waitFor();
    await page.getByText(/^Notes\.txt · /).waitFor();
    await text(page, accountSync.savedOffline).waitFor();
    assert.equal(await text(page, accountSync.queueHint).count(), 0);
    assert.equal(await button(page, accountSync.retrySend).count(), 0);
    await accessibility(page, "Pending attachment");
    await saveExample(page, "chat-outbox");
    await confirm(page, accountSync.cancelSend, accountSync.cancelWarning);
    await pending.waitFor({ state: "hidden" });
    assert.equal((await messages()).length, 0);

    await editor.fill("Check the timetable");
    await button(page, commonActions.send).click();
    await pending.waitFor();
    assert.equal(await editor.inputValue(), "");
    const sent = page.waitForResponse(response => response.url() === env.api + "/api/chat/send" &&
        response.request().method() === "POST");
    await page.context().setOffline(false);
    assert.equal((await sent).status(), 200);
    await pending.waitFor({ state: "hidden" });
    await text(page, "Check the timetable").waitFor();
    assert.deepEqual((await messages()).map(item => item.text), ["Check the timetable"]);
});

test("two tabs reconnect after saving different class messages and reloading one offline", async t => {
    const env = await lab(t, directory);
    const { teacher, alice, classid } = env.group;
    const { chat, accountSync, commonActions } = en;
    const context = await env.browser.newContext({
        viewport: mobile, reducedMotion: "reduce", timezoneId: "Europe/Rome", locale: "en-GB",
    });
    const first = await signIn({ ...env, browser: context }, alice, mobile);
    const second = await context.newPage();
    const pages = [first, second];
    const drafts = ["Blue pencils and sketchbook", "The second bus leaves at eight"];
    const waiting = page => button(page, accountSync.waiting + " · 2");
    const messages = async () => (await teacher.request("chat/messages", { kind: "class", target: classid })).messages;
    for (const page of pages) {
        await page.goto(env.site + "/profile/chat?classId=" + encodeURIComponent(classid));
        await text(page, chat.empty).waitFor();
        await readyWorker(page);
    }

    await context.setOffline(true);
    await Promise.all(pages.map((page, i) => field(page, chat.message).fill(drafts[i])));
    await Promise.all(pages.map(page => button(page, commonActions.send).click()));
    await Promise.all(pages.map(page => waiting(page).waitFor()));
    await second.reload();
    await waiting(second).click();
    for (const draft of drafts) await text(second, draft).waitFor();
    assert.equal((await messages()).length, 0);

    // Both tabs can observe the connection change. Only one should send each copy.
    const receipts = [];
    context.on("response", response => {
        if (response.request().method() === "POST" && response.url() === env.api + "/api/chat/send") {
            receipts.push(response.status());
        }
    });
    await context.setOffline(false);
    for (const page of pages) {
        await page.bringToFront();
        await waiting(page).waitFor({ state: "hidden" });
        for (const draft of drafts) await text(page, draft).waitFor();
    }
    const delivered = await messages();
    assert.deepEqual(delivered.map(item => item.text).sort(), [...drafts].sort());
    assert.equal(new Set(delivered.map(item => item.id)).size, 2);
    assert.deepEqual(receipts, [200, 200]);
});

test("a withdrawn event leaves the inbox as well as the school feed", async t => {
    const env = await lab(t, directory, { sample: true });
    const { schoolId, group } = env;
    const title = "Library open evening";
    const { data } = await group.teacher.request("schools/event", {
        schoolId, title, date: new Date(Date.now() + 86400000).toISOString(), location: "Library", revision: 0,
    });
    const page = await signIn(env, group.alice, mobile);
    await page.goto(env.site + "/profile/chat");
    const row = chatRow(page, "Evergreen Academy");
    await row.click();
    const event = page.getByRole("article").filter({ hasText: title });
    await event.waitFor();
    await button(page, en.chat.all).click();
    await row.filter({ hasText: title }).waitFor();
    await row.click();
    await event.waitFor();
    await group.teacher.request("schools/event", { schoolId, id: data.id, revision: data._revision, remove: true });
    await button(page, en.commonActions.refresh).click();
    await event.waitFor({ state: "detached" });
    await button(page, en.chat.all).click();
    await row.waitFor();
    assert.doesNotMatch(await row.innerText(), /Library open evening/);
    assert.match(await row.innerText(), /The gallery visit form/);
});

const jerseys = { blue: "#115daf", gold: "#efbd46" };

async function albumPhotos(page) {
    const photos = await page.evaluate(colors => colors.map(color => {
        const canvas = document.createElement("canvas");
        canvas.width = 120;
        canvas.height = 80;
        const drawing = canvas.getContext("2d");
        drawing.fillStyle = color;
        drawing.fillRect(0, 0, canvas.width, canvas.height);
        return canvas.toDataURL().split(",")[1];
    }), Object.values(jerseys));
    return photos.map((image, index) => ({
        name: index + ".png", mimeType: "image/png", buffer: Buffer.from(image, "base64"),
    }));
}

// A decoded image can still have a height of zero. Sample the center of
// the viewer so this also catches an empty page after rotating the phone.
async function visiblePhoto(viewer, color, source = "files") {
    const { PNG } = require("pngjs");
    const page = viewer.page();
    const photo = viewer.locator("img").first();
    await photo.waitFor({ state: "visible", timeout: 5000 });
    const decoded = await photo.evaluate(async image => {
        await image.decode();
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        context.drawImage(image, 0, 0, 1, 1);
        return Array.from(context.getImageData(0, 0, 1, 1).data);
    });

    // The library re-encodes photos as JPEG. Allow for rounding there,
    // but require the screen to match the decoded image exactly.
    const expected = Buffer.from(color.slice(1), "hex");
    const tolerance = source === "library" ? 3 : 0;
    assert.ok(expected.every((channel, i) => Math.abs(channel - decoded[i]) <= tolerance));
    assert.equal(decoded[3], 255);
    const { width, height } = page.viewportSize();
    const clip = { x: Math.floor(width / 2), y: Math.floor(height / 2), width: 1, height: 1 };
    const sample = await page.screenshot({ clip, scale: "css", animations: "disabled" });
    assert.deepEqual(Array.from(PNG.sync.read(sample).data), decoded);
}

// A mixed album counts all files inline, but only photos in the viewer.
// Check the browser's computed role and name, not just the visible digits.
async function albumPosition(container, name, digits) {
    const position = container.getByRole("status", { name, exact: true });
    await position.waitFor({ timeout: 5000 });
    assert.equal(await position.innerText(), digits);
    assert.equal(await position.getAttribute("aria-live"), "polite");
}

// A native disabled button can drop focus onto the document body. Retain
// the current arrow at the end of the album and ignore a repeated press.
async function albumEdge(arrow) {
    assert.ok(await arrow.isDisabled());
    assert.ok(await arrow.evaluate(element => element === document.activeElement));
    assert.equal(await arrow.getAttribute("tabindex"), "-1");
    await arrow.page().keyboard.press("Enter");
}

test("full-screen photos keep mixed attachment positions and leave documents unopened", async t => {
    const env = await lab(t, directory, { sample: true });
    const { media } = en;
    const page = await signIn(env, env.group.alice, mobile, { reducedMotion: "reduce" });
    await page.goto(env.site + "/profile/chat?classId=" + encodeURIComponent(env.group.classid));
    const [blue, gold] = await albumPhotos(page);
    await chooseAttachments(page, media.files, [
        blue, { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("Practice notes") }, gold,
    ]);
    await field(page, media.describe + " 1").fill("Blue jersey");
    await field(page, media.describe + " 3").fill("Gold jersey");
    const reads = [];
    page.on("request", req => {
        if (req.method() === "POST" && req.url() === env.api + "/api/chat/attachment") reads.push(req.postDataJSON().index);
    });
    await button(page, en.commonActions.send).click();
    await albumPosition(page, "Attachment 1 of 3", "1 / 3");
    const opener = button(page, media.open + " · Blue jersey");
    await opener.press("Enter");
    const viewer = page.getByRole("dialog");
    await albumPosition(viewer, "Photo 1 of 2", "1 / 2");
    await visiblePhoto(viewer, jerseys.blue);
    const pages = viewer.getByRole("region", { name: "Photo 1 of 2" });
    await button(viewer, media.close).press("Tab");
    await pages.waitFor({ timeout: 5000 });
    assert.ok(await pages.evaluate(element => element === document.activeElement));
    const forward = button(viewer, media.nextPhoto);
    await forward.press("ArrowRight");
    await text(viewer, "Gold jersey").waitFor();
    await albumEdge(forward);
    await albumPosition(viewer, "Photo 2 of 2", "2 / 2");
    await visiblePhoto(viewer, jerseys.gold);
    await page.setViewportSize({ width: 667, height: 320 });
    await visiblePhoto(viewer, jerseys.gold);
    await page.keyboard.press("ArrowLeft");
    await albumPosition(viewer, "Photo 1 of 2", "1 / 2");
    await visiblePhoto(viewer, jerseys.blue);
    assert.deepEqual(reads, [0, 2]);

    // Navigate before the wider page has been measured, then scroll
    // back with a trackpad. Never fetch the document between the photos.
    await pages.focus();
    await page.setViewportSize(desktop);
    await page.keyboard.press("ArrowRight");
    await albumPosition(viewer, "Photo 2 of 2", "2 / 2");
    await visiblePhoto(viewer, jerseys.gold);
    assert.ok(await viewer.getByRole("region", { name: "Photo 2 of 2" })
        .evaluate(element => element === document.activeElement));
    await page.mouse.move(desktop.width / 2, desktop.height / 2);
    await page.mouse.wheel(-desktop.width, 0);
    await albumPosition(viewer, "Photo 1 of 2", "1 / 2");
    await visiblePhoto(viewer, jerseys.blue);
    await page.setViewportSize(mobile);
    await page.keyboard.press("Escape");
    await viewer.waitFor({ state: "detached" });
    assert.ok(await opener.evaluate(element => element === document.activeElement));
    await button(page, media.next).click();
    await albumPosition(page, "Attachment 2 of 3", "2 / 3");
    const save = button(page, media.save + " · notes.txt");
    await save.waitFor();
    const [file, next] = await Promise.all([save.boundingBox(), button(page, media.next).boundingBox()]);
    assert.ok(next.y - file.y < 90, "A document kept the height of the photo beside it");
    assert.deepEqual(reads, [0, 2, 2]);
});

for (const removed of [false, true]) {
    const outcome = removed ? "waits for review after moderation" : "keeps its parent and photo order";
    test("a class reply started with photos " + outcome + " on reconnect", async t => {
        const env = await lab(t, directory);
        const { teacher, bob, alice, classid } = env.group;
        const { media, schoolPost: post, chat, accountSync } = en;
        const scope = { kind: "classFeed", target: classid };
        const question = "Which jerseys are we bringing?";
        const answer = "Both colors for sports day";
        const captions = ["Navy jersey", "Gold jersey"];
        await bob.request("chat/send", { ...scope, id: crypto.randomUUID(), text: question });
        const posts = async () => (await teacher.request("chat/messages", scope)).messages;
        const [parent] = await posts();
        const page = await signIn(env, alice, mobile);
        const pending = button(page, accountSync.waiting + " · 1");
        await page.goto(env.site + "/profile/chat?classId=" + encodeURIComponent(classid));
        await button(page, chat.postsTab).click();
        await text(page, question).waitFor();
        await readyWorker(page);
        await button(page, post.reply + " · @" + bob.subject).click();
        // The first press must open Add even while the empty reply field has focus.
        await chooseAttachments(page, media.library, await albumPhotos(page));
        for (const [i, label] of captions.entries()) await field(page, media.describe + " " + (i + 1)).fill(label);
        await field(page, post.classPlaceholder).fill(answer);
        await page.context().setOffline(true);
        await button(page, post.post).click();
        await pending.click();
        await text(page, answer).waitFor();
        for (const label of captions) await text(page, label).waitFor();
        assert.equal((await posts()).length, 1);
        await button(page, chat.chatTab).click();
        await pending.waitFor({ state: "hidden" });
        await button(page, chat.postsTab).click();
        await pending.waitFor();
        if (removed) await teacher.request("chat/remove", { ...scope, id: parent.id, revision: parent.revision });

        const sent = page.waitForResponse(response => response.url() === env.api + "/api/chat/publish" &&
            response.request().method() === "POST");
        await page.context().setOffline(false);
        assert.equal((await sent).status(), removed ? 409 : 200);
        if (removed) {
            const held = button(page, accountSync.attention + " · 1");
            await held.waitFor();
            if (!(await text(page, captions[0]).isVisible())) await held.click();
            await text(page, answer).waitFor();
            await confirm(page, accountSync.cancelSend, accountSync.cancelWarning);
            await held.waitFor({ state: "hidden" });
            assert.ok(!(await posts()).some(item => item.text === answer));
        } else {
            await pending.waitFor({ state: "hidden" });
            await text(page, answer).waitFor();
            const replies = (await posts()).filter(item => item.text === answer);
            assert.equal(replies.length, 1);
            assert.equal(replies[0].replyTo, parent.id);
            assert.deepEqual(replies[0].media.map(item => item.alt), captions);
        }
        assert.equal((await teacher.request("chat/messages", { ...scope, kind: "class" })).messages.length, 0);
    });
}

test("a school album stays ordered across a lost receipt, restart and calendar edits", async t => {
    const env = await lab(t, directory, { sample: true });
    const { schoolId, group } = env;
    const { media, schoolPost, commonActions } = en;
    const url = env.site + "/profile/chat?schoolId=" + encodeURIComponent(schoolId);
    const staff = await signIn(env, group.teacher, desktop);
    await staff.goto(url);
    await chooseAttachments(staff, media.library, await albumPhotos(staff));
    await field(staff, media.describe + " 1").fill("Blue team");
    await field(staff, media.describe + " 2").fill("Gold team");
    await button(staff, media.add).click();
    await button(staff, media.event).click();
    await field(staff, media.title).fill("Sports day");
    await field(staff, en.school.location).fill("West field");
    await field(staff, schoolPost.placeholder).fill("Bring water.");
    const pending = button(staff, en.accountSync.waiting + " · 1");
    await loseReceipt(staff, env.api + "/api/chat/publish", async () => {
        await button(staff, schoolPost.post).click();
        await pending.waitFor();
    });
    await pending.click();
    await text(staff, "Sports day").first().waitFor();
    await text(staff, "Blue team").waitFor();
    await text(staff, "Gold team").waitFor();
    const receipt = staff.waitForResponse(response => response.url() === env.api + "/api/chat/publish" &&
        response.request().method() === "POST");
    await staff.reload();
    const recovered = (await (await receipt).json()).message;
    assert.equal(recovered.event.title, "Sports day");
    assert.deepEqual(recovered.media.map(item => item.alt), ["Blue team", "Gold team"]);
    await pending.waitFor({ state: "hidden" });
    await text(staff, "Sports day").waitFor();
    const { data } = await group.alice.request("schools/events", { schoolId });
    const events = data.filter(event => event.title === "Sports day");
    assert.equal(events.length, 1);
    const [sports] = events;
    assert.equal(sports.id, recovered.id);
    await group.teacher.request("schools/event", {
        schoolId, ...sports, revision: sports._revision, location: "East field",
    });
    await button(staff, media.add).click();
    await button(staff, media.announcement).click();
    await field(staff, schoolPost.placeholder).fill("Check the new meeting point.");
    await publishPost(staff, false, "publish");

    const reader = await signIn(env, group.alice, mobile, { colorScheme: "dark", hasTouch: true });
    await reader.goto(url);
    await button(reader, media.add).click();
    assert.equal(await button(reader, media.event).count(), 0);
    assert.equal(await button(reader, media.announcement).count(), 0);
    await button(reader, media.add).click();
    await button(reader, media.notices).click();
    await text(reader, "Check the new meeting point.").waitFor();
    assert.equal(await text(reader, "Sports day").count(), 0);
    await button(reader, media.events).click();
    await text(reader, en.school.upcoming).waitFor();
    const article = reader.getByRole("article").filter({ hasText: "Sports day" });
    await text(article, "East field").waitFor();
    await article.scrollIntoViewIfNeeded();
    const blue = button(article, media.open + " · Blue team");
    await blue.waitFor();
    const downloads = [];
    reader.on("request", req => {
        if (req.method() === "POST" && req.url() === env.api + "/api/chat/attachment") {
            downloads.push(req.postDataJSON().index);
        }
    });
    await blue.click();
    const viewer = reader.getByRole("dialog");
    await text(viewer, "Blue team").waitFor();
    await visiblePhoto(viewer, jerseys.blue, "library");
    assert.deepEqual(downloads, []);
    assert.ok(await button(viewer, media.previousPhoto).isDisabled());
    await reader.keyboard.press("ArrowRight");
    await text(viewer, "Gold team").waitFor();
    await albumPosition(viewer, "Photo 2 of 2", "2 / 2");
    await visiblePhoto(viewer, jerseys.gold, "library");
    assert.deepEqual(downloads, [1]);
    assert.ok(await button(viewer, media.nextPhoto).isDisabled());
    await accessibility(reader, "Full photo in an album");
    const back = button(viewer, media.previousPhoto);
    await back.press("Enter");
    await text(viewer, "Blue team").waitFor();
    await albumEdge(back);
    await albumPosition(viewer, "Photo 1 of 2", "1 / 2");
    assert.deepEqual(downloads, [1]);
    await reader.keyboard.press("Escape");
    await viewer.waitFor({ state: "detached" });
    await blue.waitFor();
    const nextAttachment = button(article, media.next);
    await nextAttachment.press("Enter");
    await button(article, media.open + " · Gold team").waitFor();
    await albumEdge(nextAttachment);
    await button(article, media.open + " · Gold team").click();
    await text(viewer, "Gold team").waitFor();
    await visiblePhoto(viewer, jerseys.gold, "library");
    await button(viewer, media.close).click();
    await viewer.waitFor({ state: "detached" });
    assert.deepEqual(downloads, [1, 1]);
    await layout(reader, "Event album at phone width");
    await accessibility(reader, "School event with two photos");
    await button(article, media.previous).click();
    await button(article, media.open + " · Blue team").waitFor();
    await group.teacher.request("schools/event", { schoolId, id: sports.id, revision: sports._revision + 1, remove: true });
    await button(reader, commonActions.refresh).click();
    await article.waitFor({ state: "detached" });
    assert.equal(await text(reader, "Sports day").count(), 0);
});

test("classmates can download a document and review a voice message without using a real microphone", async t => {
    const env = await lab(t, directory, { sample: true });
    const { media, commonActions } = en;
    const page = await signIn(env, env.group.alice, mobile);
    const url = env.site + "/profile/chat?classId=" + encodeURIComponent(env.group.classid);
    await page.addInitScript(() => {
        window.labTracks = [];
        Object.defineProperty(navigator.mediaDevices, "getUserMedia", { value: async () => {
            const audio = new AudioContext();
            const destination = audio.createMediaStreamDestination();
            const source = audio.createConstantSource();
            source.offset.value = 0;
            source.connect(destination);
            source.start();
            await audio.resume();
            window.labTracks.push(...destination.stream.getTracks());
            return destination.stream;
        } });
    });
    await page.goto(url);
    const content = "Sample study notes";
    await chooseAttachments(page, media.files, [{ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from(content) }]);
    await button(page, commonActions.send).click();
    await button(page, media.save + " · notes.txt").waitFor();
    const record = async () => {
        await button(page, media.add).click();
        await button(page, media.voice).click();
        await page.getByText(/^0:01 \/ 2:00$/).waitFor();
    };
    await record();
    await button(page, media.cancel).click();
    await page.waitForFunction(() => window.labTracks[0]?.readyState === "ended");
    assert.equal(await button(page, media.discard + " 1").count(), 0);
    await record();
    await button(page, media.stop).click();
    await button(page, media.play).waitFor();
    assert.equal(await page.evaluate(() => window.labTracks.every(track => track.readyState === "ended")), true);
    // The sample class already contains two messages. The test service
    // returns two records per page, including pages without attachments.
    const messages = async () => {
        const found = [];
        let cursor;
        const seen = new Set();
        do {
            assert.ok(!seen.has(cursor), "The service repeated a message cursor");
            seen.add(cursor);
            const page = await env.group.teacher.request("chat/messages", {
                kind: "class", target: env.group.classid, cursor,
            });
            found.push(...page.messages.filter(message => message.media?.length));
            cursor = page.nextCursor;
        } while (cursor);
        return found;
    };
    assert.equal((await messages()).length, 1);
    await button(page, commonActions.send).click();
    await button(page, media.listen).waitFor();
    assert.equal((await messages()).length, 2);
    const recipient = await signIn(env, env.group.teacher, desktop);
    await recipient.goto(url);
    const download = recipient.waitForEvent("download");
    await button(recipient, media.save + " · notes.txt").click();
    const file = await download;
    assert.equal(file.suggestedFilename(), "notes.txt");
    assert.equal(await readFile(await file.path(), "utf8"), content);
    await button(recipient, media.listen).click();
    await button(recipient, media.play).click();
    await button(recipient, media.pause).waitFor();
    await layout(recipient, "Received voice message");
});

test("a school video is fetched on request and displayed with playback controls", async t => {
    const env = await lab(t, directory, { sample: true });
    const page = await signIn(env, env.group.alice, desktop);
    await page.goto(env.site + "/profile/chat?schoolId=" + encodeURIComponent(env.schoolId));
    await button(page, en.media.add).waitFor();

    // A real, silent WebM encoded from two canvas frames. Never use a
    // camera, a microphone, an external fixture or a student's account.
    const bytes = await page.evaluate(async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 160;
        canvas.height = 90;
        const context = canvas.getContext("2d");
        const stream = canvas.captureStream(10);
        const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8" });
        const complete = new Promise(resolve => { recorder.ondataavailable = event => resolve(event.data); });
        recorder.start();
        for (const color of ["#2963c4", "#57a19d"]) {
            context.fillStyle = color;
            context.fillRect(0, 0, canvas.width, canvas.height);
            await new Promise(resolve => setTimeout(resolve, 250));
        }
        recorder.stop();
        stream.getTracks().forEach(track => track.stop());
        return Array.from(new Uint8Array(await (await complete).arrayBuffer()));
    });
    let requests = 0;
    page.on("request", req => { if (req.url() === env.api + "/api/chat/attachment") requests++; });
    await chooseAttachments(page, en.media.library, [{ name: "lab.webm", mimeType: "video/webm", buffer: Buffer.from(bytes) }]);
    await field(page, en.media.describe + " 1").fill("Light experiment");
    await button(page, en.schoolPost.post).click();
    await button(page, en.media.watch).waitFor();
    assert.equal(requests, 0);
    await button(page, en.media.watch).click();
    await page.waitForFunction(() => Array.from(document.querySelectorAll("video")).some(video =>
        video.controls && !video.autoplay && video.videoWidth === 160 && video.paused));
    assert.equal(requests, 1);
});
