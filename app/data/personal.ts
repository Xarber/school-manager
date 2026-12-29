import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import type { StoredAccount } from "@/utils/accountStorage";
import { cacheKeyFor, enqueue, ownerScope, pendingChanges, serializeChanges } from "./outbox";
import { localClassId } from "./localClass";

export const plannerKinds = ["homework", "exam", "goal"] as const;
export const studyKinds = ["session", "exercise", "summary"] as const;
export type Category = "planner" | "study";
export type PlannerKind = typeof plannerKinds[number];
export type StudyKind = typeof studyKinds[number];

export type PersonalEntry = {
    id: string;
    _revision: number;
    title: string;
    description: string;
    date: string;
    classid: string;
    subjectid: string;
    completed: boolean;
    removed: boolean;
    minutes?: number;
    progress?: number;
    target?: number;
} & ({ category: "planner"; kind: PlannerKind } | { category: "study"; kind: StudyKind });

export type Draft = PersonalEntry & { pending?: boolean | "review"; _pendingId?: string };
const uid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

export function newEntry(kind: PlannerKind | StudyKind, classid: string, subjectid = "", date = new Date()): PersonalEntry {
    const category = (plannerKinds as readonly string[]).includes(kind) ? "planner" : "study";
    return {
        id: randomUUID(), kind, category, classid, subjectid, _revision: 0,
        title: "", description: "", date: date.toISOString(), completed: false, removed: false,
    } as PersonalEntry;
}

// A launcher shortcut has no list to return to. Bring the saved entry
// into the first page without changing storage order or widening a filter.
export function savedFirst(entries: Draft[], id?: string) {
    if (!id) return entries;
    const index = entries.findIndex(entry => entry.id === id);
    if (index <= 0) return entries;
    return [entries[index], ...entries.slice(0, index), ...entries.slice(index + 1)];
}

export function validEntry(value: unknown): value is PersonalEntry {
    if (!value || typeof value !== "object") return false;
    const item = value as PersonalEntry;
    const kinds: readonly string[] = item.category === "planner" ? plannerKinds : item.category === "study" ? studyKinds : [];
    return typeof item.id === "string" && uid.test(item.id) && kinds.includes(item.kind)
        && typeof item.title === "string" && !!item.title.trim() && item.title.length <= 120
        && typeof item.description === "string" && item.description.length <= 20000
        && typeof item.classid === "string" && item.classid.length <= 120
        && typeof item.subjectid === "string" && item.subjectid.length <= 120
        && typeof item.date === "string" && Number.isFinite(Date.parse(item.date)) && item.date.endsWith("Z")
        && typeof item.completed === "boolean" && typeof item.removed === "boolean"
        && Number.isSafeInteger(item._revision) && item._revision >= 0
        && (item.minutes === undefined || (Number.isInteger(item.minutes) && item.minutes >= 0 && item.minutes <= 1440))
        && (item.progress === undefined || (item.progress >= 0 && item.progress <= 100 && Number.isFinite(item.progress)))
        && (item.target === undefined || (item.target >= 0 && item.target <= 10000 && Number.isFinite(item.target)));
}

// An upload receipt may advance the revision during editing. Only adopt
// it when every editable field still agrees with the opened draft.
export function canContinueEdit(initial: Draft, current?: Draft) {
    if (!current || (initial._revision !== current._revision && !initial.pending)) return false;
    return initial.id === current.id && initial.category === current.category && initial.kind === current.kind
        && initial.title === current.title && initial.description === current.description && initial.date === current.date
        && initial.subjectid === current.subjectid && initial.classid === current.classid
        && initial.completed === current.completed && initial.removed === current.removed
        && initial.target === current.target && initial.progress === current.progress && initial.minutes === current.minutes;
}

export function deviceOnly(account: StoredAccount, item: Pick<PersonalEntry, "classid" | "subjectid">) {
    return !account.active || !account.xcenter || item.classid === localClassId || item.subjectid.startsWith(localClassId + "-");
}

export function personalKey(prefix: string, account: StoredAccount, item: PersonalEntry) {
    return cacheKeyFor([prefix, "personal", item.category, item.id].join(":"), account);
}

// Only the queue stores an unsent cloud edit. There is no second write
// that could fail between recording the draft and showing it to the user.
export async function writeEntry(prefix: string, account: StoredAccount, input: Draft) {
    if (!validEntry(input) || (account.active && !ownerScope(account))) throw new Error("Invalid personal record");
    const { pending, _pendingId, _revision, ...body } = input;
    const key = personalKey(prefix, account, input);
    if (!deviceOnly(account, input)) {
        await enqueue(account, key, "/api/personal", body, _revision, { pendingId: _pendingId });
        return;
    }
    return serializeChanges(async () => {
        const previous = await AsyncStorage.getItem(key);
        if ((previous ? JSON.parse(previous)._revision : 0) !== _revision) throw new Error("Stale local edit");
        if (input.removed) await AsyncStorage.removeItem(key);
        else await AsyncStorage.setItem(key, JSON.stringify({ ...body, _revision: _revision + 1 }));
    });
}

export function readEntries(prefix: string, account: StoredAccount) {
    return serializeChanges(async () => {
        if (account.active && !ownerScope(account)) return [];
        const suffix = cacheKeyFor("", account);
        const keys = (await AsyncStorage.getAllKeys()).filter(key =>
            key.startsWith(prefix + ":personal:") && key.endsWith(suffix));
        const values = keys.length ? await AsyncStorage.multiGet(keys) : [];
        const records = new Map<string, Draft>();
        for (const [key, raw] of values) {
            if (!raw) continue;
            const item = JSON.parse(raw);
            if (!validEntry(item) || personalKey(prefix, account, item) !== key) throw new Error("Invalid saved entry");
            records.set(key, item);
        }
        for (const change of await pendingChanges(account)) {
            if (change.path !== "/api/personal" || change.issue === "access") continue;
            const value = { ...change.body, _revision: change.revision };
            if (validEntry(value) && personalKey(prefix, account, value) === change.key) {
                records.set(change.key, { ...value, pending: change.issue ? "review" : true, _pendingId: change.id });
            }
        }
        return [...records.values()].filter(item => !item.removed)
            .sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || a.id.localeCompare(b.id));
    });
}

// Never infer a deletion from a missing response. The private container
// carries revisioned removal records so offline devices can catch up.
export function mergeEntries(prefix: string, account: StoredAccount, category: Category, entries: PersonalEntry[]) {
    return serializeChanges(async () => {
        if (!ownerScope(account) || !account.xcenter || !Array.isArray(entries)
            || entries.some(item => !validEntry(item) || item.category !== category || deviceOnly(account, item))) {
            throw new Error("Invalid private collection");
        }
        const drafts = new Set((await pendingChanges(account)).map(item => item.key));
        const keys = entries.map(item => personalKey(prefix, account, item));
        if (new Set(keys).size !== keys.length) throw new Error("Duplicate private record");
        const stored = new Map(keys.length ? await AsyncStorage.multiGet(keys) : []);
        const writes: [string, string][] = [];
        for (const item of entries) {
            const key = personalKey(prefix, account, item);
            if (drafts.has(key)) continue;
            const previous = stored.get(key);
            const existing = previous && JSON.parse(previous);
            // Older clients could store just the revision after a retry.
            // A complete response at that same revision can repair the copy.
            if (existing && (existing._revision > item._revision
                || (existing._revision === item._revision && validEntry(existing)))) continue;
            writes.push([key, JSON.stringify(item)]);
        }
        if (writes.length) await AsyncStorage.multiSet(writes);
    });
}
