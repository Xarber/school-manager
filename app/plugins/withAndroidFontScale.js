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

// In RN 0.88 a change in text metrics alone can leave a clean Fabric
// root with the old line heights. Measure the contents at the available
// height before the parent applies its normal bounds in the same frame.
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
    com.facebook.react.uimanager.DisplayMetricsHolder.initDisplayMetrics(root.context)
    root.postOnAnimation {
      if (!root.isAttachedToWindow || root.width == 0 || root.height == 0) return@postOnAnimation
      val width = android.view.View.MeasureSpec.makeMeasureSpec(root.width, android.view.View.MeasureSpec.EXACTLY)
      val height = android.view.View.MeasureSpec.makeMeasureSpec(root.height, android.view.View.MeasureSpec.AT_MOST)
      root.forceLayout()
      root.measure(width, height)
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
