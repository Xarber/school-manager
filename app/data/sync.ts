import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { AppState, Platform } from "react-native";
import { activeTheme } from "@/constants/appearance";
import { apiFetch } from "@/utils/apiFetch";
import { readAccount, watchAccount } from "@/utils/accountStorage";
import { restoreServer } from "./serverProfiles";
import { dbpaths } from "./db";
import { devMode } from "./devMode";
import { Change, clearCachedRecords, flush, pendingChanges, protectLegacyQueue, SyncState } from "./outbox";

const taskName = "db-sync-task";
const prefix = devMode ? "@app:dev" : "@app";
const current = () => readAccount(prefix + ":accountData");
const listeners = new Set<(key?: string) => void>();

export function watchRefresh(listener: (key?: string) => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function refreshData(key?: string) {
    for (const listener of listeners) listener(key);
}

export async function sendChange(edit: Change, token: string) {
    let body = edit.body;
    // A queued edit from an older client can still carry a managed palette.
    // Send the other preferences without trying to assign an appearance.
    if (edit.path === "/api/account" && body.settings && typeof body.settings === "object" && "theme" in body.settings) {
        body = { ...body, settings: { ...body.settings, theme: activeTheme(body.settings.theme) } };
    }
    const response = await apiFetch(dbpaths.use + edit.path + "/update", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ ...body, _revision: edit.revision, _mutation: edit.id }),
    });
    const result = await response.json().catch(() => ({}));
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
    await flush(account, { current, settings: options?.data, send: sendChange, applied: refresh ? undefined : refreshData });
    if (refresh && (await current()).token === account.token) refreshData();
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
        if (online && AppState.currentState === "active") void syncNow(false).catch(() => {});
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
