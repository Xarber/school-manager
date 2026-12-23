import { ComponentRef, RefObject } from "react";
import { Platform, View } from "react-native";
import { isDevice } from "expo-device";
import { Capture, CaptureConfig, imageBytes, pngDimensions, targetName } from "@/data/screenshots";
import { SampleFeature } from "@/data/samples";
import { exportFile } from "./files";

const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));

export async function capturePreview(ref: RefObject<ComponentRef<typeof View> | null>, feature: SampleFeature,
    config: CaptureConfig, signal: AbortSignal): Promise<Capture> {
    const { captureRef } = await import("react-native-view-shot");
    if (Platform.OS === "web") await document.fonts?.ready;
    await nextFrame();
    await nextFrame();
    if (!ref.current || signal.aborted) throw new Error("Preview closed.");
    const image = await captureRef(ref, { format: "png", result: "data-uri" });
    const dimensions = pngDimensions(imageBytes(image));
    const source = config.device === "desktop" ? "desktop" : Platform.OS === "web" ? "browser"
        : isDevice ? "physical" : Platform.OS === "ios" ? "simulator" : "emulator";
    return {
        image, details: {
            ...config, ...dimensions, source, feature, file: targetName(config, feature), captured: new Date().toISOString(),
        },
    };
}

export async function exportCapture({ image, details }: Capture) {
    return exportFile(imageBytes(image).slice().buffer, "image/png", details.file);
}

export async function exportCaptures(captures: Capture[]) {
    const { zipSync, strToU8 } = await import("fflate");
    const manifest = { schemaVersion: 1, captures: captures.map(item => item.details) };
    const files: Record<string, Uint8Array> = { "screenshots.json": strToU8(JSON.stringify(manifest, null, 2)) };
    for (const item of captures) files[item.details.file] = imageBytes(item.image);
    const data = zipSync(files, { level: 0 });
    return exportFile(data.slice().buffer, "application/zip", "School-Manager-screenshots.zip");
}
