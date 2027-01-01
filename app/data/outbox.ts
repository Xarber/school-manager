import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { storageQueue, watchOtherTabs } from "./storageTransactions";
import { describeFiles, PendingFile, reclaimFiles, stageFiles, validFiles, validIdentity } from "./submissionFiles";
import { acceptsResource, editMaterial, libraryPaths, materialLink } from "./libraryDelivery";
import { attendanceSubmission, gradeSubmission, validAttendance, validGrade } from "./register";
import type { LocalMedia } from "./chatMedia";
import type { StoredAccount } from "@/utils/accountStorage";

export type Fields = Record<string, unknown>;
export type Change = {
    id: string;
    key: string;
    path: string;
    body: Fields;
    revision: number;
    changedAt: number;
    submission?: true;
    attachments?: PendingFile[];
    issue?: "conflict" | "access" | "invalid";
};

export type SyncSettings = { settings: boolean; planner: boolean; study: boolean };
export type SyncState = { data: SyncSettings; revision: number };

export function enabledFor(change: Change, settings: SyncSettings) {
    if (change.path === "/api/account") return settings.settings === true;
    if (change.path !== "/api/personal") return true;
    if (change.body.category === "study") return settings.study === true;
    return change.body.category === "planner" && settings.planner === true;
}

type Result = { status: number; revision?: number; data?: Fields; accepted?: boolean };
const changes = new Set<() => void>();
const queuePrefix = "schoolmanager.changes.v2:";
const sendQueue = storageQueue("replay");
const active = new Map<string, Promise<void>>();

export function onQueueChange(listener: () => void) {
    changes.add(listener);
    const stop = watchOtherTabs(key => {
        if (key.startsWith(queuePrefix) && !key.endsWith(":files")) listener();
    });
    return () => { stop(); changes.delete(listener); };
}

export function ownerScope(account: StoredAccount) {
    if (!account.active || !account.token || !account.origin) return "";
    const owner = account.userid || (!account.xcenter && account.username);
    if (!owner) return "";
    return [account.origin, account.xcenter ? "xcenter" : "legacy", owner].map(encodeURIComponent).join(":");
}

export function cacheKeyFor(key: string, account: StoredAccount) {
    const owner = ownerScope(account);
    return owner ? key + ":owner:" + owner : key + ":guest";
}

export function queueKey(account: StoredAccount) {
    const owner = ownerScope(account);
    return owner && queuePrefix + owner;
}

// Only versioned updates are replayable. Never retry a booking, invitation,
// new class, or another non-idempotent operation as an ordinary edit.
const editable = new Set([
    "/api/account", "/api/classes", "/api/classes/subjects", "/api/classes/lessons",
    "/api/classes/homework", "/api/classes/comunications", "/api/personal",
]);

// Unlike edits, these do not yet have a revision or a server record ID.
// Only endpoints with a stable, actor-scoped retry key belong here.
const creations = new Set([
    "/api/classes", "/api/classes/subjects", "/api/classes/lessons",
    "/api/classes/homework", "/api/classes/comunications",
]);
const messagePath = "/api/chat/send";
const publicationPath = "/api/chat/publish";
export const replyPath = "/api/classes/comunications/responses/submit";
export const bookingPath = "/api/classes/scheduled/request";
export const calendarPath = "/api/schools/event/submit";

// A new grade or event has no existing ID and can be created more than
// once. An answer or correction gets one pending decision per destination.
const exclusiveSubmissions = new Map([
    [replyPath, "comunicationid"], [bookingPath, "lessonid"], [attendanceSubmission, "date"],
    [gradeSubmission, "gradeid"], [calendarPath, "id"], [editMaterial, "materialid"],
]);

function slotDate(value: unknown) {
    return typeof value === "string" && value.endsWith("Z") && Number.isFinite(Date.parse(value));
}

