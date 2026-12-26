// SPDX-License-Identifier: AGPL-3.0-only
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");
const { record, imageName, inspect } = require("./screenshots");
const { version } = require("../../package.json");
const { features, themes } = require("../../assets/images/screenshots.json");

const app = path.resolve(__dirname, "../..");
const revision = execFileSync("git", ["rev-parse", "HEAD"], { cwd: app, encoding: "utf8" }).trim();
const viewports = { webDesktop: { width: 1365, height: 878 }, webMobile: { width: 390, height: 844 } };

function localPreview(url) {
    const source = new URL(url || "http://127.0.0.1:8081");
    if (source.protocol !== "http:" || source.username || source.password
        || !["127.0.0.1", "localhost", "[::1]"].includes(source.hostname)) {
        throw new Error("Capture must use a local, isolated web preview.");
    }
    return source.origin;
}

function launch() {
    return chromium.launch({
        executablePath: process.env.CHROME_PATH || (process.platform === "darwin"
            ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "/usr/bin/google-chrome"),
    });
}

async function isolate(browser, origin, locale, viewport, colorScheme) {
    const context = await browser.newContext({
        locale: locale === "it" ? "it-IT" : "en-GB",
        timezoneId: "Europe/Rome",
        colorScheme, viewport, deviceScaleFactor: 2, reducedMotion: "reduce", serviceWorkers: "block",
        isMobile: viewport.width < 600, hasTouch: viewport.width < 600,
    });
    // The sample surface must have no access to a user's browser profile,
    // a live class, an external API or an existing service worker.
    await context.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin || url.pathname.startsWith("/api/")) return route.abort();
        return route.continue();
    });
    return context;
}

async function openStudio(page, origin, strings) {
    await page.goto(origin + "/profile/settings/all");
    const versionButton = page.getByTestId("school-version");
    await versionButton.click({ clickCount: 3, delay: 75 });
    const button = name => page.getByRole("button", { name, exact: true });
    await button(strings.developer.title).click();
    // Reject a stale dev server before associating images with this checkout.
    const source = strings.developer.source + " · ";
    const label = await page.getByText(new RegExp("^" + RegExp.escape(source))).innerText();
    assert.equal(label, source + revision, "Export another preview before capturing a different revision.");
    await page.getByRole("checkbox", { name: strings.samples.enable, exact: true }).check();
    await button(strings.samples.title).click();
}

// Locator screenshots can extend beyond the scroll view. In that case the
// tab bar replaces real content in the resulting PNG. Keep the same device
// width and font scale, measuring only the height needed for this sample.
async function fitSample(page, preview) {
    await page.evaluate(() => document.fonts.ready);
    const extra = await preview.evaluate(node => {
        let room = window.innerHeight;
        for (let parent = node.parentElement; parent; parent = parent.parentElement) {
            if (["auto", "scroll"].includes(getComputedStyle(parent).overflowY)) {
                room = Math.min(room, parent.clientHeight);
            }
        }
        return Math.ceil(node.getBoundingClientRect().height - room);
    });

    const size = page.viewportSize();
    if (extra > 0) {
        assert.ok(extra < 1500, "Review the height of this sample before capturing it.");
        await page.setViewportSize({ width: size.width, height: size.height + extra + 32 });
    }
    const visible = await preview.evaluate(async node => {
        node.scrollIntoView({ block: "center", behavior: "instant" });
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const box = node.getBoundingClientRect();
        // Previews do not intercept touches. Their immediate wrapper must
        // still be under both ends of the sample, including the last row.
        return [box.top + 2, box.bottom - 2].every(y => {
            const hit = document.elementFromPoint(box.left + box.width / 2, y);
            return node.parentElement.contains(hit);
        });
    });
    assert.ok(visible, "Sample is covered by navigation or clipped by its scroll view.");
    return size;
}

async function collect(browser, origin, device, locale, theme) {
    const strings = require("../../locales/" + locale + ".json");
    const context = await isolate(browser, origin, locale, viewports[device], theme);
    try {
        const page = await context.newPage();
        page.setDefaultTimeout(15_000);
        const errors = [];
        page.on("pageerror", error => errors.push(error.message.slice(0, 120)));
        await openStudio(page, origin, strings);
        const batch = [];
        for (const feature of features) {
            if (feature !== "agenda") {
                await page.getByRole("button", { name: new RegExp("^" + strings.samples.feature + " ") }).click();
                await page.getByRole("radio", { name: strings.samples[feature], exact: true }).click();
            }
            const preview = page.getByTestId("sample-" + feature + "-" + theme);
            await preview.waitFor();
            const original = await fitSample(page, preview);
            if (feature === "study") {
                const reading = preview.getByTestId("study-reading");
                assert.match(await reading.innerText(), /1\..*2\..*3\./s);
                assert.ok(await reading.evaluate(node => node.scrollHeight <= node.clientHeight + 1),
                    "The worksheet must fit its capture without an inner scrollbar");
            }
            const bytes = await preview.screenshot({ animations: "disabled", type: "png" });
            if (page.viewportSize().height !== original.height) await page.setViewportSize(original);
            if (errors.length) throw new Error(errors.join("\n"));
            const details = {
                feature, device, locale, theme, source: "browser", version, revision,
                captured: new Date().toISOString(), width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20),
            };
            details.file = imageName(details);
            batch.push({ details, bytes });
        }
        console.log("Captured", device, locale, theme, batch.length);
        return batch;
    } finally {
        await context.close();
    }
}

async function main() {
    const browser = await launch();
    let preview;
    try {
        if (process.argv.includes("--from-export")) {
            preview = await require("./preview").preview(process.env.SCHOOL_EXPORT || "dist");
        }
        const origin = localPreview(preview?.origin || process.env.SCHOOL_PREVIEW);
        const batch = [];
        for (const device of Object.keys(viewports)) {
            for (const locale of ["en", "it"]) {
                for (const theme of themes) batch.push(...await collect(browser, origin, device, locale, theme));
            }
        }
        record(batch);
        inspect(false);
    } finally {
        preview?.close();
        await browser.close();
    }
}

if (require.main === module) main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});

module.exports = { localPreview, launch, isolate, openStudio, fitSample, collect, viewports };
