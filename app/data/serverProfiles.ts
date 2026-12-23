import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { randomUUID } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { whileSignedOut } from "@/utils/accountStorage";
import { devMode } from "./devMode";
import { defaultServer, selectServer } from "./db";
import { parseServerCode, testServer } from "./serverTrust";

const prefix = devMode ? "@app:dev" : "@app";
const profiles = prefix + ":servers.v1";
const active = prefix + ":activeServer.v1";
const installation = devMode ? "schoolmanager.server.dev" : "schoolmanager.server";

export type ServerProfile = { name: string; code: string };
export const presets: ServerProfile[] = [
    { name: "Development", code: process.env.EXPO_PUBLIC_DEVELOPMENT_SERVER_CODE || "" },
    { name: "Staging", code: process.env.EXPO_PUBLIC_STAGING_SERVER_CODE || "" },
    { name: "Beta", code: process.env.EXPO_PUBLIC_BETA_SERVER_CODE || "" },
    { name: "Production", code: process.env.EXPO_PUBLIC_PRODUCTION_SERVER_CODE || "" },
].filter(item => validProfile(item));

function validProfile(item: ServerProfile) {
    const pin = parseServerCode(item?.code);
    return !!pin && pin.origin !== defaultServer && typeof item.name === "string" && !!item.name.trim()
        && item.name.length <= 60 && !/[\p{Cc}\p{Cf}]/u.test(item.name);
}

export async function savedServers(): Promise<ServerProfile[]> {
    const raw = await AsyncStorage.getItem(profiles);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list) || !list.every(validProfile)) throw new Error("Invalid server list.");
    return list;
}

export async function saveServers(list: ServerProfile[]) {
    if (!list.every(validProfile) || list.length > 32 || new Set(list.map(item => parseServerCode(item.code)?.origin)).size !== list.length) throw new Error("Check the saved server profiles.");
    await AsyncStorage.setItem(profiles, JSON.stringify(list));
}

// Use per-tab storage for a web redirect. Other tabs keep their own origin.
// Neither a restored Android backup nor an iOS keychain item surviving
// uninstall may silently opt the new installation into a custom server.
async function selectedCode() {
    if (Platform.OS === "web") return window.sessionStorage.getItem(active);
    const id = await AsyncStorage.getItem(active);
    if (!id) return null;
    const raw = await SecureStore.getItemAsync(installation);
    const selected = raw && JSON.parse(raw);
    return selected?.id === id ? selected.code : null;
}

let startup: Promise<void> | undefined;
export function restoreServer() {
    return startup ??= Promise.resolve().then(async () => {
        const code = await selectedCode();
        const pin = code && parseServerCode(code);
        if (pin && pin.origin !== defaultServer) selectServer(pin);
    }).catch(() => {
        // A disabled browser store cannot authorize a developer override.
    });
}

export async function switchServer(code?: string) {
    await restoreServer();
    const pin = code === undefined ? null : parseServerCode(code);
    if (code !== undefined && (!pin || pin.origin === defaultServer || !await testServer(pin))) return false;
    return whileSignedOut(prefix + ":accountData", async () => {
        if (Platform.OS === "web") {
            if (code) window.sessionStorage.setItem(active, code);
            else window.sessionStorage.removeItem(active);
        } else if (code) {
            const id = randomUUID();
            await SecureStore.setItemAsync(installation, JSON.stringify({ id, code }), {
                keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
            });
            await AsyncStorage.setItem(active, id);
        } else {
            await AsyncStorage.removeItem(active);
            await SecureStore.deleteItemAsync(installation);
        }
        selectServer(pin);
    });
}