export function canSubmit(path: string, body: Fields, attachments?: PendingFile[]) {
    if (!body || (attachments !== undefined && !validFiles(attachments))) return false;
    if (libraryPaths.has(path)) return acceptsResource(path, body, attachments);
    if (attachments && path !== publicationPath) return false;
    if (path === attendanceSubmission) return validAttendance(body);
    if (path === gradeSubmission) return validGrade(body);
    if (path === calendarPath) {
        const { schoolId, title, description, date, location, revision, id } = body;
        return typeof schoolId === "string" && /^[a-f0-9]{64}$/.test(schoolId) &&
            typeof title === "string" && !!title.trim() && title.length <= 120 && slotDate(date) &&
            typeof location === "string" && location.length <= 150 &&
            typeof description === "string" && description.length <= 4000 &&
            (id === undefined ? revision === 0 : typeof id === "string" && /^[a-zA-Z0-9_-]{1,120}$/.test(id) &&
                Number.isSafeInteger(revision) && Number(revision) > 0) &&
            Object.keys(body).every(key => ["schoolId", "title", "description", "date", "location", "revision", "id"].includes(key));
    }
    if (path === bookingPath) {
        return typeof body.lessonid === "string" && !!body.lessonid &&
            Number.isSafeInteger(body.lessonRevision) && Number(body.lessonRevision) > 0 &&
            Number.isSafeInteger(body._revision) && Number(body._revision) > 0 &&
            (body.day === null ? slotDate(body.previousDay) : slotDate(body.day)) &&
            (body.previousDay === undefined || slotDate(body.previousDay)) &&
            Object.keys(body).every(key => ["lessonid", "_revision", "lessonRevision", "day", "previousDay"].includes(key));
    }
    if (path === replyPath) {
        if (typeof body.comunicationid !== "string" || !body.comunicationid ||
            !Number.isSafeInteger(body._revision) || Number(body._revision) < 1) return false;
        if (typeof body.state === "boolean") return body.message === undefined;
        return body.state === undefined && typeof body.message === "string" && !!body.message.trim() && body.message.length <= 300;
    }
    if (creations.has(path)) {
        if (body.priorityOnly || body.isScheduled || body.booking || body.material || body.files) return false;
        if (body.audience !== undefined && (!Array.isArray(body.audience) || body.audience.length)) return false;
        return path === "/api/classes" || (typeof body.classid === "string" && !!body.classid);
    }
    if (path !== messagePath && path !== publicationPath) return false;
    if (typeof body.kind !== "string" || !["class", "direct", "classFeed", "school"].includes(body.kind) ||
        typeof body.target !== "string" || !body.target || body.target.length > 512 ||
        typeof body.text !== "string" || body.text.length > 4000 ||
        body.media || body.files || body.attachments || body.descriptions) return false;
    if (body.replyTo !== undefined && (body.kind !== "classFeed" ||
        typeof body.replyTo !== "string" || !/^[0-9a-f]{64}$/i.test(body.replyTo))) return false;
    if (path === messagePath) return !!body.text.trim() && !body.event && !body.type;
    if (body.type === "message") return !!attachments && !body.event;
    if (body.kind !== "school") return false;
    if (body.type === "announcement") return !body.event && (!!attachments || !!body.text.trim());
    const event = body.event as Fields | undefined;
    return body.type === "event" && !!event && typeof event.title === "string" && !!event.title.trim() &&
        typeof event.location === "string" && typeof event.date === "string" && Number.isFinite(Date.parse(event.date));
}

export function submissionPath(change: Change) {
    if (!change.submission || !validIdentity(change.id) || !canSubmit(change.path, change.body, change.attachments)) {
        throw new Error("Invalid submission.");
    }
    return creations.has(change.path) || change.path === materialLink ? change.path + "/add" : change.path;
}

function submissionKey(account: StoredAccount, id: string) {
    // Older tabs replay every matching cache key as an edit. A new
    // record belongs to the same queue, but has no cache entry yet.
    return queueKey(account) + ":submission:" + id;
}

