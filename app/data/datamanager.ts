import { activeTheme, type Preference, type SavedTheme, type ThemeGrant } from "@/constants/appearance";
import { cacheKeyFor, canSubmit, enqueue, ownerScope, pendingChanges, queueSubmission, type Fields, overlayDraft, serializeChanges, updatePayload } from "./outbox";
import { refreshData, syncNow, watchLiveWork, watchRefresh } from "./sync";
import { readLinkedRecord } from "./recordReads";
import { randomUUID } from "expo-crypto";
import { apiFetch } from "@/utils/apiFetch";
import { changeLocalClass, createLocalClassItem, isLocalClassKey, localClassId, saveLocalRecord, watchLocalClass } from "@/data/localClass";
import { accountVersion, readAccount, StoredAccount, watchAccount, writeAccount } from "@/utils/accountStorage";
import { useNetworkContext } from '@/constants/NetworkContext';
import i18n from '@/constants/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from "expo-constants";
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { devMode } from './devMode';

export const env = Constants.executionEnvironment;
export const isProductionBinary = env === "standalone"; // release build created with/without EAS Build
export const isStoreClient = env === "storeClient";     // Expo Go OR a dev build using expo-dev-client

// Expo Go specific: expoVersion is the Expo Go version string when running in Expo Go
export const isExpoGo = (isStoreClient && !!Constants.expoVersion) || Constants.appOwnership === 'expo';
export const isDevClient = isStoreClient && !Constants.expoVersion;

export const isWeb = Platform.OS === "web";

const defaultIndexData = {
    accountId: "" as string,
    debugId: "" as string,
    userInfoId: "" as string,
    userDataId: "" as string,
};
export type IndexData = typeof defaultIndexData;

const defaultAccountData = {
    _id: "" as string,
    userid: "" as string,
    userData: "" as string | UserData, // _id rel
    userDebug: "" as string | DebugData, // _id rel
    token: "" as string,
    xcenter: false as boolean,
    persistent: false as boolean,
    origin: "" as string,
    pushToken: null as string | null,
    locked: false as boolean,
    active: false as boolean,
    addedAt: "" as string,
    editedAt: 0 as number
};
export type AccountData = typeof defaultAccountData;

const defaultDebugData = {
    _id: "" as string,
    userid: "" as string,
    firstLaunch: false as boolean,
    firstLaunchDate: "" as string,
    lastLaunchDate: "" as string,
    launchCount: 0 as number,
    appVersion: "" as string,
    errorLogs: [] as string[],
    performanceMetrics: [] as any[],
    addedAt: "" as string,
    editedAt: 0 as number
};
export type DebugData = typeof defaultDebugData;

const defaultUserInfo = {
    _id: "" as string,
    userid: "" as string,
    name: '' as string,
    surname: '' as string,
    parentemail: [] as string[],
    email: '' as string,
    username: '' as string,
    role: 'student' as 'student' | 'teacher' | 'admin',
    addedAt: '' as string,
    editedAt: 0 as number
};
export type UserInfo = typeof defaultUserInfo;

const defaultUserSettings = {
    theme: 'system' as Preference,
    accent: '' as string,
    tintBackground: false as boolean,
    savedThemes: [] as SavedTheme[],
    notifications: false as boolean,
    language: 'system' as string,
    activeClassId: '' as string,
    appLock: false as boolean,
    appLockPersist: false as boolean,
    calendarSync: {
        enabled: false as boolean,
        homework: false as boolean,
        schedule: false as boolean,
        comunications: false as boolean,
        exams: false as boolean,
    },
};
export type UserSettings = typeof defaultUserSettings;

const defaultUserData = {
    _id: "" as string,
    userid: "" as string,
    name: "User" as string,
    birthday: "" as string,
    userInfo: defaultUserInfo as string | UserInfo, // _id rel
    settings: defaultUserSettings as UserSettings,
    classes: [] as string[] | ClassData[], // _id rel
    grades: [] as string[] | GradeData[], // _id rel
    completedhomework: [] as string[] | HomeworkData[], // _id rel
    pushtokens: [] as string[],
    addedAt: "" as string,
    editedAt: 0 as number
};
export type UserData = typeof defaultUserData & {
    _revision?: number;
    themeGrant?: ThemeGrant | null;
    pendingThemeExit?: string;
};

