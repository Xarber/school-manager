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

const sources = { iphone: "simulator", ipad: "simulator", androidPhone: "emulator",
    androidTablet: "emulator", desktop: "desktop" };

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

// The driver controls a fresh instance of the actual Tauri application.
// Only this check's standalone renderer keeps images in WebView memory.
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
        for (let attempt = 0; attempt < 120; attempt++) {
            const state = await execute("return [window.sampleImages?.length || 0, window.sampleFailure || ''];");
            if (state[1]) throw new Error("Desktop capture failed at " + state[1]);
            if (state[0] === count) break;
            if (attempt === 119) throw new Error("Only " + state[0] + " desktop captures finished.");
            await delay(1000);
        }
        const styles = await execute("return (" + readStyles.toString() + ")();");
        console.log("Desktop styles:", styles);
        checkStyles(styles);
        const entries = [];
        const images = new Map();
        for (let index = 0; index < count; index++) {
            const result = await execute("return window.sampleImages[arguments[0]];", [index]);
            assert.ok(result.image.startsWith("data:image/png;base64,"));
            assert.ok(result.details.width >= 820, "The desktop capture lost its full-width layout");
            entries.push(result.details);
            images.set(result.details.file, Buffer.from(result.image.slice(22), "base64"));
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

async function main(device) {
    const revision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
    requireRunner(process.env, revision);
    const directory = process.env.RUNNER_TEMP;
    const filename = path.join(directory, device + ".zip");
    const readFile = name => fs.readFileSync(path.join(directory, device, name));
    const { entries, read } = device === "desktop" ? await desktopImages()
        : { entries: JSON.parse(readFile("screenshots.json")).captures, read: readFile };
    const result = archive(device, revision, entries, read);
    fs.writeFileSync(filename, result, { flag: "wx" });
    console.log(JSON.stringify({ revision, device, source: sources[device], images: entries.length }));
}

if (require.main === module) main(process.argv[2]).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});

module.exports = { archive, expected, waitForDriver };
