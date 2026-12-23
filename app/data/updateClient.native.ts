import { Linking, Platform } from "react-native";
import * as Application from "expo-application";
import * as Updates from "expo-updates";
import Constants from "expo-constants";
import { buildInfo } from "./buildInfo";
import { altDirect, compatibleRelease, releaseSummary } from "./distribution";
import type { Published } from "./distribution";
import { releaseCatalog } from "./releaseCatalog";
import type { CheckResult, Delivery } from "./updatePolicy";
import { androidDelivery, androidStatus, listenForInstaller, supportsPackages } from "./androidUpdates";

export const supportsAutomaticDownload = supportsPackages;
export const listenForUpdates = listenForInstaller;

function changed() {
    return Object.assign(new Error("Update changed."), { code: "E_CHANGED" });
}

async function ota(): Promise<Delivery | undefined> {
    if (!Updates.isEnabled || !Updates.runtimeVersion) return;
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return;
    const manifest = check.manifest;
    if (!("runtimeVersion" in manifest) || manifest.runtimeVersion !== Updates.runtimeVersion) throw changed();
    const extra = manifest.extra?.expoClient?.extra;
    const notes = releaseSummary.parse(extra?.releaseSummary);
    if (manifest.id === Updates.updateId || extra?.build?.channel !== buildInfo.channel
        || notes.version !== Application.nativeApplicationVersion || !manifest.id) throw changed();
    return {
        kind: "ota", version: notes.version, id: manifest.id, notes,
        apply: async () => {
            // Expo selects the update again at fetch time. A different
            // delivery needs a new review instead of an immediate restart.
            const fresh = await Updates.checkForUpdateAsync();
            if (!fresh.isAvailable || fresh.manifest.id !== manifest.id) throw changed();
            const file = await Updates.fetchUpdateAsync();
            if (!file.isNew || file.manifest.id !== manifest.id) throw changed();
            await Updates.reloadAsync();
            return "requested";
        },
    };
}

async function iosDelivery(entry: Published): Promise<Delivery | undefined> {
    if (!entry.manifest) return;
    const source = await Application.getIosApplicationReleaseTypeAsync();
    const types = Application.ApplicationReleaseType;
    if (source === types.SIMULATOR) return;
    const store = source === types.APP_STORE || buildInfo.variant === "store";
    const listing = process.env.EXPO_PUBLIC_APP_STORE_ID;
    if (store && !/^\d{6,14}$/.test(listing || "")) return;
    if (!store && (buildInfo.variant !== "direct" || entry.channel !== "stable")) return;
    const url = store ? "https://apps.apple.com/app/id" + listing : altDirect;
    return {
        kind: store ? "appStore" : "ios", version: entry.version, id: entry.manifest.ios.sha256,
        notes: entry.manifest, size: store ? undefined : entry.manifest.ios.size,
        apply: async () => {
            await Linking.openURL(url);
            return "requested";
        },
    };
}

export async function discover(manual: boolean): Promise<CheckResult> {
    const platform = Platform.OS;
    if (Constants.appOwnership === "expo" || __DEV__ || (platform !== "android" && platform !== "ios")) {
        return { unsupported: true };
    }
    const installed = {
        channel: buildInfo.channel, number: Application.nativeBuildVersion,
        variant: buildInfo.variant, platform: platform === "android" ? "android" as const : "ios" as const,
        os: String(Platform.Version), version: Application.nativeApplicationVersion || "",
    };
    const status = platform === "android" ? await androidStatus() : undefined;
    const installation = status?.result;
    if (buildInfo.channel !== "development" && buildInfo.variant !== "development") {
        const catalog = await releaseCatalog(manual);
        if (catalog.stale) return { installation, stale: true, checked: catalog.checked };
        const candidates = status?.variant === "play"
            ? catalog.releases.filter(entry => entry.manifest?.build === status.playBuild)
            : catalog.releases;
        const entry = compatibleRelease(candidates, installed);
        if (entry) {
            const delivery = status ? androidDelivery(entry, status) : await iosDelivery(entry);
            if (delivery) return { delivery, installation, checked: catalog.checked };
        }
    } else if (!Updates.isEnabled) return { unsupported: true, installation };

    // An incompatible binary, another store's package or a missing Android
    // bridge must never fall back to a general APK download link.
    const delivery = await ota();
    const unavailable = !Updates.isEnabled && (buildInfo.variant === "development" || status?.variant === "unsupported");
    return { delivery, installation, unsupported: unavailable, checked: unavailable ? undefined : Date.now() };
}