const defaultClassData = {
    _id: "" as string,
    name: '' as string,
    teachers: [] as string[] | UserInfo[], // _id rel
    students: [] as string[] | UserInfo[], // _id rel
    schedule: [] as WeekSchedule[],
    comunications: [] as string[] | ComunicationData[], // _id rel
    material: [] as string[] | MaterialData[], // _id rel
    files: [] as string[] | FileData[], // _id rel
    homework: [] as string[] | HomeworkData[], // _id rel
    lessons: [] as string[] | LessonData[], // _id rel
    subjects: [] as string[] | SubjectData[], // _id rel
    notes: [] as string[],
    addedAt: '' as string,
    editedAt: 0 as number
};
export type ClassData = typeof defaultClassData & {
    _revision?: number;
    standardPeriods?: StandardPeriod[];
};

const defaultScheduleHour = {
    subjects: [] as string[] | SubjectData[], // _id rel
    startTime: '' as string,
    endTime: '' as string
};
export type ScheduleHour = typeof defaultScheduleHour;

const defaultWeekSchedule = {
    day: 1 as 1 | 2 | 3 | 4 | 5 | 6 | 0,
    hours: [] as ScheduleHour[],
    addedAt: '' as string,
    editedAt: 0 as number
};
export type WeekSchedule = typeof defaultWeekSchedule;
export type StandardPeriod = Pick<ScheduleHour, "startTime" | "endTime"> & { days: WeekSchedule["day"][] };

const defaultSubjectData = {
    _id: "" as string,
    name: '' as string,
    teacher: [] as string[] | UserInfo[], // _id rel
    maxgrade: 100 as number,
    gradeType: 'percentage' as 'letter' | 'percentage' | 'points',
    allowOwnGrades: false as boolean,
    homework: [] as string[] | HomeworkData[], // _id rel
    lessons: [] as string[] | LessonData[], // _id rel
    material: [] as string[] | MaterialData[], // _id rel
    addedAt: '' as string,
    editedAt: 0 as number
};
export type SubjectData = typeof defaultSubjectData & { _revision?: number };

const defaultGradeData = {
    _id: "" as string,
    class: "" as string | ClassData, // _id rel
    subject: "" as string | SubjectData, // _id rel
    homework: undefined as string | HomeworkData | undefined, // _id rel
    exam: undefined as string | LessonData | undefined, // _id rel
    user: "" as string | UserInfo, // _id rel
    title: '' as string,
    description: '' as string,
    type: 'other' as 'oral' | 'written' | 'other',
    grade: 0 as number,
    gradeTitle: undefined as string | undefined,
    addedAt: '' as string,
    editedAt: 0 as number
};
export type GradeData = typeof defaultGradeData;

const defaultMaterialData = {
    _id: "" as string,
    title: '' as string,
    description: '' as string,
    type: 'file' as 'file' | 'link',
    url: '' as string,
    downloadName: undefined as string | undefined,
    addedAt: '' as string,
    editedAt: 0 as number
};
export type MaterialData = typeof defaultMaterialData;

const defaultHomeworkData = {
    _id: "" as string,
    title: '' as string,
    description: '' as string,
    points: 0 as number | undefined,
    material: [] as string[] | MaterialData[], // _id rel
    dueDate: '' as string,
    completed: undefined as boolean | undefined,
    addedAt: '' as string,
    editedAt: 0 as number
};
export type HomeworkData = typeof defaultHomeworkData & {
    priorityOnly?: boolean; hidden?: boolean; audience?: string[]; _revision?: number;
};

const defaultLessonData = {
    _id: "" as string,
    title: '' as string,
    description: '' as string,
    date: '' as string,
    time: '' as string,
    teacher: "" as string | UserInfo, // _id rel
    room: '' as string | undefined,
    material: [] as string[] | MaterialData[], // _id rel
    scheduled: false as boolean,
    schedule: undefined as string | LessonScheduleData | undefined, // _id rel
    isExam: false as boolean,
    audience: undefined as string[] | undefined,
    addedAt: '' as string,
    editedAt: 0 as number
};
export type LessonData = typeof defaultLessonData & { priorityOnly?: boolean; hidden?: boolean; _revision?: number };

export type LessonScheduleDateData = {
    day: Date;
    students: string[] | UserInfo[] | (1 | string)[];
    availability: number;
    addedAt: string;
    editedAt: number;
};

const defaultLessonScheduleData = {
    _id: "" as string,
    dates: [] as LessonScheduleDateData[],
    lock: false as boolean,
    exclude: [] as string[] | UserInfo[], // _id rel
    addedAt: '' as string,
    editedAt: 0 as number
};
export type LessonScheduleData = typeof defaultLessonScheduleData;

