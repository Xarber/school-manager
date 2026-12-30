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

// The activity can get a new font scale without a resize or another
// onResume. Pass Android's own sp measurements to the mounted screen.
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
    val context = reactDelegate?.currentReactContext ?: return
    val display = resources.displayMetrics
    val sizes = com.facebook.react.bridge.Arguments.createArray()
    val heights = com.facebook.react.bridge.Arguments.createArray()
    val paint = android.graphics.Paint()

    // Android 14 scales smaller type more than headings. Measure once
    // per change, including the space for ascenders and descenders.
    for (sp in 0..64) {
      val px = android.util.TypedValue.applyDimension(
        android.util.TypedValue.COMPLEX_UNIT_SP, sp.toFloat(), display
      )
      sizes.pushDouble((px / display.density).toDouble())
      paint.textSize = kotlin.math.ceil(px)
      val bounds = paint.fontMetricsInt
      heights.pushDouble(((bounds.bottom - bounds.top) / display.density).toDouble())
    }
    val metrics = com.facebook.react.bridge.Arguments.createMap()
    metrics.putDouble("scale", schoolFontScale.toDouble())
    metrics.putArray("sizes", sizes)
    metrics.putArray("heights", heights)
    context.emitDeviceEvent("schoolManagerTextSize", metrics)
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