export async function queueSubmission(account: StoredAccount, path: string, body: Fields, id: string, files?: LocalMedia[]) {
    const attachments = files?.length ? describeFiles(files) : undefined;
    if (!canSubmit(path, body, attachments) || !validIdentity(id)) {
        throw new Error("This action requires a connection.");
    }
    const key = submissionKey(account, id);
    const payload = JSON.parse(JSON.stringify(body, stripSecrets));
    try {
        await mutate(account, async items => {
            const previous = items.find(item => item.id === id);
            if (previous) {
                if (previous.key !== key || previous.path !== path || JSON.stringify(previous.body) !== JSON.stringify(payload) ||
                    JSON.stringify(previous.attachments) !== JSON.stringify(attachments)) {
                    throw new Error("This submission changed.");
                }
                return;
            }
            const field = exclusiveSubmissions.get(path);
            if (field && body[field] && items.some(item => item.path === path &&
                item.body.schoolId === body.schoolId && item.body.classid === body.classid &&
                item.body[field] === body[field])) {
                throw new Error("A request is already waiting.");
            }
            if (attachments && files) await stageFiles(queueKey(account), id, files);
            items.push({ key, id, path, body: payload, changedAt: Date.now(), revision: 0, submission: true, attachments });
        });
    } catch (error) {
        if (attachments) await cleanupFiles(account);
        throw error;
    }
}

function cleanupFiles(account: StoredAccount) {
    const owner = queueKey(account);
    if (!owner || !account.xcenter) return;
    return serializeChanges(async () => reclaimFiles(owner, await pendingChanges(account))).catch(() => {
        // Never repeat a confirmed send because cleanup was interrupted.
    });
}

// Order cancellation with respect to delivery, including across web tabs.
// Never report a cancellation when the service already acknowledged it.
export function cancelSubmission(account: StoredAccount, id: string) {
    return sendQueue(async () => {
        await mutate(account, items => {
            const index = items.findIndex(item => item.submission && item.id === id);
            if (index < 0) throw new Error("This submission is no longer pending.");
            items.splice(index, 1);
        });
        await cleanupFiles(account);
    });
}

// A preference draft must not freeze the verified profile or roster.
// Keep relation arrays, provider data and credentials out of updates.
const writable: Record<string, string[]> = {
    "/api/account": ["settings", "completedhomework"],
    "/api/classes": ["name", "notes", "schedule", "standardPeriods"],
    "/api/classes/subjects": ["name", "maxgrade", "gradeType", "teacher", "allowOwnGrades"],
    "/api/classes/lessons": ["title", "description", "date", "time", "room", "isExam", "isScheduled", "audience"],
    "/api/classes/homework": ["title", "description", "points", "dueDate"],
    "/api/classes/comunications": ["title", "content", "date", "time", "urgency", "requiresConfirmation", "confirmationType"],
};

export function updatePayload(path: string, reference: object, value: Fields) {
    const allowed = writable[path];
    if (!allowed) return { ...reference, ...value };
    const fields = Object.fromEntries(allowed.filter(key => key in value).map(key => [key, value[key]]));
    return { ...reference, ...fields };
}

export function overlayDraft(remote: Fields, change: Change) {
    const fields = updatePayload(change.path, {}, change.body);
    return { ...remote, ...fields, _revision: change.revision, _pendingId: change.id };
}

function stripSecrets(key: string, value: unknown) {
    return /^(token|access_token|refresh_token|authorization|password|pushToken|pushTokens|otpbackup|verifier)$/i.test(key)
        ? undefined : value;
}

export async function clearCachedRecords(account: StoredAccount, prefix: string, signOut = false) {
    const scope = ownerScope(account);
    if (!scope) return;
    const retained = new Set((await pendingChanges(account)).map(item => item.key));
    const keys = (await AsyncStorage.getAllKeys()).filter(key => {
        if (!key.startsWith(prefix + ":") || !key.endsWith(":owner:" + scope)) return false;
        // Never clear personal works-in-progress, disabled-sync data, guest
        // records, developer ideas or onboarding state as part of cache cleanup.
        if (key.startsWith(prefix + ":personal:")) return false;
        if (!signOut && (retained.has(key) || key.startsWith(prefix + ":userData:"))) return false;
        return /:(classData|classmateData|subjectData|gradeData|homeworkData|lessonData|lessonScheduleData|comunicationData|materialData|invitation|debugData|userData|register):/.test(key);
    });
    if (keys.length) await AsyncStorage.multiRemove(keys);
}

