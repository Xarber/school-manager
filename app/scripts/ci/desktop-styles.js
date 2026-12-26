// SPDX-License-Identifier: AGPL-3.0-only
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

// Tauri stamps each existing style tag with a fresh nonce when it serves
// the document. These libraries look up a named sheet before creating one.
const styles = ["react-native-stylesheet", "expo-generated-fonts", "ReanimatedCSSStyleTag"];

function prepareStyles(html) {
    if (!html.includes('<style id="expo-reset">') || !html.includes("</head>")) {
        throw new Error("Check the exported Expo document before packaging the desktop app.");
    }
    const missing = styles.filter(id => !html.includes('<style id="' + id + '">'));
    if (!missing.length) return html;
    const tags = missing.map(id => '<style id="' + id + '"></style>');
    return html.replace("</head>", tags.join("\n") + "\n</head>");
}

// Evaluated inside the packaged WebView and by the browser regression.
// fonts.check() alone also returns true for missing font families.
function readStyles() {
    const sheet = document.getElementById("react-native-stylesheet")?.sheet;
    const icons = Array.from(document.fonts).find(font => /ionicons/i.test(font.family));
    return { width: window.innerWidth, rules: sheet?.cssRules.length, icons: icons?.status };
}

function checkStyles(styles) {
    assert.ok(styles.rules > 0, "React Native Web styles were blocked.");
    assert.equal(styles.icons, "loaded", "The icon font did not load.");
    assert.ok(styles.width >= 820, "The desktop preview needs a wide window.");
}

if (require.main === module) {
    const { readAssets, verifyBadgeReader } = require("./web-shell");
    const file = path.join(__dirname, "../../dist/index.html");
    verifyBadgeReader(readAssets(path.dirname(file)));
    fs.writeFileSync(file, prepareStyles(fs.readFileSync(file, "utf8")));
}

module.exports = { prepareStyles, readStyles, checkStyles };
