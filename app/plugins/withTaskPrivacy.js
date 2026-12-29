// SPDX-License-Identifier: AGPL-3.0-only
const fs = require("node:fs");
const path = require("node:path");
const { CodeGenerator, IOSConfig, withDangerousMod, withMainActivity } = require("expo/config-plugins");

function insert(src, name, anchor, newSrc) {
    return CodeGenerator.mergeContents({
        src, newSrc, tag: "school-task-" + name, anchor, offset: 1, comment: "//",
    }).contents;
}

function activity(source) {
    // The launcher can take its snapshot before React receives AppState.
    // Keep ordinary foreground screenshots and the screenshot studio working.
    const main = insert(source, "recents", /^\s*super\.onCreate\(null\)\s*$/, `    if (Build.VERSION.SDK_INT >= 33) {
      setRecentsScreenshotEnabled(false)
    }`);

    return insert(main, "legacy", /^class MainActivity\s*:\s*ReactActivity\(\)\s*\{/, `
  private var securedForRecents = false

  override fun onPause() {
    if (Build.VERSION.SDK_INT < 33) {
      val secure = android.view.WindowManager.LayoutParams.FLAG_SECURE
      if ((window.attributes.flags and secure) == 0) {
        window.addFlags(secure)
        securedForRecents = true
      }
    }
    super.onPause()
  }

  override fun onResume() {
    super.onResume()
    // Leave a secure window owned by another feature alone.
    if (securedForRecents) {
      window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
      securedForRecents = false
    }
  }
`);
}

function scene(source) {
    // Each iPad scene owns its cover. UIKit snapshots the scene immediately
    // on backgrounding, so this must finish synchronously without a fade.
    if (!/^(internal )?import UIKit\s*$/m.test(source)) source = "import UIKit\n" + source;
    return insert(source, "scene", /^class SceneDelegate:\s*ExpoAppSceneDelegate\s*\{/, `
  private var schoolPreviewCover: UIImageView?

  override func sceneDidEnterBackground(_ scene: UIScene) {
    super.sceneDidEnterBackground(scene)
    guard let window, schoolPreviewCover == nil else { return }

    let cover = UIImageView(frame: window.bounds)
    cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    cover.backgroundColor = .systemBackground
    cover.contentMode = .center
    cover.tintColor = .secondaryLabel
    cover.image = UIImage(systemName: "graduationcap.fill", withConfiguration: UIImage.SymbolConfiguration(pointSize: 32))
    window.addSubview(cover)
    schoolPreviewCover = cover
  }

  override func sceneWillEnterForeground(_ scene: UIScene) {
    super.sceneWillEnterForeground(scene)
    schoolPreviewCover?.removeFromSuperview()
    schoolPreviewCover = nil
  }
`);
}

function withTaskPrivacy(config) {
    config = withMainActivity(config, mod => {
        mod.modResults.contents = activity(mod.modResults.contents);
        return mod;
    });

    // Expo 58 creates the window in SceneDelegate, outside AppDelegate.
    return withDangerousMod(config, ["ios", mod => {
        const root = IOSConfig.Paths.getSourceRoot(mod.modRequest.projectRoot);
        const file = path.join(root, "SceneDelegate.swift");
        const contents = fs.readFileSync(file, "utf8");
        const updated = scene(contents);
        if (contents !== updated) fs.writeFileSync(file, updated);
        return mod;
    }]);
}

module.exports = Object.assign(withTaskPrivacy, { activity, scene });
