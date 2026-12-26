// SPDX-License-Identifier: AGPL-3.0-only
import { Asset } from "expo-asset";

let preparing: Promise<void> | undefined;

async function localReader() {
    // Configure the same fallback used by Expo Camera before it opens the
    // stream. Never fetch executable code from a third-party CDN at scan time.
    const { prepareZXingModule } = await import("barcode-detector");
    const reader = Asset.fromModule(require("zxing-wasm/reader/zxing_reader.wasm"));
    const url = new URL(reader.uri, window.location.href);
    if (url.origin !== window.location.origin || !url.pathname.endsWith(".wasm")) {
        throw new Error("Missing local badge reader");
    }
    await prepareZXingModule({
        overrides: { locateFile: () => url.href },
        fireImmediately: true,
    });
}

export async function prepareBadgeReader() {
    if ("BarcodeDetector" in globalThis && typeof Reflect.get(globalThis, "BarcodeDetector") === "function") return;
    preparing ??= localReader().catch(error => {
        preparing = undefined;
        throw error;
    });
    return preparing;
}
