// SPDX-License-Identifier: AGPL-3.0-only
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { zipSync } = require("fflate");
const { setTimeout: delay } = require("node:timers/promises");
const { requireRunner } = require("./prepare-capture");
const { verify, imageName } = require("./screenshots");
const { readStyles, checkStyles } = require("./desktop-styles");
const { features, themes } = require("../../assets/images/screenshots.json");
const { version } = require("../../package.json");

const sources = {
    iphone: "simulator", ipad: "simulator", androidPhone: "emulator", androidTablet: "emulator",
    desktop: "desktop", webDesktop: "browser", webMobile: "browser",
};

function expected(device) {
    assert.ok(Object.hasOwn(sources, device));
    return features.flatMap(feature => themes.flatMap(theme =>
        ["en", "it"].map(locale => imageName({ feature, device, theme, locale }))));
}

function archive(device, revision, entries, read) {
    const missing = new Set(expected(device));
    const files = {};
    const digests = new Set();
    const captures = entries.map(details => {
        assert.equal(details.device, device);
        assert.equal(details.source, sources[device]);
        assert.equal(details.version, version);
        assert.equal(details.revision, revision);
        // Only read the expected files and never accept a duplicate pair.
        assert.ok(missing.delete(details.file), "Duplicate or unexpected image");
        const bytes = read(details.file);
        verify(details, bytes);
        const sha256 = createHash("sha256").update(bytes).digest("hex");
        assert.ok(!digests.has(sha256), "Repeated capture at " + details.file);
        digests.add(sha256);
        files[details.file] = bytes;
        return { ...details, sha256 };
    });
    assert.equal(missing.size, 0, "Missing " + device + " captures");
    files["screenshots.json"] = Buffer.from(JSON.stringify({ schemaVersion: 1, captures }));
    return zipSync(files, { level: 0 });
}

// The proxy binds before WebKitWebDriver is listening. While it starts,
// /status can refuse a connection, close it early or return ready=false.
// Retry only this read. Replaying a session request could open two windows.
async function waitForDriver(request, pause = delay) {
    for (let attempt = 0; attempt < 30; attempt++) {
        const status = await request("/status", "GET", undefined, 1500).catch(() => null);
        if (status?.ready === true) return;
        await pause(500);
    }
    throw new Error("The desktop WebDriver did not become ready.");
}

// Retry the disposable renderer once on a stall. Discard its entire
// partial collection so a set always comes from a single window.
async function waitForCaptures(count, read, restart, pause = delay) {
    let previous = 0;
    let idle = 0;
    let retried = false;
    for (let second = 0; second < 180; second++) {
        const [images, failure] = await read();
        if (failure) throw new Error("Desktop capture failed at " + failure);
        assert.ok(Number.isInteger(images) && images >= previous && images <= count, "Unexpected desktop capture count");
        if (images === count) return;
        idle = images === previous ? idle + 1 : 0;
        previous = images;
        if (idle >= 45) {
            if (retried) break;
            console.log("Restarting the stalled sample renderer after", images, "captures.");
            await restart();
            retried = true;
            previous = idle = 0;
        }
        await pause(1000);
    }
    throw new Error("Only " + previous + " desktop captures finished.");
}

// WebDriver clips a screenshot to the visible element. Reject a partial
// capture even if the remaining area contains enough detail to look valid.
function desktopFrame(frame, bytes) {
    const { width, height, visible, details } = frame;
    assert.ok(visible && width >= 820 && height >= 120, "Incomplete desktop layout: " + details.file);
    assert.ok(bytes.length >= 24, "Missing desktop PNG");
    const result = {
        ...details, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), captured: new Date().toISOString(),
    };
    assert.ok(Math.abs(width - result.width) <= 1 && Math.abs(height - result.height) <= 1,
        "Clipped desktop image: " + details.file);
    verify(result, bytes);
    return result;
}