export async function protectLegacyQueue(key: string) {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return;
    const items = JSON.parse(raw);
    // Previous versions had no trustworthy owner/server binding. Preserve
    // the drafts for recovery without authenticating or replaying them.
    const safe = JSON.stringify(items, stripSecrets);
    if (safe !== raw) await AsyncStorage.setItem(key, safe);
}

export async function pendingChanges(account: StoredAccount): Promise<Change[]> {
    const key = queueKey(account);
    if (!key) return [];
    const items = JSON.parse((await AsyncStorage.getItem(key)) ?? "[]");
    if (!Array.isArray(items)) throw new Error("Cannot read pending changes.");

    // The first preview used the cache suffix even for new submissions.
    // Upgrade only an exact owner and ID match. The next queue transaction
    // saves this form without changing the retry ID or attachment ledger.
    for (const item of items) {
        if (item?.submission === true && typeof item.key === "string" &&
            item.key.startsWith("schoolmanager.submission:") && validIdentity(item.id) &&
            item.key === cacheKeyFor("schoolmanager.submission:" + item.id, account)) {
            item.key = submissionKey(account, item.id);
        }
    }
    return items;
}

// Remote reads and acknowledgments share the same local transaction
// queue. A slower response must not overwrite an edit being saved.
export const serializeChanges = storageQueue("drafts");

function mutate(account: StoredAccount, edit: (items: Change[]) => Promise<void> | void,
    copy?: { key: string; value: Fields }) {
    const key = queueKey(account);
    if (!key || !account.xcenter) return Promise.reject(new Error("Sign in again before syncing."));
    return serializeChanges(async () => {
        const items = await pendingChanges(account);
        await edit(items);
        await AsyncStorage.setItem(key, JSON.stringify(items, stripSecrets));
        // The queue is authoritative. A failed cache write must leave the
        // change recoverable and still notify mounted readers.
        try {
            if (copy) await AsyncStorage.setItem(copy.key, JSON.stringify(copy.value, stripSecrets));
        } finally {
            for (const listener of changes) listener();
        }
    });
}

type EditBase = { pendingId?: string; copy?: Fields };

export function enqueue(account: StoredAccount, key: string, path: string, body: Fields, revision: number, base?: EditBase) {
    if (!editable.has(path) || !key.endsWith(":owner:" + ownerScope(account))
        || !Number.isSafeInteger(revision) || revision < 0) {
        return Promise.reject(new Error("Refresh this item before editing offline."));
    }
    const id = randomUUID();
    const copy = base?.copy && { key, value: { ...base.copy, _pendingId: id } };
    return mutate(account, async items => {
        const index = items.findIndex(item => item.key === key);
        const previous = items[index];
        // The remote revision does not change until delivery. Two tabs
        // editing the same unsent version must also agree on its local ID.
        if (base) {
            if (previous?.id !== base.pendingId) throw new Error("Stale local edit");
            if (!previous) {
                const raw = await AsyncStorage.getItem(key);
                if (raw && JSON.parse(raw)._revision > revision) throw new Error("Stale local edit");
            }
        }
        const change: Change = {
            key, id, path, body, changedAt: Date.now(),
            revision: previous?.revision ?? revision, issue: previous?.issue,
        };
        if (previous) items[index] = change;
        else items.push(change);
    }, copy).then(() => id);
}

