import { isDesktop } from "@/utils/desktop";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { dbpaths, defaultServer } from "@/data/db";

const legacyKey = "schoolmanager.product.session";
const secureKey = legacyKey + ".v2";
const listeners = new Set<() => void>();
let version = 0;

// Forms capture this counter when rendered. Retaining a callback from
// before sign-out must never redirect its edits to the next account.
export function accountVersion() {
    return version;
}

export type StoredAccount = {
    userid?: string;
    username?: string;
    token: string;
    active: boolean;
    xcenter?: boolean;
    origin?: string;
    persistent?: boolean;
};

export function watchAccount(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

function browserStorage(persistent = false) {
    if (Platform.OS !== "web" || typeof window === "undefined") return null;
    try {
        return persistent ? window.localStorage : window.sessionStorage;
    } catch {
        return null;
    }
}

let desktopSession: string | null = null;
const signedOut = { token: "", active: false };
let mutation: Promise<void> = Promise.resolve();

function readStored(raw?: string | null): StoredAccount | null {
    if (!raw) return null;
    try {
        const saved = JSON.parse(raw);
        if (typeof saved?.token === "string" && saved.active && saved.origin === dbpaths.use) return saved;
    } catch {
        // A corrupt entry cannot serve as authentication.
    }
    return null;
}

async function persist(key: string, account: StoredAccount) {
    const { token, userid, username, xcenter, persistent } = account;
    const value = account.active && token
        ? JSON.stringify({ token, userid, username, xcenter, persistent, active: true, origin: dbpaths.use }) : null;
    if (isDesktop) {
        // The Tauri WebView has no platform keychain adapter. Keep the
        // short-lived product token in memory only, even after consent.
        desktopSession = value;
    } else if (Platform.OS === "web") {
        const tab = browserStorage();
        const durable = browserStorage(true);
        const sessionKey = key + ":session";
        if (value && !tab) throw new Error("Allow browser session storage to sign in.");
        const previous = readStored(tab?.getItem(sessionKey));
        if (value) tab?.setItem(sessionKey, value);
        else tab?.removeItem(sessionKey);
        tab?.removeItem(key + ":token");
        // Persist only the non-secret marker for a provider-approved
        // long-lived cookie. An older tab must not sign out a newer one.
        if (value && persistent && /^web\.[0-9a-f]{64}$/.test(token)) {
            try { durable?.setItem(sessionKey, value); } catch { /* Tab storage still works. */ }
        } else if (value || readStored(durable?.getItem(sessionKey))?.token === previous?.token) {
            durable?.removeItem(sessionKey);
        }
    } else {
        if (value) await SecureStore.setItemAsync(secureKey, value, {
            keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
        });
        else await SecureStore.deleteItemAsync(secureKey);
        await SecureStore.deleteItemAsync(legacyKey);
    }
    await AsyncStorage.removeItem(key);
}

async function restore(key: string): Promise<StoredAccount> {
    if (isDesktop) return readStored(desktopSession) || signedOut;
    const web = Platform.OS === "web";
    const sessionKey = key + ":session";
    const tab = browserStorage();
    const raw = web ? tab?.getItem(sessionKey) : await SecureStore.getItemAsync(secureKey);
    if (raw) return readStored(raw) || signedOut;
    if (web) {
        const saved = readStored(browserStorage(true)?.getItem(sessionKey));
        if (tab && saved?.persistent && /^web\.[0-9a-f]{64}$/.test(saved.token)) {
            tab.setItem(sessionKey, JSON.stringify(saved));
            return saved;
        }
    }
    // Only the default deployment may adopt the old, unbound session.
    if (dbpaths.use !== defaultServer || !defaultServer) return signedOut;
    const old = JSON.parse((await AsyncStorage.getItem(key)) ?? "{}");
    if (!old.active) return signedOut;
    const token = (web ? tab?.getItem(key + ":token") : await SecureStore.getItemAsync(legacyKey)) || old.token;
    if (!token) return signedOut;
    const migrated = { ...old, token, origin: defaultServer };
    await persist(key, migrated);
    return migrated;
}

// Serialize migration, renewal and logout. Reading while another save is
// underway must never pair one user's metadata with a different token.
export function readAccount(key: string) {
    const result = mutation.then(() => restore(key));
    mutation = result.then(() => {}, () => {});
    return result;
}

// A deployment switch and login completion cannot interleave. A late
// callback from the previous host still has to pass the origin check.
export function whileSignedOut(key: string, operation: () => Promise<void>) {
    const result = mutation.then(async () => {
        if ((await restore(key)).active) return false;
        await operation();
        return true;
    });
    mutation = result.then(() => {}, () => {});
    return result;
}

export async function writeAccount(key: string, account: StoredAccount, expected?: string) {
    const result = mutation.then(async () => {
        if (expected !== undefined && (await restore(key)).token !== expected) return false;
        if (account.origin && account.origin !== dbpaths.use && account.token) return false;
        await persist(key, account);
        return true;
    });
    mutation = result.then(() => {}, () => {});
    if (!await result) return false;
    version++;
    for (const listener of listeners) listener();
    return true;
}
