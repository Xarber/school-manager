# School Manager identity

School Manager keeps its original name and graduation cap. The symbol represents school life across classes, rather than a single subject. The launcher uses the existing blue and violet gradient. The interface uses the platform system font and readable user-selected accent colors. The first accent is #135bb6. The packaged Noto Sans font is used for worksheet output.

## Editable masters

- `app/assets/icons/school-manager.svg` is the layered web master. Its background goes from #89bcfa to #650bec. The emblem is white. The alternate dark gradient goes from #2c3b64 to #100c25 with a #dae8ff emblem. The school path is shared by the emblem and the full-color, monochrome and maskable exports. Keep the cap centered within the safe circle when changing its scale.
- `app/assets/icons/icon.svg` retains the original Google Material school symbol. The new master wraps that path with separately editable background, appearance and scale. The [Google Material symbols](https://github.com/google/material-design-icons) are licensed under [Apache 2.0](../app/public/icons/material-LICENSE.txt).
- The existing iOS Icon Composer document at `app/assets/icons/icon-default/icon-default.icon` retains its editable layers, material and shadow settings. The Android adaptive layers and the existing alternate icons remain in their corresponding icon folders. The native app uses the platform asset selection in app.json. The Tauri icons are in `app/src-tauri/icons`.
- From `app`, run `node scripts/ci/brand.js --render` using Chrome or CHROME_PATH. This renders the project vector offline through Playwright. Run the same command without --render to check the embedded vector and the PNG signatures and dimensions. Output includes 48 px favicon, 180 px Apple Touch, 192 and 512 px PWA, 512 px maskable, night and monochrome renditions. Check all existing native exports separately after a design change.

## Theme changes

The original alternative icon resources in `app/app.json` match the corresponding palettes. `app/constants/themeIcons.ts` supplies the in-app logo. The browser tab follows the session. The installed PWA shortcut and manifest keep the shared application identity so a per-account appearance cannot be left on another person's home screen. The bundled Tauri main window requests its window icon from the same local artwork, using raw pixels and releasing the image handle. Some platforms retain the packaged icon.

After account hydration, `LauncherIcons.tsx` synchronizes the native home-screen icon when the app is active. iOS uses the installed Expo alternate-icons module and may report changes through the system. Android keeps both app-link filters on the main activity. `withThemeIcons.js` runs after icon generation to limit aliases to launcher intents. `SchoolLauncher.kt` reads enabled state from the package manager, changes all affected entries together on API 33 and above, and enables the new icon first on earlier versions. A new native build is required to provide this bridge. Expo Go and old binaries without it do not change Android launcher entries.

## Installation badges

The web app self-hosts two unmodified upstream installation images. Preserve the aspect ratio and clear space. Provide text alternatives, keyboard focus and the repository or release download as a fallback. Only enable the matching installation option for a supported public package.

| File in app/public/images | Upstream source | License |
| --- | --- | --- |
| altdirect.png | [AltDirect blue AltSource badge](https://github.com/StikDebug/altdirect/blob/c5c859e9757fe29ac47ba6e4200a28e16cabec84/assets/png/AltSource_Blue.png) | [AGPL 3.0](https://github.com/StikDebug/altdirect/blob/c5c859e9757fe29ac47ba6e4200a28e16cabec84/LICENSE) |
| obtainium.png | [Obtainium badge](https://github.com/ImranR98/Obtainium/blob/9f0bb2c82a4d91361f5c2f709a3f730cd9d39629/assets/graphics/badge_obtainium.png) | [GPL 3.0](../app/public/images/obtainium-LICENSE.txt) |

The independent third-party works retain their licenses. Original School Manager code remains AGPL-3.0-only.

## Account-scoped artwork on the web

The offline installer downloads the default artwork and the image available through the theme-screen gesture. Assets reserved for an assigned account are excluded from the initial download. The worker checks the integrity of each image when the app first displays it and stores it under an opaque content key for offline use. The next worker version drops those optional entries. The shared manifest and system shortcut keep the school emblem when accounts change.

Artwork inside an open-source client or a native package can be inspected. Hiding an option in the interface and avoiding unsolicited asset requests do not confer permission to activate it. The API checks grants independently of the client.

The Apple icon queue reads `UIApplication.alternateIconName` through the installed module before and after each request. When an iOS acknowledgement delays the callback, `app/utils/appleIcon.ts` waits up to ten seconds of active execution before checking the applied name. A mismatch shows the appearance warning. A later foreground event or theme change can retry. The app leaves the system notice intact.
