import { DeviceEventEmitter, NativeModules, Platform } from "react-native";
import { progressSample } from "./updatePolicy";
import type { InstallationResult, Delivery } from "./updatePolicy";
import type { Published } from "./distribution";

type Archive = {
    url: string;
    size: number;
    sha256: string;
    certificate: string;
    build: number;
    version: string;
};

type Status = {
    variant: "direct" | "play" | "unsupported";
    result?: InstallationResult;
    playBuild?: number;
    ready?: boolean;
};

type Bridge = {
    status(): Promise<Status>;
    transfer?(item: Archive): Promise<void>;
    install?(item: Archive): Promise<InstallationResult>;
    pause?(): void;
    discard?(item: Archive): Promise<void>;
    play?(build: number, critical: boolean): Promise<InstallationResult>;
};

// Expo Go and older binaries do not contain the bridge. They must never
// offer an APK. The production variant is checked again by native code.
const bridge = NativeModules.SchoolUpdate as Bridge | undefined;
export const supportsPackages = Platform.OS === "android" && !!bridge?.transfer;

export function androidStatus(): Promise<Status> {
    return bridge ? bridge.status() : Promise.resolve({ variant: "unsupported" });
}

export function listenForInstaller(callback: () => void) {
    if (!bridge) return () => {};
    const listener = DeviceEventEmitter.addListener("schoolUpdateChanged", callback);
    return () => listener.remove();
}

export function androidDelivery(entry: Published, status: Status): Delivery | undefined {
    const notes = entry.manifest;
    const asset = entry.downloads.find(item => item.platform === "android");
    if (!bridge || !notes || !asset || asset.debug) return;
    if (status.variant === "play") {
        if (notes.build !== status.playBuild || !bridge.play) return;
        return {
            kind: "play", notes, id: "play-" + notes.build, version: entry.version,
            ready: status.ready, apply: () => bridge.play!(notes.build, notes.critical),
        };
    }

    if (status.variant !== "direct" || !bridge.install || !bridge.transfer || !bridge.discard) return;
    const item: Archive = {
        build: notes.build, version: notes.version, url: asset.url,
        size: asset.size, sha256: asset.sha256, certificate: notes.android.certificate,
    };
    return {
        kind: "android", notes, id: item.sha256, size: item.size, version: entry.version,
        download: async (progress, signal) => {
            let at = 0;
            let previous = 0;
            const listener = DeviceEventEmitter.addListener("schoolUpdateProgress", event => {
                if (event.sha256 !== item.sha256) return;
                const current = Date.now();
                const sample = progressSample(event.bytes, item.size, previous, at ? current - at : 0);
                if (!sample) return;
                at = current;
                previous = sample.saved;
                progress(sample);
            });
            const stop = () => bridge.pause?.();
            signal.addEventListener("abort", stop);
            try {
                if (!signal.aborted) await bridge.transfer!(item);
            } finally {
                signal.removeEventListener("abort", stop);
                listener.remove();
            }
        },
        discard: () => bridge.discard!(item),
        apply: () => bridge.install!(item),
    };
}