// Read only the sample view in the disposable Tauri window. No document
// cloning or conversion of the WebView's CSS to canvas commands is needed.
async function desktopImages() {
    async function request(target, method = "GET", data, timeout = 60000) {
        const response = await fetch("http://127.0.0.1:4444" + target, {
            method, body: data && JSON.stringify(data), headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(timeout),
        });
        if (!response.ok) throw new Error("Desktop driver: " + (await response.text()).slice(0, 330));
        return (await response.json()).value;
    }
    const application = path.resolve("src-tauri/target/debug/school-manager");
    assert.ok(fs.existsSync(application));
    await waitForDriver(request);
    const session = await request("/session", "POST", { capabilities: {
        alwaysMatch: { browserName: "wry", "tauri:options": { application } },
    } });
    const target = "/session/" + encodeURIComponent(session.sessionId);
    const execute = (script, args = []) => request(target + "/execute/sync", "POST", { script, args });
    try {
        const count = expected("desktop").length;
        const entries = [];
        const images = new Map();
        await waitForCaptures(count, async () => {
            const frame = await execute(`
                if (window.sampleFailure) return { failure: window.sampleFailure };
                const details = window.sampleFrame;
                const view = document.getElementById("sample-screen");
                if (!details || !view) return null;
                const rect = view.getBoundingClientRect();
                return { details, view, width: rect.width * devicePixelRatio, height: rect.height * devicePixelRatio,
                    visible: rect.top >= -1 && rect.left >= -1 && rect.right <= innerWidth + 1 && rect.bottom <= innerHeight + 1 };
            `);
            if (!frame || frame.failure) return [entries.length, frame?.failure];
            const element = frame.view["element-6066-11e4-a52e-4f735466cecf"];
            assert.ok(element && !images.has(frame.details.file), "Missing or repeated sample view");
            const png = await request(target + "/element/" + encodeURIComponent(element) + "/screenshot");
            const bytes = Buffer.from(png, "base64");
            const details = desktopFrame(frame, bytes);
            entries.push(details);
            images.set(details.file, bytes);
            console.log("WebKit captured", details.file, details.width, details.height);
            assert.equal(await execute("return window.sampleNext(arguments[0]);", [details.file]), true);
            return [entries.length, ""];
        }, async () => {
            entries.length = 0;
            images.clear();
            await request(target + "/refresh", "POST", {});
        });
        const styles = await execute("return (" + readStyles.toString() + ")();");
        console.log("Desktop styles:", styles);
        checkStyles(styles);
        for (let index = 0; index < 30; index++) {
            if (await execute("return !!document.getElementById('desktop-login');")) break;
            if (index === 29) throw new Error("The separate browser check did not appear.");
            await delay(250);
        }
        // Verify the actual WebView -> Rust -> xdg-open -> Chrome route.
        // The workflow checks the isolated handler before opening this window.
        const ready = path.join(process.env.RUNNER_TEMP, "browser-ready");
        const opened = path.join(process.env.RUNNER_TEMP, "browser-opened");
        assert.ok(fs.existsSync(ready) && !fs.existsSync(opened));
        await execute("document.getElementById('desktop-login').click();");
        for (let attempt = 0; attempt < 30; attempt++) {
            const state = await execute("return document.getElementById('desktop-login').textContent;");
            if (state === "Opened" && fs.existsSync(opened)) break;
            if (attempt === 29 || !["Ready", "Opening", "Opened"].includes(state)) {
                throw new Error("Browser handoff failed: " + state);
            }
            await delay(1000);
        }
        console.log("The WebView prepared its local QR reader, rejected a foreign provider and opened the test URL in Chrome.");
        return { entries, read: name => images.get(name) };
    } finally {
        await request(target, "DELETE");
    }
}

async function images(device, directory) {
    assert.ok(Object.hasOwn(sources, device));
    if (device === "desktop") return desktopImages();
    if (sources[device] === "browser") {
        // capture-web writes the two browser sizes to the regular manifest.
        // Package just this size. archive() also checks the exact checkout.
        const { captures } = require("../../assets/images/screenshots.json");
        return {
            entries: captures.filter(entry => entry.device === device),
            read: name => fs.readFileSync(path.join(__dirname, "../../assets/images", name)),
        };
    }
    const readFile = name => fs.readFileSync(path.join(directory, device, name));
    return { entries: JSON.parse(readFile("screenshots.json")).captures, read: readFile };
}

async function main(device) {
    const revision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    requireRunner(process.env, revision);
    const directory = process.env.RUNNER_TEMP;
    const filename = path.join(directory, device + ".zip");
    const { entries, read } = await images(device, directory);
    const result = archive(device, revision, entries, read);
    fs.writeFileSync(filename, result, { flag: "wx" });
    console.log(JSON.stringify({ revision, device, source: sources[device], images: entries.length }));
}

if (require.main === module) main(process.argv[2]).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});

module.exports = { images, archive, expected, waitForDriver, waitForCaptures, desktopFrame };
