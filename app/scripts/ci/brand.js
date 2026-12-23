// SPDX-License-Identifier: AGPL-3.0-only
// Export the same local master at the sizes used by the manifest. No
// external fonts or images are needed. Never rasterize a remote document.
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright-core");

const root = path.join(__dirname, "../..");
const directory = path.join(root, "public/icons");
const vector = fs.readFileSync(path.join(root, "assets/icons/school-manager.svg"), "utf8");
const icons = [
    ["school-192.png", 192],
    ["school-512.png", 512],
    ["school-maskable-512.png", 512, "maskable"],
    ["school-apple-touch.png", 180],
    ["school-favicon.png", 48],
    ["school-mono.png", 512, "mono"],
    ["school-night.png", 512, "night"],
];

async function render() {
    const browser = await chromium.launch({
        executablePath: process.env.CHROME_PATH || (process.platform === "darwin"
            ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "/usr/bin/google-chrome"),
    });
    try {
        const page = await browser.newPage({ offline: true });
        await page.setContent('<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>' + vector);
        for (const [file, size, mode] of icons) {
            await page.setViewportSize({ width: size, height: size });
            await page.emulateMedia({ colorScheme: mode === "night" ? "dark" : "light" });
            await page.evaluate(variant => {
                document.getElementById("background").style.display = variant === "mono" ? "none" : "block";
                const symbol = document.getElementById("emblem");
                symbol.setAttribute("transform", variant === "maskable"
                    ? "translate(243.2 780.8) scale(.56)" : "translate(204.8 819.2) scale(.64)");
            }, mode);
            await page.screenshot({ path: path.join(directory, file), omitBackground: true });
        }
        fs.writeFileSync(path.join(directory, "school.svg"), vector);
    } finally {
        await browser.close();
    }
}

function verify() {
    if (fs.readFileSync(path.join(directory, "school.svg"), "utf8") !== vector) throw new Error("Refresh the web vector.");
    for (const [file, size] of icons) {
        const bytes = fs.readFileSync(path.join(directory, file));
        if (bytes.toString("hex", 0, 8) !== "89504e470d0a1a0a" || bytes.readUInt32BE(16) !== size
            || bytes.readUInt32BE(20) !== size || bytes.length < 230) throw new Error("Invalid icon " + file);
    }
    console.log("Verified the School Manager SVG and " + icons.length + " web exports.");
}

if (process.argv.includes("--render")) render().then(verify);
else verify();
