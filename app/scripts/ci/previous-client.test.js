// SPDX-License-Identifier: AGPL-3.0-only
// Test the unchanged public client prepared by callback-site.js. Every
// request goes to the isolated browser lab, including email verification.
const assert = require("node:assert/strict");
const test = require("node:test");
const { lab } = require("./browser-lab");

test("the published client keeps its session and sees the same class after a handoff", async t => {
    const env = await lab(t, ".expo/callback-site");
    const previous = await env.legacy({ shared: true });
    const page = await env.browser.newPage({ locale: "en-GB", reducedMotion: "reduce" });
    page.setDefaultTimeout(7500);
    const text = label => page.getByText(label, { exact: true });
    const tab = name => page.getByRole("tab", { name }).click();
    await page.goto(env.site + "/welcome/account/login");
    await page.locator("input").first().fill(previous.email);
    await text("Continue").click();
    await text("OTP Code").waitFor();
    assert.equal(env.mailbox.length, 1);
    await page.locator("input").last().fill(env.mailbox[0].text.match(/\b\d{6}\b/)[0]);
    await text("Continue").click();
    await page.waitForURL(env.site + "/welcome/account/loggedin");
    await text("Continue").click();
    await text("Complete").click();
    await tab(/Profile/);
    await text("Group 3").waitFor();

    const { Class } = require("../../../server/db/models/Class");
    const { importClass } = require("../../../server/db/importClasses");
    const { amend } = require("../../../server/db/records");
    const service = { records: await env.handler.locals.identity.serviceRecords() };
    const source = JSON.parse(JSON.stringify(await Class.findById(previous.classid)));
    await importClass(service, source);
    await amend(service, "lessons", previous.lessonid, data => ({
        ...data, description: "Practice with circles", editedAt: Date.now(),
    }));
    await page.reload();
    await text("Group 3").waitFor();
    await tab(/Registry/);
    await text("Lessons").click();
    await text("Mathematics").waitFor();
    await text("Martin Alex").waitFor();
    await page.getByText(/^Practice with circles\s+10:00$/).waitFor();
    assert.doesNotMatch(await page.locator("body").innerText(), /undefined|Session expired/);
});