const defaultComunicationResponseData = {
    _id: "" as string,
    user: "" as string | UserInfo, // _id rel
    state: false as boolean,
    message: '' as string,
    material: [] as string[] | MaterialData[], // _id rel
    addedAt: '' as string,
    editedAt: 0 as number
};
export type ComunicationResponse = typeof defaultComunicationResponseData & { previousVersion?: boolean };

const defaultComunicationData = {
    _id: "" as string,
    title: '' as string,
    content: '' as string,
    date: undefined as string | undefined,
    time: undefined as string | undefined,
    urgency: 'low' as 'low' | 'medium' | 'high',
    requiresConfirmation: false as boolean,
    confirmationType: 'accept' as 'accept' | 'message',
    responses: [] as string[] | ComunicationResponse[], // _id rel
    material: [] as string[] | MaterialData[], // _id rel
    sender: "" as string | UserInfo, // _id rel
    addedAt: '' as string,
    editedAt: 0 as number
};
export type ComunicationData = typeof defaultComunicationData & { _revision?: number };

const defaultSchoolData = {
    _id: "" as string,
    name: '' as string,
    address: '' as string,
    city: '' as string,
    country: '' as string,
    website: '' as string | undefined,
    istitutionalEmailDomain: '' as string,

    facebook: '' as string | undefined,
    instagram: '' as string | undefined,
    linkedin: '' as string | undefined,
    twitter: '' as string | undefined,
    youtube: '' as string | undefined,
    about: '' as string | undefined,
    banner: '' as string | undefined,

    comunications: [] as string[] | ComunicationData[], // _id rel
    material: [] as string[] | MaterialData[], // _id rel
    files: [] as string[] | FileData[], // _id rel
    classes: [] as string[] | ClassData[], // _id rel
    students: [] as string[] | UserInfo[], // _id rel
    teachers: [] as string[] | UserInfo[], // _id rel
    admins: [] as string[] | UserInfo[], // _id rel

    addedAt: '' as string,
    editedAt: 0 as number
};
export type SchoolData = typeof defaultSchoolData;

export type InvitationData = {
    _id: string;
    author: string | UserInfo;
    targetid: string | ClassData | SchoolData;
    for: "class" | "school";
    joinAs: "student" | "teacher";
    maxUsage: number;
    used: number;
    addedAt: string;
};

const defaultReadInvitationData = {
    _id: "" as string,
    for: "class" as "class" | "school",
    name: '' as string,
    notes: [] as string[],
    teachers: [] as UserInfo[],
    students: 0 as number,
    author: {
        name: '' as string,
        surname: '' as string
    }
}
export type ReadInvitationData = typeof defaultReadInvitationData;

const defaultFileData = {
    _id: "" as string,
    name: "" as string,
    mimetype: "" as string,
    size: 0 as number,
    author: "" as string | UserInfo, // _id rel
    addedAt: "" as string,
    editedAt: 0 as number
}
export type FileData = typeof defaultFileData;

export type PasskeyData = {
    _id: string;
    account_id: string | AccountData;
    parent: boolean;
    credentialId: string;
    publicKey: string;
    counter: number;
    transports: string[];
    deviceType: string;
    backedUp: boolean;
    aaguid: string;
    webauthnUserId: string;
    name: string;
    lastUsedAt: string | null;
    createdAt: string;
    updatedAt: string;
};

export type PasskeyChallengeData = {
    _id: string;
    challengeId: string;
    challenge: string;
    type: "registration" | "authentication";
    account_id: string | AccountData | null;
    parent: boolean;
    webauthnUserId: string | null;
    exchange_id: string | PasskeyExchangeData | null;
    expiresAt: string;
    createdAt: string;
    updatedAt: string;
};

export type PasskeyExchangeData = {
    _id: string;
    codeHash: string;
    action: "add" | "login";
    purpose: "browser" | "app";
    account_id: string | AccountData | null;
    parent: boolean;
    callbackUrl: string | null;
    codeChallenge: string;
    pendingPasskey: PasskeyData | null;
    consumedAt: string | null;
    expiresAt: string;
    createdAt: string;
    updatedAt: string;
};

export type VerificationData = {
    _id: string;
    email: string;
    code: string;
    createdAt: string;
};

export type SessionData = {
    _id: string;
    account_id: string | AccountData;
    tokenId: string;
    deviceName: string;
    userAgent: string | undefined;
    appVersion: string | undefined;
    createdAt: string;
    lastUsedAt: string;
    expiresAt: string;
    revokedAt: string | null;
    revokedReason: string | undefined;
};

