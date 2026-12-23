// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { lab } = require("./browser-lab");

test("a cross-site browser can collect a grant, read its own profile and sign out", async t => {
    const { browser, site, api, events } = await lab(t);
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(site);
    assert.equal(await page.title(), "Cookie test");
    const verifier = crypto.randomBytes(32).toString("hex");
    const challenge = crypto.createHash("sha256").update(verifier).digest("hex");
    const call = (path, body = {}, marker) => page.evaluate(async ({ path, api, body, marker }) => {
        const response = await fetch(api + "/api/account/xcenter/" + path, {
            method: body === null ? "GET" : "POST", credentials: "include",
            headers: {
                "X-School-Client": "web", "Content-Type": "application/json",
                ...(marker && { "X-School-Session": marker }),
            },
            body: body === null ? undefined : JSON.stringify(body),
        });
        return { status: response.status, ...await response.json() };
    }, { api, path, body, marker });
    const begin = await call("start", { challenge, returnUrl: site + "/welcome/account/login" });
    assert.equal(begin.status, 200);
    await page.goto(begin.browserUrl);
    assert.equal(page.url(), site + "/welcome/account/login");
    const pickup = await call("pickup", { id: begin.id, verifier });
    assert.equal(pickup.status, 200);
    assert.match(pickup.token, /^web\.[0-9a-f]{64}$/);
    const marker = pickup.token.slice(4);
    const saved = (await context.cookies()).find(cookie => cookie.name === "__Host-schoolmanager");
    assert.ok(saved && saved.httpOnly && saved.secure);
    assert.equal(saved.partitionKey, site);
    assert.equal((await call("profile", null)).status, 401);
    const account = await call("profile", null, marker);
    assert.equal(account.profile.given_name, "Sample");
    assert.equal(account.profile.family_name, "first");
    assert.equal(account.profile.preferred_username, "first");
    assert.match((await call("avatar", null, marker)).photo, /^data:image\/png/);
    assert.equal((await call("friends", null, marker)).friends[0].username, "second");
    assert.equal((await call("logout", {}, marker)).status, 200);
    assert.equal((await context.cookies()).some(cookie => cookie.name === "__Host-schoolmanager"), false);
    assert.deepEqual(events, ["exchange", "revoke"]);
    assert.equal((await call("profile", null, marker)).status, 401);
});
