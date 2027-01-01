// SPDX-License-Identifier: AGPL-3.0-only
// Test-only checks. Never install analytics or send browser measurements
// from a student's device. Every page here uses the isolated browser lab.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { gzipSync } = require("node:zlib");
const { web } = require("../../../config/performance-budgets.json");

// Optional guide images use the same interactions as the regression tests.
// Only write new files from a disposable browser lab, never a live account.
async function saveExample(page, name) {
    const directory = process.env.SCHOOL_GUIDE_CAPTURE;
    if (!directory) return;
    assert.ok(path.isAbsolute(directory) && fs.statSync(directory).isDirectory());
    assert.match(name, /^[a-z]+(?:-[a-z]+)*$/);
    assert.equal(new URL(page.url()).origin, "https://school.test");
    await layout(page, name);
    const image = await page.screenshot({ animations: "disabled", scale: "css" });
    fs.writeFileSync(path.join(directory, name + ".png"), image, { flag: "wx" });
}

async function layout(page, name) {
    await page.evaluate(() => document.fonts.ready);
    const { width, viewport } = await page.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        viewport: document.documentElement.clientWidth,
    }));
    assert.ok(width <= viewport + 1, name + " exceeds viewport by " + (width - viewport) + "px");
}

// Check the painted edge on both sides. A translucent border can pass
// against the input fill and disappear against the card it sits on.
// Use empty text fields or the lab's own date and time values. Never
// capture a populated credential field, even in this isolated browser.
async function fieldContrast(page, field) {
    const { PNG } = require("pngjs");
    const { contrast } = require("../../tests/load.cjs")("constants/appearance.ts");
    assert.ok(await field.evaluate(node => !node.value || node.type === "date" || node.type === "time"),
        "Check the empty field before entry");
    await field.scrollIntoViewIfNeeded();
    const bounds = await field.boundingBox();
    assert.ok(bounds && bounds.x >= 4 && bounds.height >= 44);
    const y = Math.floor(bounds.y + bounds.height / 2);
    const x = Math.floor(bounds.x);
    const { data } = PNG.sync.read(await page.screenshot({
        clip: { x: x - 4, y, width: 10, height: 1 }, scale: "css", animations: "disabled",
    }));
    const pixel = index => "#" + data.toString("hex", index * 4, index * 4 + 3);
    const edge = pixel(4);
    const minimum = Math.min(contrast(edge, pixel(0)), contrast(edge, pixel(9)));
    assert.ok(minimum >= 3, "Input edge contrast " + minimum.toFixed(2));
    return minimum;
}

async function accessibility(page, name) {
    await layout(page, name);
    if (!await page.evaluate(() => Boolean(window.axe))) {
        await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
    }
    const result = await page.evaluate(async () => {
        const { violations, incomplete } = await window.axe.run(document, {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
        });
        return {
            review: incomplete.map(item => item.id),
            violations: violations.map(({ id, nodes }) => ({
                id, count: nodes.length, example: nodes[0].target, reason: nodes[0].failureSummary,
            })),
        };
    });
    if (result.review.length) console.log(name, "manual checks:", result.review.join(", "));
    assert.deepEqual(result.violations, [], name + ": " + JSON.stringify(result.violations));
}

async function measure(page, directory) {
    const metrics = {};
    await page.exposeFunction("recordSample", (name, value) => { metrics[name] = value; });
    const library = path.join(path.dirname(require.resolve("web-vitals")), "web-vitals.iife.js");
    const start = fs.readFileSync(library, "utf8");
    // Install observers before the first paint. Final samples are reported
    // when the document becomes hidden on navigation.
    await page.addInitScript({ content: start + '\n' + String.raw`
        if (window === window.top && location.protocol === "https:") {
            for (const register of [webVitals.onLCP, webVitals.onCLS, webVitals.onINP]) {
                register(({ name, value }) => window.recordSample(name, value), { reportAllChanges: true });
            }
        }
    ` });
    let bytes;
    return {
        async initialScripts() {
            const paths = await page.evaluate(() => performance.getEntriesByType("resource")
                .filter(entry => entry.initiatorType === "script" && entry.name.startsWith(location.origin + "/"))
                .map(entry => new URL(entry.name).pathname));
            assert.ok(paths.length, "No startup JavaScript observed.");
            bytes = 0;
            for (const file of new Set(paths)) {
                assert.match(file, /^\/_expo\/static\/js\/[\w./@+\[\]-]+\.js$/);
                assert.ok(!file.includes(".."));
                bytes += gzipSync(fs.readFileSync(path.join(directory, file))).length;
            }
        },
        async finish() {
            await page.goto("about:blank");
            console.log("Lab sample, Chromium on loopback:", { ...metrics, initialJsGzipBytes: bytes });
            for (const [key, limit] of [["INP", web.inpMs], ["LCP", web.lcpMs], ["CLS", web.cls]]) {
                assert.ok(Number.isFinite(metrics[key]), "Missing " + key + " sample.");
                assert.ok(metrics[key] <= limit, key + " exceeded " + limit);
            }
            assert.ok(bytes <= web.initialJsGzipBytes, "Initial compressed JavaScript exceeded budget.");
        },
    };
}

module.exports = { accessibility, fieldContrast, layout, measure, saveExample };
