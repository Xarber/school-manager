// SPDX-License-Identifier: AGPL-3.0-only
const test = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { walkthrough, launcher } = require("./preview-school");
const { directory, button, field, text, openPage, mobile, clickAfterReturn } = require("./browser-helpers");
const { layout } = require("./browser-quality");
const { school } = require("../../locales/en.json");

test("only deliberate local actions can open the school or its disposable inbox", async t => {
    const actions = [];
    const site = await launcher({
        open: async role => actions.push(role),
        reset: async () => actions.push("reset"),
        mailbox: () => { actions.push("mail"); return null; },
    }, 0);
    t.after(() => site.close());
    for (const action of ["student", "office", "mail", "reset"]) {
        for (const method of ["GET", "POST"]) {
            const response = await fetch(site.origin + "/" + action, {
                method, headers: { Origin: "https://other.example", "X-School-Sample": "open" },
            });
            assert.equal(response.status, 403);
            assert.equal(response.headers.get("access-control-allow-origin"), null);
        }
    }
    assert.equal(actions.length, 0);
    const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || (process.platform === "darwin"
        ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "/usr/bin/google-chrome") });
    t.after(() => browser.close());
    const page = await openPage(browser, mobile, { locale: "it-IT", colorScheme: "dark" });
    await page.goto(site.origin);
    await page.getByRole("button", { name: /^Nuovo studente/ }).click();
    await button(page, "Apri la posta di prova").click();
    await text(page, "Nessun messaggio di prova.").waitFor();
    assert.deepEqual(actions, ["join", "mail"]);
    await layout(page, "Italian school launcher");
    page.once("dialog", dialog => dialog.accept());
    await button(page, "Reimposta scuola di prova").click();
    await text(page, "Scuola di prova ripristinata.").waitFor();
    assert.deepEqual(actions, ["join", "mail", "reset"]);
});

// Feed a student's rendered badge through a synthetic camera stream. Do
// not ask for camera access, stub the decoder or print either challenge.
async function useBadge(page, image) {
    await page.evaluate(async src => {
        // Simulate a browser with no native detector. Defining a new property
        // with value undefined makes it read-only on platforms without one,
        // which prevents Expo's fallback from registering itself.
        if (!Reflect.deleteProperty(globalThis, "BarcodeDetector") || "BarcodeDetector" in globalThis) {
            throw new Error("Cannot test the fallback scanner in this context");
        }
        const badge = new Image();
        badge.src = src;
        await badge.decode();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 480;
        const drawing = canvas.getContext("2d");
        window.cameraRequests = 0;
        window.readerRequests = 0;
        const draw = () => {
            drawing.fillStyle = "white";
            drawing.fillRect(0, 0, canvas.width, canvas.height);
            drawing.drawImage(badge, (canvas.width - badge.width) / 2, (canvas.height - badge.height) / 2);
        };
        draw();
        navigator.mediaDevices.getUserMedia = async () => {
            window.cameraRequests++;
            if (window.cameraRequests === 1) throw new DOMException("Test denial", "NotAllowedError");
            const stream = canvas.captureStream(10);
            const interval = setInterval(() => {
                if (!stream.active) return clearInterval(interval);
                draw();
                stream.getVideoTracks()[0]?.requestFrame?.();
            }, 80);
            return stream;
        };

        // Interrupt only the first decoder download, even if a service worker
        // has cached the response. Leave the decoder itself intact.
        const fetch = window.fetch.bind(window);
        window.fetch = (input, init) => {
            const url = new URL(input instanceof Request ? input.url : input, location.href);
            if (url.pathname.endsWith(".wasm")) {
                window.readerRequests++;
                if (window.cameraRequests === 2) return Promise.reject(new TypeError("Test download interrupted"));
            }
            return fetch(input, init);
        };
    }, image);
    try {
        await clickAfterReturn(page, school.scan);
        await text(page, school.cameraFailed).waitFor();
        assert.equal(await page.evaluate(() => window.readerRequests), 0);
        await button(page, school.scan).click();
        await text(page, school.readerFailed).waitFor();
        assert.ok(await page.evaluate(() => window.readerRequests > 0));
        await button(page, school.typeCode).click();
        assert.ok(await field(page, school.manual).isEditable());
        assert.ok(!(await field(page, school.manual).inputValue()));
        assert.equal(await page.locator("video").count(), 0);
        await button(page, school.useCamera).click();
        await button(page, school.scan).click();
        await text(page, school.confirmed).waitFor({ timeout: 8000 });
    } catch (error) {
        // Never log a challenge, email, image or field value.
        const state = await page.evaluate(() => {
            const video = document.querySelector("video");
            return { visible: document.visibilityState, requests: window.cameraRequests,
                readerRequests: window.readerRequests, video: video?.readyState, width: video?.videoWidth,
                playing: video && !video.paused };
        });
        console.warn("Badge scan stopped", { ...state, failed: await text(page, school.cameraFailed).isVisible(),
            reader: await text(page, school.readerFailed).isVisible(), invalid: await text(page, school.invalidQR).isVisible() });
        throw error;
    }
}

test("one student joins by email and another checks the rendered QR with a synthetic camera", async t => {
    const guide = walkthrough(directory, true);
    t.after(() => guide.reset());
    const [page, peer] = await Promise.all([guide.open("join"), guide.open("student")]);
    assert.notEqual(page.context(), peer.context());
    assert.equal(await guide.open("join"), page);
    assert.ok(!guide.mailbox());
    await field(page, school.address).fill("second@school.example");
    await button(page, school.send).click();
    await field(page, school.otp).waitFor();
    await field(page, school.otp).fill(guide.mailbox());
    await button(page, school.check).click();
    await text(page, "Art gallery visit").first().waitFor();
    await button(page, school.badge).click();
    const issue = page.waitForResponse(response => response.url().endsWith("/schools/badge"));
    await button(page, school.generate).click();
    const ticket = await (await issue).json();
    assert.equal(ticket.expiresIn, 60);
    const qr = page.getByRole("img", { name: school.qr });
    await qr.waitFor();
    await page.waitForFunction(() => Array.from(document.images)
        .some(img => img.src.startsWith("data:image/png") && img.naturalWidth === 400));

    // Read the screen, including resizing and corner clipping. The capture
    // contains a disposable ticket and stays entirely in process memory.
    const pixels = await qr.screenshot({ scale: "css", animations: "disabled" });
    await peer.goto(new URL("/profile/schools", peer.url()).href);
    await button(peer, school.checkBadge).click();
    const readers = [];
    peer.on("request", req => {
        const url = new URL(req.url());
        if (url.pathname.endsWith(".wasm")) readers.push(url.origin);
    });
    await useBadge(peer, "data:image/png;base64," + pixels.toString("base64"));
    assert.ok(readers.length && readers.every(origin => origin === "https://school.test"),
        "The QR decoder must load locally. Observed origins " + readers.join(", "));
    await peer.getByText(/@second/).waitFor();
    await peer.getByText(/Evergreen Academy · school\.example/).waitFor();
    assert.equal(await peer.locator("video").count(), 0);
    await button(peer, school.all).click();
    assert.equal(await text(peer, school.confirmed).count(), 0);
    await button(page, school.hide).click();
    assert.equal(await page.getByRole("img", { name: school.qr }).count(), 0);
    await button(page, school.feed).click();
    await page.getByText(/^The gallery visit form/).first().waitFor();
    await guide.reset();
    assert.ok(page.isClosed() && peer.isClosed() && !guide.mailbox());
});