function scopedCacheKey(key: string | null, db: string | null, account: StoredAccount) {
    if (!key || !db || isLocalClassKey(key)) return key;
    if (account.active && !ownerScope(account)) return null;
    return cacheKeyFor(key, account);
}

async function post(path: string, token: string, body: object, signal?: AbortSignal) {
    const response = await apiFetch(path, {
        method: "POST",
        signal,
        headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
            "Accept-Language": i18n.locale,
        },
        body: JSON.stringify(body),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) {
        throw Object.assign(new Error(result.error || response.statusText || "Request failed"), { status: response.status });
    }
    return result;
}

export function useAppDataSync(dbkey: string | null, appkey: string | null, defaultValue: any, body: object = {}, linkedOwner?: string) {
    const version = accountVersion();
    const [state, setState] = useState({ key: appkey, value: defaultValue, onlineOnly: false });
    const data = state.key === appkey ? state.value : defaultValue;
    const setData = (value: any, onlineOnly = false) => setState({ key: appkey, value, onlineOnly });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const network = useNetworkContext();
    const generation = useRef(0);
    const request = useRef<AbortController | null>(null);
    const accountKey = DataManager.accountData.app;
    const isAccount = appkey === accountKey;
    const isProfile = appkey === DataManager.userData.app;
    const local = isLocalClassKey(appkey);
    const identity = useRef<string | null>(null);
    const cachedKey = useRef<string | null>(null);

    const begin = () => {
        generation.current++;
        request.current?.abort();
        request.current = null;
        return generation.current;
    };

    const read = async (run: number, live: boolean, signal?: AbortSignal) => {
        let cached: string | null = null;
        let key: string | null = null;
        const show = (value: any, onlineOnly = false) => {
            if (isProfile && value?.settings) {
                const settings = { ...value.settings, theme: activeTheme(value.settings.theme) };
                // A paused or pending preferences sync must not re-select
                // a class the user just deleted or left.
                if (Array.isArray(value.classes) && settings.activeClassId !== localClassId) {
                    const ids = value.classes.map((item: string | ClassData) => typeof item === "string" ? item : item._id);
                    if (!ids.includes(settings.activeClassId)) settings.activeClassId = ids[0] || "";
                }
                value = { ...value, settings };
            }
            if (generation.current === run) setData(value, onlineOnly);
            return value;
        };
        // A crash between saving the queue and updating a downloaded copy
        // must not hide that edit when reopening the app offline.
        let owner: StoredAccount | undefined;
        const restore = async (raw: string) => {
            const value = JSON.parse(raw);
            if (isProfile && !owner?.xcenter) delete value.themeGrant;
            if (local || !key || !owner?.xcenter) return show(value);
            const pending = (await pendingChanges(owner)).find(edit => edit.key === key);
            if (pending?.issue === "access") return show({ ...defaultValue, _loaded: false });
            return show(pending ? overlayDraft(value, pending) : value);
        };
        try {
            const account = await readAccount(accountKey);
            owner = account;
            if (generation.current !== run) return;
            // The account notification can precede the parent's render. Never
            // ask the next account to resolve the previous class's links.
            if (linkedOwner !== undefined && ownerScope(account) !== linkedOwner) {
                return show({ ...defaultValue, _loaded: false });
            }
            identity.current = account.token;
            setError(null);
            if (isAccount) return show({ ...defaultValue, ...account });
            key = scopedCacheKey(appkey, dbkey, account);
            cachedKey.current = key;
            cached = key && !live ? await AsyncStorage.getItem(key) : null;
            // A direct link can open the local class before Profile has mounted.
            if (!cached && local && key === DataManager.classData.app + ":" + localClassId) {
                await prepareOfflineData({ userInfo: defaultUserInfo, keys: DataManager.classData });
                cached = await AsyncStorage.getItem(key);
            }
            if (!cached && !account.active && (appkey === DataManager.userData.app || appkey === DataManager.debugData.app)) {
                const older = await AsyncStorage.getItem(appkey);
                const candidate = older && JSON.parse(older);
                if (candidate && !candidate._id && !candidate.userid && !candidate.classes?.length) cached = older;
            }
            if (generation.current !== run) return;
            if (dbkey && account.token && network.serverPath && account.origin === network.serverPath && !local) {
                const summary = dbkey === DataManager.comunicationData.db;
                const stored = await post(network.serverPath + dbkey + "/get", account.token,
                    summary ? { ...body, summary: true } : body, signal);
                if (summary && stored.data) stored.data = { ...stored.data, responses: [] };
                if (generation.current !== run) return;
                // A restricted lesson or class roster must be authorized again
                // on the next launch. Drop any earlier public copy as well.
                if (stored.onlineOnly) {
                    cached = null;
                    if (key) await AsyncStorage.removeItem(key);
                    return show(stored.data, true);
                }
                // Leaving Red works even while offline or with preference sync
                // paused. Retry only the original grant, scoped to this account.
                let localUser: UserData | undefined;
                if (isProfile && cached) {
                    try { localUser = JSON.parse(cached); } catch { /* A fresh profile can repair an invalid cache. */ }
                }
                if (account.xcenter && localUser?.pendingThemeExit) {
                    const pendingExit = localUser.pendingThemeExit;
                    if (stored.data?.themeGrant?.name === "redgradient"
                        && pendingExit === stored.data.themeGrant.id) {
                        stored.data.themeGrant = null;
                        try {
                            await post(network.serverPath + "/api/account/theme/leave", account.token, { id: pendingExit });
                        } catch {
                            stored.data.pendingThemeExit = pendingExit;
                        }
                        // watchAccount starts a fresh generation before React
                        // re-renders. Compare with this load, not the last render.
                        if (generation.current !== run) return;
                    }
                }
                // Keep the network wait outside the lock. A draft or a
                // receipt can arrive in a different tab during the request.
                const target = key;
                return await serializeChanges(async () => {
                    if (generation.current !== run) return;
                    const pending = target && account.xcenter && (await pendingChanges(account)).find(edit => edit.key === target);
                    if (generation.current !== run) return;
                    if (pending && pending.issue !== "access") {
                        const next = overlayDraft(stored.data, pending);
                        await AsyncStorage.setItem(pending.key, JSON.stringify(next));
                        return show(next);
                    }
                    if (stored.data?.syncOptions?.settings === false && localUser?.settings) {
                        stored.data._revision = localUser._revision ?? stored.data._revision;
                        stored.data.settings = localUser.settings;
                        stored.data.completedhomework = localUser.completedhomework ?? stored.data.completedhomework;
                    }
                    if (target && stored.data !== undefined) {
                        const latest = await AsyncStorage.getItem(target);
                        if (generation.current !== run) return;
                        if (latest && latest !== cached) {
                            let saved;
                            try { saved = JSON.parse(latest); } catch { /* Refresh the damaged copy. */ }
                            if (saved?._revision > stored.data?._revision) {
                                // Only carry editable fields forward. Current
                                // roles, membership and grants come from the API.
                                stored.data = { ...stored.data, ...updatePayload(dbkey, {}, saved), _revision: saved._revision };
                            }
                        }
                        await AsyncStorage.setItem(target, JSON.stringify(stored.data));
                    }
                    return show(stored.data);
                });
            }
            if (!cached && !account.active && appkey === DataManager.userData.app) {
                await prepareOfflineData({ userInfo: defaultUserInfo, keys: DataManager.classData });
                return show({ ...defaultUserData, settings: { ...defaultUserSettings, activeClassId: localClassId } });
            }
            if (live) return show({ ...defaultValue, _loaded: false }, true);
            if (cached) return await restore(cached);
            return show({ ...defaultValue, _loaded: false });
        } catch (cause) {
            if (generation.current !== run) return;
            setError(cause instanceof Error ? cause.message : "Load failed");
            const status = (cause as { status?: number }).status;
            const denied = status === 401 || status === 403 || status === 404;
            if (key && (live || denied)) await AsyncStorage.removeItem(key).catch(() => {});
            if (generation.current !== run) return;
            if (live) {
                // A failed check hides the row immediately. Retry transient
                // failures, but reconcile revoked references with the parent.
                if (denied && status !== 401) {
                    if (data.subjectid) refreshData(DataManager.subjectData.app + ":" + data.subjectid);
                    else if (data.classid) refreshData(DataManager.classData.app + ":" + data.classid);
                }
                return show({ ...defaultValue, _loaded: false }, !denied);
            }
            if ((!status || status >= 500) && cached) {
                try { return await restore(cached); } catch { /* Leave corrupt data recoverable. */ }
            }
            return show({ ...defaultValue, _loaded: false });
        } finally {
            if (generation.current === run) {
                request.current = null;
                setLoading(false);
            }
        }
    };

    const load = async (quiet = false) => {
        const run = begin();
        if (quiet !== true) setLoading(true);
        const live = state.key === appkey && state.onlineOnly;
        if (local || !network.serverPath || linkedOwner === undefined) return read(run, live);

        const controller = new AbortController();
        request.current = controller;
        if (live) return read(run, true, controller.signal);
        return readLinkedRecord(controller.signal, () => read(run, false, controller.signal));
    };

    const save = async (newValue: any): Promise<any> => {
        if (!local && version !== accountVersion()) return null;
        const run = begin();
        try {
            const account = await readAccount(accountKey);
            const key = scopedCacheKey(appkey, dbkey, account);
            if (!local && (version !== accountVersion() || (!isAccount && identity.current !== account.token))) return null;
            if (account.token && !local && !isAccount && network.serverPath && network.serverPath !== account.origin) return null;
            let next: Fields = { ...newValue, editedAt: Date.now(), _loaded: true };
            if (isAccount) {
                const saved = await writeAccount(accountKey, next as StoredAccount, account.token);
                if (!saved) throw new Error("Account changed.");
                return readAccount(accountKey);

            } else if (dbkey && account.token && !local) {
                const payload = account.xcenter ? updatePayload(dbkey, body, next) : { ...body, ...next };
                if (account.xcenter && key && !state.onlineOnly && Number.isSafeInteger(data?._revision)) {
                    // Persist first, including on a connected device. The same mutation
                    // identifier survives lost responses and process restarts.
                    const pendingId = await enqueue(account, key, dbkey, payload, data._revision, {
                        pendingId: data._pendingId, copy: next,
                    });
                    next = { ...next, _pendingId: pendingId };
                    if (network.serverPath && !(dbkey === "/api/account" && data.syncOptions?.settings === false)) {
                        await syncNow(false).catch(() => {});
                        const saved = await AsyncStorage.getItem(key);
                        if (saved) next = JSON.parse(saved);
                        const queued = (await pendingChanges(account)).find(edit => edit.key === key);
                        if (queued?.issue) throw new Error("Review unsynced changes in Manage account & data.");
                    }
                } else {
                    if (!network.serverPath) throw new Error("Connect to School Manager to finish this change.");
                    const result = await post(network.serverPath + dbkey + "/update", account.token,
                        { ...payload, ...(state.onlineOnly && { _revision: data._revision }), _mutation: randomUUID() });
                    if (generation.current !== run || version !== accountVersion()) return null;
                    if (result.data && !Array.isArray(result.data)) next = { ...next, ...result.data };
                    if (Number.isSafeInteger(result.revision)) next._revision = result.revision;
                    if (key && !state.onlineOnly) await AsyncStorage.setItem(key, JSON.stringify(next));
                }
            } else if (local && key) {
                const saved = await saveLocalRecord(key, next, newValue.editedAt ?? data.editedAt);
                if (!saved) throw new Error("Offline data changed. Reopen this record.");
                next = saved;
            } else if (key) {
                await AsyncStorage.setItem(key, JSON.stringify(next));
            }
            if (generation.current === run) {
                setError(null);
                setData(next, state.onlineOnly);
            }
            return next;
        } catch (cause) {
            if (generation.current === run) setError(cause instanceof Error ? cause.message : "Save failed");
            return null;
        } finally {
            if (generation.current === run) setLoading(false);
        }
    };

    const remove = async () => {
        const account = await readAccount(accountKey);
        const key = scopedCacheKey(appkey, dbkey, account);
        if (!local && version !== accountVersion()) return false;
        begin();
        if (isAccount) return writeAccount(accountKey, { active: false, token: "" }, account.token);
        if (key) await AsyncStorage.removeItem(key);
        setLoading(false);
        setData(defaultValue);
        return true;
    };

    const reload = useEffectEvent(load);
    useEffect(() => {
        if (local || !network.serverPath || !state.onlineOnly || state.key !== appkey) return;
        return watchLiveWork(() => reload(true));
    }, [appkey, local, network.serverPath, state.key, state.onlineOnly]);
    const invalidate = useEffectEvent(begin);
    const removed = useEffectEvent(() => {
        begin();
        setError(null);
        setLoading(false);
        setData({ ...defaultValue, _loaded: false });
    });
    const online = useRef(Boolean(network.serverPath));
    useEffect(() => {
        // On disconnect, invalidate live-only records and in-flight reads.
        // Reconnecting is handled by the sync worker after pending edits.
        const connected = Boolean(network.serverPath);
        if (online.current && !connected && dbkey && !local) void reload(true);
        online.current = connected;
    }, [network.serverPath, dbkey, local]);
    const serialized = JSON.stringify(body);
    useEffect(() => {
        let active = true;
        // A tab can be replaced before its first read starts. Avoid
        // starting a request for a discarded mount or running it twice.
        queueMicrotask(() => { if (active) void reload(); });
        const accountChanged = watchAccount(() => {
            if (!local) {
                if (!isAccount) setData(defaultValue);
                void reload();
            }
        });
        const refreshed = watchRefresh((key, action) => {
            if (!dbkey) return;
            if (action === "removed") {
                if (!local && key && key === cachedKey.current) removed();
            } else if (key === appkey || (!local && (!key || key === cachedKey.current))) {
                void reload(true);
            }
        });
        const changed = local ? watchLocalClass(key => {
            if (key === appkey) void reload(true);
        }) : undefined;
        return () => {
            active = false;
            invalidate();
            accountChanged();
            refreshed();
            changed?.();
        };
        // Caller literals are intentionally compared by their serialized values.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [appkey, dbkey, local, serialized]);

    return { data, loading: loading || state.key !== appkey, error, load, save, remove, clear: remove };
}

type LoaderProps = {
    id: string;
    owner: string;
    keys: { db: string; app: string; default: unknown };
    body: object;
    onLoad: (id: string, entry: any) => void;
    onUnavailable?: (id: string, entry: null) => void;
};

export function DataLoader({ id, owner, keys, body, onLoad, onUnavailable }: LoaderProps) {
    const item = useAppDataSync(keys.db, keys.app + ":" + id, keys.default, body, owner);
    const publish = useEffectEvent(() => {
        if (item.data?._loaded === false || !item.data) onUnavailable?.(id, null);
        else onLoad(id, { data: item.data, save: item.save, reload: item.load });
    });
    useEffect(() => {
        if (!item.loading) publish();
    }, [item.loading, item.data, id]);
    return null;
}

export function useDBitem(dbkey: string, defaultData: object, body: object = {}) {
    const version = accountVersion();
    const pending = useRef(false);
    const submission = useRef<{ key: string; id: string } | null>(null);
    const [queued, setQueued] = useState(false);
    const [data, setData] = useState<any>(defaultData);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const network = useNetworkContext();

    const update = async (operation: "create" | "delete", input: object) => {
        if (pending.current || queued || version !== accountVersion()) return null;
        pending.current = true;
        setLoading(true);
        setError(null);
        try {
            const payload: Fields = { ...body, ...input };
            if (payload.classid === localClassId && operation === "create") {
                const kind = dbkey === DataManager.subjectData.db ? "subject"
                    : dbkey === DataManager.lessonData.db ? "lesson"
                    : dbkey === DataManager.homeworkData.db ? "homework" : undefined;
                if (!kind) throw new Error(i18n.t("components.saveFailed"));
                const id = await createLocalClassItem(kind, payload, DataManager);
                setData(id);
                return id;
            }
            const account = await readAccount(DataManager.accountData.app);
            if (version !== accountVersion() || !account.token || !account.origin ||
                (network.serverPath && account.origin !== network.serverPath)) {
                throw new Error(i18n.t("components.saveFailed"));
            }
            // A lost response uses the exact same ID on the next attempt.
            // Queue only shared creations which can safely be retried.
            if (account.xcenter && operation === "create") {
                const key = JSON.stringify([ownerScope(account), dbkey, payload]);
                if (submission.current?.key !== key) submission.current = { key, id: randomUUID() };
                payload._mutation = submission.current.id;
            }
            const deliver = async () => {
                if (!network.serverPath) throw new TypeError("Offline");
                return post(network.serverPath + dbkey + DataManager.db[operation], account.token, payload);
            };
            const result = await deliver().catch(async cause => {
                const temporary = cause instanceof TypeError || [408, 429, 502, 503, 504].includes(cause?.status);
                if (!temporary || operation !== "create" || !account.xcenter || !submission.current ||
                    !canSubmit(dbkey, payload) || version !== accountVersion()) throw cause;
                await queueSubmission(account, dbkey, payload, submission.current.id);
                if (version === accountVersion()) setQueued(true);
                return null;
            });
            if (!result) return null;
            if (version !== accountVersion()) return null;
            submission.current = null;
            setData(operation === "delete" ? defaultData : result.data);
            if (dbkey === DataManager.classData.db) refreshData(DataManager.userData.app);
            if (payload.classid) refreshData(DataManager.classData.app + ":" + payload.classid);
            if (payload.subjectid) refreshData(DataManager.subjectData.app + ":" + payload.subjectid);
            return operation === "delete" ? true : result.data;
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : i18n.t("components.saveFailed"));
            return null;
        } finally {
            pending.current = false;
            setLoading(false);
        }
    };

    return { data, loading, error, queued, create: (input: object) => update("create", input), remove: () => update("delete", { _id: data._id }) };
}

export async function prepareOfflineData({ keys }: {
    userInfo: UserInfo;
    keys: { db: string; app: string; default: object; offline: string };
}) {
    if (!keys.app) return;
    const key = keys.app + ":" + keys.offline;
    await changeLocalClass(async () => {
        // A second tab may have created its first subject while we waited.
        if (await AsyncStorage.getItem(key)) return;
        const initial = keys.app === DataManager.classData.app ? {
            ...keys.default,
            _id: localClassId,
            name: i18n.t("profile.class.offlineclass.name"),
            notes: [i18n.t("profile.class.offlineclass.description")],
            teachers: [{ ...defaultUserInfo, _id: localClassId, role: "teacher" }],
        } : keys.default;
        await AsyncStorage.setItem(key, JSON.stringify(initial));
    });
}

const dmappkey = `@app${devMode ? ":dev" : ""}`
export const DataManager = {
    db: {
        // connect: dbpaths.use, // use useNetworkContext().serverPath
        update: "/update",
        create: "/add",
        delete: "/delete",
        get: "/get",
        me: "/me",
        uploadEnabled: false,

        testConnect: async () => {
            return;
            // Use Network Context
            /*
                try {
                    const res = await apiFetch(DataManager.db.connect);
                    if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
                    const data = await res.json();
                    console.log(data);
                    return !!data.success;
                } catch (err) {
                    console.error('Fetch failed:', err);
                    return false;
                }
            */
        },

        authenticate: "/api/auth/send",
        authenticateOtp: "/api/auth/verify",
        pushRegister: "/api/account/register-push",
        pushUnregister: "/api/account/unregister-push",
    },
    appkey: dmappkey,
    offline: {
        ids: ["oflclsid"]
    },
    index: {
        app: `${dmappkey}:idIndex`,
        db: null,
        default: defaultIndexData
    },
    accountData: {
        app: `${dmappkey}:accountData`,
        db: null,
        default: defaultAccountData
    },
    debugData: {
        app: `${dmappkey}:debugData`,
        db: "/api/debug",
        default: defaultDebugData
    },
    userInfo: {
        app: null,
        db: null,
        default: defaultUserInfo
    },
    classmateData: {
        app: `${dmappkey}:classmateData`,
        db: "/api/users",
        default: defaultUserInfo
    },
    userSettings: {
        app: null,
        db: null,
        default: defaultUserSettings
    },
    userData: {
        app: `${dmappkey}:userData`,
        db: "/api/account",
        default: defaultUserData
    },
    classData: {
        app: `${dmappkey}:classData`,
        db: "/api/classes",
        default: defaultClassData,
        offline: "oflclsid"
    },
    hourSchedule: {
        app: null,
        db: null,
        default: defaultScheduleHour
    },
    weekSchedule: {
        app: null,
        db: null,
        default: defaultWeekSchedule
    },
    subjectData: {
        app: `${dmappkey}:subjectData`,
        db: "/api/classes/subjects",
        default: defaultSubjectData
    },
    gradeData: {
        app: `${dmappkey}:gradeData`,
        db: "/api/classes/grades",
        default: defaultGradeData
    },
    materialData: {
        app: `${dmappkey}:materialData`,
        db: "/api/classes/materials",
        default: defaultMaterialData
    },
    homeworkData: {
        app: `${dmappkey}:homeworkData`,
        db: "/api/classes/homework",
        default: defaultHomeworkData
    },
    lessonData: {
        app: `${dmappkey}:lessonData`,
        db: "/api/classes/lessons",
        default: defaultLessonData
    },
    lessonScheduleData: {
        app: `${dmappkey}:lessonScheduleData`,
        db: "/api/classes/scheduled",
        default: defaultLessonScheduleData
    },
    comunicationData: {
        app: `${dmappkey}:comunicationData`,
        db: "/api/classes/comunications",
        default: defaultComunicationData
    },
    comunicationResponseData: {
        app: `${dmappkey}:comunicationResponseData`,
        db: "/api/classes/comunications/responses",
        default: defaultComunicationResponseData
    },
    invitation: {
        app: null,
        db: "/api/invitation",
        default: defaultReadInvitationData
    },
    files: {
        app: `${dmappkey}:files`,
        db: "/api/upload",
        default: defaultFileData
    },
    school: {
        app: `${dmappkey}:school`,
        db: "/api/school",
        default: defaultSchoolData
    }
}

// DataManager.db.testConnect();
