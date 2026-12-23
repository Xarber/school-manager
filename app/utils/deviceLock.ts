import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import i18n from "@/constants/i18n";

export type DeviceLock = { enabled: boolean; background: boolean };
const key = "schoolmanager.device-lock.v1";
export const off: DeviceLock = { enabled: false, background: false };
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

async function save(value: DeviceLock) {
    await SecureStore.setItemAsync(key, JSON.stringify(value), options);
    return value;
}

export async function readDeviceLock(previous: DeviceLock) {
    if (Platform.OS === "web") return off;
    const raw = await SecureStore.getItemAsync(key, options);
    // Migrate the former account setting once. A later sync or change of
    // account must never silently turn off a lock on this installation.
    if (raw === null) return previous.enabled ? save(previous) : off;
    const record = JSON.parse(raw);
    if (typeof record?.enabled !== "boolean" || typeof record.background !== "boolean") {
        throw new Error("Unreadable lock preference");
    }
    return { enabled: record.enabled, background: record.background };
}

export async function verifyDeviceOwner() {
    if (Platform.OS === "web" || await LocalAuthentication.getEnrolledLevelAsync() === LocalAuthentication.SecurityLevel.NONE) {
        throw new Error("Device passcode required");
    }
    const result = await LocalAuthentication.authenticateAsync({
        promptMessage: i18n.t("components.applock.unlock"),
        fallbackLabel: i18n.t("components.applock.fallback"),
        disableDeviceFallback: false,
        // Class 3 plus PIN is supported together on Android 11 and above.
        biometricsSecurityLevel: Platform.OS === "android" && Number(Platform.Version) < 30 ? "weak" : "strong",
    });
    return result.success === true;
}

export async function changeDeviceLock(preference: DeviceLock) {
    if (!await verifyDeviceOwner()) return null;
    return save(preference.enabled ? preference : off);
}
