// SPDX-License-Identifier: AGPL-3.0-only
import { Asset } from "expo-asset";
import readerModule from "zxing-wasm/reader/zxing_reader.wasm";

let preparing: Promise<void> | undefined;

async function localReader() {
    // Configure the same fallback used by Expo Camera before it opens the
    // stream. Never fetch executable code from a third-party CDN at scan time.
    // The default entry point registers BarcodeDetector before its WASM
    // downloads. A failed download would then look like native support on
    // the next attempt. Let Expo register it only after preparation succeeds.
    const { prepareZXingModule, purgeZXingModule } = await import("barcode-detector/ponyfill");
    const reader = Asset.fromModule(readerModule);
    const url = new URL(reader.uri, window.location.href);
    if (url.origin !== window.location.origin || !url.pathname.endsWith(".wasm")) {
        throw new Error("Missing local badge reader");
    }
    try {
        await prepareZXingModule({
            overrides: { locateFile: () => url.href },
            fireImmediately: true,
        });
    } catch (error) {
        purgeZXingModule();
        throw error;
    }
}

export async function prepareBadgeReader() {
    if ("BarcodeDetector" in globalThis && typeof Reflect.get(globalThis, "BarcodeDetector") === "function") return;
    preparing ??= localReader().catch(error => {
        preparing = undefined;
        throw error;
    });
    return preparing;
}
