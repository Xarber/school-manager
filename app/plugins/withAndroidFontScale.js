// SPDX-License-Identifier: AGPL-3.0-only
const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

// React Native updates the surface and remeasures text when the font
// scale changes. Recreating the activity here would discard open editors.
function updateManifest(manifest) {
    const main = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
    const changes = (main.$["android:configChanges"] || "").split("|").filter(Boolean);
    if (!changes.includes("fontScale")) changes.push("fontScale");
    main.$["android:configChanges"] = changes.join("|");
}

function withAndroidFontScale(config) {
    return withAndroidManifest(config, mod => {
        updateManifest(mod.modResults);
        return mod;
    });
}

module.exports = Object.assign(withAndroidFontScale, { updateManifest });
