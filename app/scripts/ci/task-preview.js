// SPDX-License-Identifier: AGPL-3.0-only
// Inspect just the app card from the disposable emulator, in memory.
const fs = require("node:fs");
const { PNG } = require("pngjs");

function covered({ width, height, data }, [left, top, right, bottom]) {
    if (![left, top, right, bottom].every(Number.isInteger) || left < 0 || top < 0
        || right > width || bottom > height || right - left < width / 3 || bottom - top < height / 3) {
        throw new Error("Missing or clipped School Manager preview");
    }

    // Exclude the launcher's rounded corners and system bars. A dark or
    // light cover has a flat interior, including where the title appeared.
    const dx = Math.ceil((right - left) * 0.08);
    const dy = Math.ceil((bottom - top) * 0.06);
    const reference = ((top + dy) * width + left + dx) * 4;
    for (let y = top + dy; y < bottom - dy; y++) {
        for (let x = left + dx; x < right - dx; x++) {
            const i = (y * width + x) * 4;
            if (data[i + 3] !== 255) return false;
            for (let channel = 0; channel < 3; channel++) {
                if (Math.abs(data[i + channel] - data[reference + channel]) > 6) return false;
            }
        }
    }
    return true;
}

if (require.main === module) {
    const image = PNG.sync.read(fs.readFileSync(0));
    if (!covered(image, process.argv.slice(2).map(Number))) throw new Error("Visible content in Recents");
}

module.exports = { covered };
