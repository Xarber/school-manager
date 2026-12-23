import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { cacheKeyFor, serializeChanges } from "./outbox";
import { exportIdeas, Idea, parseIdeas, validateIdeas } from "./ideas";
import type { StoredAccount } from "@/utils/accountStorage";

export type Collection = { key: string; snapshot: string | null; ideas: Idea[] };

export function ideasKey(account: StoredAccount) {
    return cacheKeyFor("schoolmanager.developer.ideas.v1", account);
}

export async function readIdeas(key: string): Promise<Collection> {
    const snapshot = await AsyncStorage.getItem(key);
    return { key, snapshot, ideas: snapshot === null ? [] : parseIdeas(snapshot) };
}

export class StaleCollection extends Error {}

export function saveIdeas(current: Collection, next: Idea[]) {
    const persist = async () => {
        const { key } = current;
        if (await AsyncStorage.getItem(key) !== current.snapshot) throw new StaleCollection();
        const ideas = validateIdeas(next);
        const snapshot = exportIdeas(ideas);
        await AsyncStorage.setItem(key, snapshot);
        return { key, snapshot, ideas };
    };
    return serializeChanges(() => {
        if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.locks) {
            return navigator.locks.request("schoolmanager-ideas", persist);
        }
        return persist();
    });
}
