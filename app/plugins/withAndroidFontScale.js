// SPDX-License-Identifier: AGPL-3.0-only
const { AndroidConfig, CodeGenerator, withAndroidManifest, withMainActivity } = require("expo/config-plugins");

// React Native updates the surface and remeasures text when the font
// scale changes. Recreating the activity here would discard open editors.
function updateManifest(manifest) {
    const main = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
    const changes = (main.$["android:configChanges"] || "").split("|").filter(Boolean);
    if (!changes.includes("fontScale")) changes.push("fontScale");
    main.$["android:configChanges"] = changes.join("|");
}

// The window can keep the same bounds while its scaled text metrics
// change. Refresh from the activity that owns this surface before asking
// Fabric to measure it again. The open form stays mounted throughout.
function activity(source) {
    const insert = (src, tag, anchor, newSrc) => CodeGenerator.mergeContents({
        src, newSrc, tag: "school-text-" + tag, anchor, offset: 1, comment: "//",
    }).contents;
    const initial = insert(source, "initial", /^\s*super\.onCreate\(null\)\s*$/,
        "    schoolFontScale = resources.configuration.fontScale");
    return insert(initial, "scale", /^class MainActivity\s*:\s*ReactActivity\(\)\s*\{/, `
  private var schoolFontScale = 1f

  override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
    super.onConfigurationChanged(newConfig)
    if (newConfig.fontScale == schoolFontScale) return
    schoolFontScale = newConfig.fontScale
    val root = reactDelegate?.reactRootView ?: return
    root.postOnAnimation {
      if (!root.isAttachedToWindow) return@postOnAnimation
      com.facebook.react.uimanager.DisplayMetricsHolder.initDisplayMetrics(root.context)
      root.requestLayout()
    }
  }
`);
}

function withAndroidFontScale(config) {
    config = withMainActivity(config, mod => {
        mod.modResults.contents = activity(mod.modResults.contents);
        return mod;
    });
    return withAndroidManifest(config, mod => {
        updateManifest(mod.modResults);
        return mod;
    });
}

module.exports = Object.assign(withAndroidFontScale, { activity, updateManifest });
