import { toByteArray } from "base64-js";
import { sampleFeatures, SampleFeature } from "./samples";
import manifest from "@/assets/images/screenshots.json";

export type DeviceClass = "webDesktop" | "webMobile" | "iphone" | "ipad" | "androidPhone" | "androidTablet" | "desktop";
export type Appearance = "light" | "dark";
export type CaptureGroup = "current" | "all" | "latest" | "outdated";
export type CaptureConfig = {
    device: DeviceClass;
    theme: Appearance;
    locale: string;
    revision: string | null;
    version: string;
};
export type CaptureDetails = CaptureConfig & {
    file: string;
    feature: SampleFeature;
    captured: string;
    source: "browser" | "simulator" | "emulator" | "physical" | "desktop";
    width: number;
    height: number;
};
export type Capture = { details: CaptureDetails; image: string };

export function deviceClass(os: string, width: number, tablet: boolean, desktop = false): DeviceClass {
    if (desktop) return "desktop";
    if (os === "ios") return tablet ? "ipad" : "iphone";
    if (os === "android") return tablet ? "androidTablet" : "androidPhone";
    return width >= 820 ? "webDesktop" : "webMobile";
}

export function targetName(config: CaptureConfig, feature: SampleFeature) {
    return ["tour", feature, config.device, config.theme, config.locale.replace(/[^\w-]/g, "")].join("-") + ".png";
}

export function captureGroup(group: CaptureGroup, current: SampleFeature, config: CaptureConfig,
    saved: CaptureDetails[], bundled = manifest.captures as CaptureDetails[]) {
    if (group === "current") return [current];
    if (group === "latest") return sampleFeatures.filter(feature => manifest.newFeatures.includes(feature));
    if (group === "all") return [...sampleFeatures];
    return sampleFeatures.filter(feature => ![...saved, ...bundled].some(item =>
        item.file === targetName(config, feature) && item.revision && item.revision === config.revision && item.version === config.version));
}

export function pngDimensions(bytes: Uint8Array) {
    const reader = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (reader.byteLength < 33 || reader.getUint32(0) !== 0x89504e47 || reader.getUint32(4) !== 0x0d0a1a0a
        || reader.getUint32(12) !== 0x49484452) throw new Error("Invalid screenshot.");
    const width = reader.getUint32(16);
    const height = reader.getUint32(20);
    if (!width || !height || width * height > 40_000_000) throw new Error("Invalid dimensions.");
    return { width, height };
}

export function imageBytes(image: string) {
    if (!image.startsWith("data:image/png;base64,")) throw new Error("Expected a PNG capture.");
    return toByteArray(image.slice(22));
}
