import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";

export const appVersion = Constants.expoConfig?.version ?? "";
const acknowledgmentKey = "schoolmanager.release.acknowledged";

export const releaseHistory = [
    {
        version: "1.0.5",
        date: "2026-08-19",
        channel: "stable",
        commit: "36e8d39",
        tag: "v1.0.5",
        highlights: [
            { icon: "key-outline", key: "passkeys" },
            { icon: "shield-checkmark-outline", key: "sessions" },
            { icon: "construct-outline", key: "fixes" },
        ],
        details: ["passkeys", "sessions", "scrolling", "themes", "altstore"],
    },
] as const;

export async function releaseAcknowledged(version: string) {
    return await AsyncStorage.getItem(acknowledgmentKey) === version;
}

export async function acknowledgeRelease() {
    if (appVersion) await AsyncStorage.setItem(acknowledgmentKey, appVersion);
}
