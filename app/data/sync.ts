import AsyncStorage from "@react-native-async-storage/async-storage";
import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { AppState, Platform } from "react-native";
import { activeTheme } from "@/constants/appearance";
import { apiFetch } from "@/utils/apiFetch";
import { readAccount, type StoredAccount, watchAccount } from "@/utils/accountStorage";
import { restoreServer } from "./serverProfiles";
import { dbpaths } from "./db";
import { devMode } from "./devMode";
import { attachPublication } from "./chatMedia";
import { readFiles } from "./submissionFiles";
import { documentBody, editMaterial, resourceFile, resourceLink } from "./libraryDelivery";
import { attendanceSubmission, gradeSubmission } from "./register";
import {
    bookingPath, cacheKeyFor, calendarPath, Change, clearCachedRecords, flush, ownerScope, pendingChanges,
    protectLegacyQueue, replyPath, submissionPath, SyncState,
} from "./outbox";

const taskName = "db-sync-task";
const prefix = devMode ? "@app:dev" : "@app";
const current = () => readAccount(prefix + ":accountData");
type RefreshListener = (key?: string, action?: "removed") => void;
const listeners = new Set<RefreshListener>();

export function watchRefresh(listener: RefreshListener) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function refreshData(key?: string) {
    for (const listener of listeners) listener(key);
}

// Only records the server marked online-only subscribe here. Re-entering
// a calendar or lesson must not replay all the user's ordinary offline work.
type LiveReader = () => Promise<unknown>;
const live = new Set<LiveReader>();
let checking: Promise<void> | null = null;

export function watchLiveWork(read: LiveReader) {
    live.add(read);
    return () => { live.delete(read); };
}

async function readLiveWork() {
    // All four workers consume the same iterator. Removing a reader while
    // it waits in the set also prevents a request for the previous class.
    const pending = live.values();
    const readNext = async () => {
        for (const read of pending) await read();
    };
    await Promise.all(Array.from({ length: Math.min(live.size, 4) }, readNext));
}

export function recheckLiveWork() {
    // Two tabs may ask for the same check during a navigation transition.
    if (!checking) checking = readLiveWork().finally(() => { checking = null; });
    return checking;
}

// Once the server confirms removal, invalidate mounted copies before an
// earlier read can repopulate them. Pending edits live in a separate queue.
export async function forgetSharedRecord(account: StoredAccount, key: string) {
    if (!account.xcenter || !ownerScope(account)) return;
    const scoped = cacheKeyFor(key, account);
    for (const listener of listeners) listener(scoped, "removed");
    try {
        await AsyncStorage.removeItem(scoped);
    } catch {
        // A fresh access check can still reject the old copy and retry eviction.
        refreshData(scoped);
    }
}

export async function sendChange(edit: Change, token: string, owner: string) {
    const origin = dbpaths.use;
    let body = edit.body;
    // A queued edit from an older client can still carry a managed palette.
    // Send the other preferences without trying to assign an appearance.
    if (edit.path === "/api/account" && body.settings && typeof body.settings === "object" && "theme" in body.settings) {
        body = { ...body, settings: { ...body.settings, theme: activeTheme(body.settings.theme) } };
    }
    const route = edit.submission ? submissionPath(edit) : edit.path + "/update";
    const message = route.startsWith("/api/chat/");
    let upload: FormData | undefined;
    if (edit.attachments) {
        // Never retry a caption by itself if even one photo is unavailable.
        if (route !== "/api/chat/publish" && route !== resourceFile) return { status: 400 };
        try {
            const files = await readFiles(owner, edit.id, edit.attachments);
            const form = route === resourceFile ? documentBody(body, edit.id, files[0])
                : attachPublication({ ...body, id: edit.id }, files);
            if (!(form instanceof FormData)) return { status: 400 };
            upload = form;
        } catch {
            return { status: 422 };
        }
    }
    const response = await apiFetch(origin + route, {
        method: "POST",
        headers: { ...(!upload && { "Content-Type": "application/json" }), Authorization: "Bearer " + token },
        body: upload ?? JSON.stringify(message ? { ...body, id: edit.id } : {
            ...body, ...(!edit.submission && { _revision: edit.revision }), _mutation: edit.id,
        }),
    });
    const result = await response.json().catch(() => ({}));
    if (edit.submission) {
        if ([replyPath, bookingPath, calendarPath, gradeSubmission, attendanceSubmission].includes(route)) {
            return { status: response.status, accepted: result?.success === true && result.receipt === edit.id };
        }
        if (route === editMaterial) {
            return { status: response.status, accepted: result?.success === true && Number.isSafeInteger(result.revision) };
        }
        const id = message ? result?.message?.id :
            route === resourceFile || route === resourceLink ? result?.id : result?.data;
        return { status: response.status, accepted: result?.success === true && typeof id === "string" && !!id };
    }
    return { status: response.status, revision: result.revision, data: result.data };
}

export async function syncNow(refresh = true) {
    await restoreServer();
    const account = await current();
    if (!account.xcenter || !account.active || account.origin !== dbpaths.use) return;
    const pending = await pendingChanges(account);
    let options: SyncState | undefined;
    if (pending.some(edit => !edit.issue && ["/api/personal", "/api/account"].includes(edit.path))) {
        const response = await apiFetch(dbpaths.use + "/api/account/sync", {
            headers: { Authorization: "Bearer " + account.token },
        });
        if (!response.ok) return;
        options = await response.json();
        if (!options?.data) return;
    }
    // New records have no real cache key yet. Refresh their parents once
    // per batch. Rooms watch their own queue and need no directory reload.
    let created = false;
    try {
        await flush(account, { current, settings: options?.data, send: sendChange, applied: (key, change) => {
            if (change.submission) created ||= !change.path.startsWith("/api/chat/");
            else if (!refresh) refreshData(key);
        } });
    } finally {
        if ((refresh || created) && (await current()).token === account.token) refreshData();
    }
}

export async function clearAccountCache(account: Parameters<typeof flush>[0]) {
    await clearCachedRecords(account, prefix, true);
}

export function startForegroundSync(online: boolean) {
    void protectLegacyQueue(prefix + ":outbox").catch(() => {});
    const run = () => { if (online) void syncNow().catch(() => {}); };
    run();
    const remove = watchAccount(run);
    const sub = AppState.addEventListener("change", state => { if (state === "active") run(); });
    const timer = setInterval(() => {
        if (online && AppState.currentState === "active") {
            void recheckLiveWork();
            void syncNow(false).catch(() => {});
        }
    }, 60_000);
    return () => { clearInterval(timer); remove(); sub.remove(); };
}

if (Platform.OS === "android" || Platform.OS === "ios") {
    TaskManager.defineTask(taskName, async () => {
        try {
            await syncNow(false);
            return BackgroundTask.BackgroundTaskResult.Success;
        } catch {
            return BackgroundTask.BackgroundTaskResult.Failed;
        }
    });
}

export async function ensureBackgroundSyncRegistered() {
    if (Platform.OS !== "android" && Platform.OS !== "ios") return;
    try {
        if (await TaskManager.isAvailableAsync() && !await TaskManager.isTaskRegisteredAsync(taskName)) {
            await BackgroundTask.registerTaskAsync(taskName, { minimumInterval: 15 });
        }
    } catch {
        // Foreground replay remains available when the OS denies background work.
    }
}
