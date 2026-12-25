// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect } from "react";
import { Asset } from "expo-asset";
import { themeIcon } from "@/constants/themeIcons";
import { useTheme } from "@/constants/useThemes";
import { isDesktop } from "@/utils/desktop";

// The packaged desktop window accepts raw pixels. Decode only a bundled
// asset and release its native handle as soon as the shell has copied it.
async function updateWindow(uri: string, active: () => boolean) {
    const source = new Image();
    source.src = uri;
    await source.decode();
    if (!active()) return;

    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(source, 0, 0, 128, 128);
    const pixels = context.getImageData(0, 0, 128, 128);
    const [{ Image: WindowIcon }, { getCurrentWindow }] = await Promise.all([
        import("@tauri-apps/api/image"), import("@tauri-apps/api/window"),
    ]);
    const icon = await WindowIcon.new(new Uint8Array(pixels.data), 128, 128);
    try {
        if (active()) await getCurrentWindow().setIcon(icon);
    } finally {
        await icon.close();
    }
}

export function LauncherStatus() {
    return null;
}

export default function LauncherIcons() {
    const artwork = themeIcon(useTheme());
    useEffect(() => {
        const uri = Asset.fromModule(artwork).uri;
        if (isDesktop) {
            let active = true;
            // Some shells use only the packaged application icon.
            void updateWindow(uri, () => active).catch(() => {});
            return () => { active = false; };
        }

        // A tab belongs to this session. Keep the installation manifest and
        // shared home-screen shortcut independent of the signed-in account.
        const icon = document.querySelector<HTMLLinkElement>('link[rel~="icon"]') || document.createElement("link");
        icon.rel = "icon";
        icon.type = "image/png";
        icon.removeAttribute("sizes");
        icon.href = uri;
        if (!icon.parentElement) document.head.appendChild(icon);
    }, [artwork]);
    return null;
}
