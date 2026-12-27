// SPDX-License-Identifier: AGPL-3.0-only
const assert = require("node:assert/strict");
const en = require("../../locales/en.json");

const button = (page, name) => page.getByRole("button", { name, exact: true });
const text = (page, value) => page.getByText(value, { exact: true });
// Rows include their visible status and time in their accessible names.
const chatRow = (page, name) => page.getByRole("button").filter({ has: text(page, name) });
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

async function signIn(env, actor, viewport, preferences) {
    env.select(actor);
    const page = await openPage(env.browser, viewport, preferences);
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

async function confirm(page, name, prompt) {
    await button(page, name).click();
    await text(page, prompt).waitFor();
    await button(page, name).click();
}

// These actions follow a change of window or an OS handoff. Wait for
// the visible surface and use one genuine click. Never retry a write.
async function clickAfterReturn(page, name) {
    await page.bringToFront();
    const action = button(page, name);
    await action.waitFor();
    await page.waitForFunction(() => document.visibilityState === "visible" && document.hasFocus());
    await action.evaluate(async element => {
        await document.fonts.ready;
        element.scrollIntoView({ block: "center", behavior: "instant" });
    });
    const receipt = await action.evaluateHandle(element => {
        const result = { clicked: false };
        element.addEventListener("click", event => { result.clicked = event.isTrusted; }, { once: true });
        return result;
    });
    try {
        await action.click();
        assert.ok(await receipt.evaluate(value => value.clicked), "The foreground control missed its click");
    } finally {
        await receipt.dispose();
    }
}

// Drop the first successful POST response after the isolated API has
// committed the change. The browser has to recover without a receipt.
async function loseReceipt(page, url, submit) {
    const session = await page.context().newCDPSession(page);
    let lost = false;
    try {
        await session.send("Fetch.enable", {
            patterns: [{ urlPattern: url, requestStage: "Response" }],
        });
        session.on("Fetch.requestPaused", async ({ requestId, request, responseStatusCode }) => {
            if (!lost && request.method === "POST" && responseStatusCode === 200) {
                lost = true;
                await session.send("Fetch.failRequest", { requestId, errorReason: "ConnectionReset" });
            } else {
                await session.send("Fetch.continueRequest", { requestId });
            }
        });
        await submit();
        assert.ok(lost, "Expected to interrupt a successful write");
    } finally {
        await session.detach();
    }
}

async function assign(env, actor, theme) {
    const { data } = await env.admin.request("management/directory", { kind: "accounts", query: actor.subject });
    const principal = data.find(item => item.id === actor.id);
    assert.ok(principal);
    await env.admin.request("management/theme", { ...principal, theme });
}

const tab = (page, name) => page.getByRole("tab", { name, exact: true }).click();

module.exports = {
    directory, desktop, mobile, openPage, button, text, field, chatRow,
    readyWorker, signIn, confirm, clickAfterReturn, assign, tab, loseReceipt,
};
