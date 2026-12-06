import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const secureKey = "schoolmanager.product.session";

// Migrate existing native credentials on first read. Provider credentials
// never leave the API. The browser uses a tab-scoped product session.
export async function readAccount(key: string): Promise<any> {
    const stored = JSON.parse((await AsyncStorage.getItem(key)) ?? "{}");
    const token = Platform.OS === "web"
        ? (typeof window === "undefined" ? null : window.sessionStorage.getItem(key + ":token"))
        : await SecureStore.getItemAsync(secureKey);
    if (!token && stored.token) {
        await writeAccount(key, stored);
        return stored;
    }
    return { ...stored, token: token ?? "", active: Boolean(token && stored.active) };
}

export async function writeAccount(key: string, account: any) {
    const { token, ...metadata } = account;
    if (Platform.OS === "web") {
        if (typeof window !== "undefined") {
            if (token) window.sessionStorage.setItem(key + ":token", token);
            else window.sessionStorage.removeItem(key + ":token");
        }
    } else {
        if (token) await SecureStore.setItemAsync(secureKey, token);
        else await SecureStore.deleteItemAsync(secureKey);
    }
    await AsyncStorage.setItem(key, JSON.stringify(metadata));
}