export function resolveChange(account: StoredAccount, id: string, remote: Fields, keepLocal: boolean) {
    return mutate(account, async items => {
        const index = items.findIndex(item => item.id === id);
        const current = items[index];
        if (!current || current.submission) throw new Error("This edit has changed. Review it again.");
        if (!keepLocal) {
            if (Number.isSafeInteger(remote._revision)) await AsyncStorage.setItem(current.key, JSON.stringify(remote, stripSecrets));
            else await AsyncStorage.removeItem(current.key);
            items.splice(index, 1);
            return;
        }
        if (current.issue !== "conflict" || !Number.isSafeInteger(remote._revision)) {
            throw new Error("This change cannot be retried.");
        }
        items[index] = { ...current, id: randomUUID(), revision: Number(remote._revision), issue: undefined };
    });
}

type SyncOptions = {
    current: () => Promise<StoredAccount>;
    send: (edit: Change, token: string, owner: string) => Promise<Result>;
    applied?: (key: string, edit: Change) => void;
    settings?: SyncSettings;
};

async function replay(account: StoredAccount, options: SyncOptions) {
    const stillCurrent = async () => {
        const live = await options.current();
        return queueKey(live) === queueKey(account) && live.token === account.token;
    };
    for (const edit of await pendingChanges(account)) {
        if (options.settings && !enabledFor(edit, options.settings)) continue;
        if (edit.issue || typeof edit.key !== "string") continue;
        if (edit.submission) {
            if (!validIdentity(edit.id) || edit.key !== submissionKey(account, edit.id) ||
                !canSubmit(edit.path, edit.body, edit.attachments)) continue;
        } else if (edit.attachments || !editable.has(edit.path) ||
            !edit.key.endsWith(":owner:" + ownerScope(account))) continue;
        if (!await stillCurrent()) return;
        const result = await options.send(edit, account.token, queueKey(account));
        if (!await stillCurrent() || [0, 401, 408, 429].includes(result.status) || result.status >= 500) return;

        // Sync can be paused on another device after reading the switches.
        // Keep private drafts intact if the service declines the upload.
        if (result.status === 403 && ["/api/personal", "/api/account"].includes(edit.path)) continue;
        let applied = false;
        await mutate(account, async items => {
            const index = items.findIndex(item => item.key === edit.key);
            const current = items[index];
            if (!current) return;
            if (edit.submission && result.status >= 200 && result.status < 300) {
                if (result.accepted && current.id === edit.id) {
                    items.splice(index, 1);
                    applied = true;
                }
            } else if (result.status >= 200 && result.status < 300 && Number.isSafeInteger(result.revision)) {
                if (current.id !== edit.id) {
                    // A newer change landed while the upload was in flight.
                    current.revision = Number(result.revision);
                    return;
                }
                // Private edits are complete snapshots held only in this queue.
                // Replaying an older service's bare receipt needs the submitted
                // body. Merging with the previous entry revives cleared fields.
                const saved = edit.path === "/api/personal" ? result.data ?? edit.body : {
                    ...JSON.parse((await AsyncStorage.getItem(edit.key)) ?? "{}"),
                    ...updatePayload(edit.path, {}, edit.body),
                    ...result.data,
                };
                await AsyncStorage.setItem(edit.key, JSON.stringify({
                    ...saved, _revision: result.revision, _pendingId: undefined,
                }, stripSecrets));
                items.splice(index, 1);
                applied = true;
            } else if (current.id === edit.id) {
                if ([403, 404].includes(result.status)) {
                    current.issue = "access";
                    await AsyncStorage.removeItem(edit.key);
                } else {
                    current.issue = [409, 412].includes(result.status) ? "conflict" : "invalid";
                }
            }
        });
        if (applied) options.applied?.(edit.key, edit);
    }
}

export function flush(account: StoredAccount, options: SyncOptions) {
    const key = queueKey(account);
    if (!key || !account.xcenter) return Promise.resolve();
    const previous = active.get(key);
    if (previous) return previous;
    // Concurrent tabs may have the same cookie. Reread the durable queue
    // once the prior upload finishes, without blocking edits while offline.
    const running = sendQueue(() => replay(account, options).finally(() => cleanupFiles(account)))
        .finally(() => active.delete(key));
    active.set(key, running);
    return running;
}
