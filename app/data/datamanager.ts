import { cacheKeyFor, enqueue, pendingChanges, type Fields } from "./outbox";
import { refreshData, syncNow, watchRefresh } from "./sync";
import { randomUUID } from "expo-crypto";
import { apiFetch } from "@/utils/apiFetch";
import { createLocalClassItem, isLocalClassKey, localClassId, watchLocalClass } from "@/data/localClass";
import { readAccount, StoredAccount, watchAccount, writeAccount } from "@/utils/accountStorage";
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
    theme: 'system' as 'light' | 'dark' | 'schoolmanager' | 'system',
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
export type UserData = typeof defaultUserData;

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
export type ClassData = typeof defaultClassData;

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
export type SubjectData = typeof defaultSubjectData;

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
    addedAt: '' as string,
    editedAt: 0 as number
};
export type HomeworkData = typeof defaultHomeworkData;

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
    addedAt: '' as string,
    editedAt: 0 as number
};
export type LessonData = typeof defaultLessonData;

const defaultLessonScheduleDateData = {
    day: new Date(0) as Date,
    students: [] as string[] | UserInfo[] | (1 | string)[], // _id rel
    availability: -1 as number,
    addedAt: '' as string,
    editedAt: 0 as number
};
export type LessonScheduleDateData = typeof defaultLessonScheduleDateData;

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
export type ComunicationResponse = typeof defaultComunicationResponseData;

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
export type ComunicationData = typeof defaultComunicationData;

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

const defaultInvitationData = {
    _id: "" as string,
    author: "" as string | UserInfo, // _id rel
    targetid: "" as string | ClassData | SchoolData, // _id rel
    for: "class" as "class" | "school",
    joinAs: "student" as "student" | "teacher",
    maxUsage: -1 as number,
    used: 0 as number,
    addedAt: '' as string,
}
export type InvitationData = typeof defaultInvitationData;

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

const defaultPasskeyData = {
    _id: "" as string,
    account_id: "" as string | AccountData, // _id rel
    parent: false as boolean,
    credentialId: "" as string,
    publicKey: "" as string,
    counter: 0 as number,
    transports: [] as string[],
    deviceType: "" as string,
    backedUp: false as boolean,
    aaguid: "" as string,
    webauthnUserId: "" as string,
    name: "Passkey" as string,
    lastUsedAt: null as string | null,
    createdAt: "" as string,
    updatedAt: "" as string,
};
export type PasskeyData = typeof defaultPasskeyData;

const defaultPasskeyChallengeData = {
    _id: "" as string,
    challengeId: "" as string,
    challenge: "" as string,
    type: "registration" as "registration" | "authentication",
    account_id: null as string | AccountData | null, // _id rel
    parent: false as boolean,
    webauthnUserId: null as string | null,
    exchange_id: null as string | PasskeyExchangeData | null, // _id rel
    expiresAt: "" as string,
    createdAt: "" as string,
    updatedAt: "" as string,
};
export type PasskeyChallengeData = typeof defaultPasskeyChallengeData;

const defaultPasskeyExchangeData = {
    _id: "" as string,
    codeHash: "" as string,
    action: "login" as "add" | "login",
    purpose: "browser" as "browser" | "app",
    account_id: null as string | AccountData | null, // _id rel
    parent: false as boolean,
    callbackUrl: null as string | null,
    codeChallenge: "" as string,
    pendingPasskey: null as PasskeyData | null,
    consumedAt: null as string | null,
    expiresAt: "" as string,
    createdAt: "" as string,
    updatedAt: "" as string,
};
export type PasskeyExchangeData = typeof defaultPasskeyExchangeData;

const defaultVerificationData = {
    _id: "" as string,
    email: "" as string,
    code: "" as string,
    createdAt: "" as string,
};
export type VerificationData = typeof defaultVerificationData;

const defaultSessionData = {
    _id: "" as string,
    account_id: "" as string | AccountData, // _id rel
    tokenId: "" as string,
    deviceName: "" as string,
    userAgent: "" as string | undefined,
    appVersion: "" as string | undefined,
    createdAt: "" as string,
    lastUsedAt: "" as string,
    expiresAt: "" as string,
    revokedAt: null as string | null,
    revokedReason: "" as string | undefined,
};
export type SessionData = typeof defaultSessionData;

function scopedCacheKey(key: string | null, db: string | null, account: StoredAccount) {
    if (!key || !db || isLocalClassKey(key)) return key;
    if (account.active && !account.userid && !account.username) return null;
    return cacheKeyFor(key, account);
}

async function post(path: string, token: string, body: object) {
    const response = await apiFetch(path, {
        method: "POST",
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

// Never put a populated roster, profile, or unrelated settings in a queued
// edit. Only send fields owned by the update operation.
function updatePayload(db: string, body: object, value: Fields) {
    if (db === "/api/account") return { settings: value.settings, completedhomework: value.completedhomework };
    if (db === "/api/classes") return { ...body, name: value.name, notes: value.notes, schedule: value.schedule };
    return { ...body, ...value };
}

export function useAppDataSync(dbkey: string | null, appkey: string | null, defaultValue: any, body: object = {}) {
    const [state, setState] = useState({ key: appkey, value: defaultValue });
    const data = state.key === appkey ? state.value : defaultValue;
    const setData = (value: any) => setState({ key: appkey, value });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const network = useNetworkContext();
    const generation = useRef(0);
    const accountKey = DataManager.accountData.app;
    const isAccount = appkey === accountKey;
    const local = isLocalClassKey(appkey);
    const identity = useRef<string | null>(null);

    const load = async (quiet = false) => {
        const run = ++generation.current;
        if (quiet !== true) setLoading(true);
        let cached;
        let key: string | null = null;
        const show = (value: any) => {
            if (generation.current === run) setData(value);
            return value;
        };
        try {
            const account = await readAccount(accountKey);
            if (generation.current !== run) return;
            identity.current = account.token;
            setError(null);
            if (isAccount) return show({ ...defaultValue, ...account });
            key = scopedCacheKey(appkey, dbkey, account);
            cached = key ? await AsyncStorage.getItem(key) : null;
            if (!cached && !account.active && (appkey === DataManager.userData.app || appkey === DataManager.debugData.app)) {
                const older = await AsyncStorage.getItem(appkey);
                const candidate = older && JSON.parse(older);
                if (candidate && !candidate._id && !candidate.userid && !candidate.classes?.length) cached = older;
            }
            if (dbkey && account.token && network.serverPath && account.origin === network.serverPath && !local) {
                const stored = await post(network.serverPath + dbkey + "/get", account.token, body);
                if (generation.current !== run) return;
                const pending = key && account.xcenter && (await pendingChanges(account)).find(edit => edit.key === key);
                if (pending && pending.issue !== "access") {
                    // A remote refresh must not erase the user's unsent draft.
                    const draft = cached && JSON.parse(cached);
                    return show(draft || { ...stored.data, ...pending.body, _revision: pending.revision });
                }
                if (generation.current !== run) return;
                if (stored.data?.syncOptions?.settings === false && cached) {
                    const localUser = JSON.parse(cached);
                    stored.data.settings = localUser.settings;
                    stored.data.completedhomework = localUser.completedhomework;
                }
                if (key && stored.data !== undefined) await AsyncStorage.setItem(key, JSON.stringify(stored.data));
                return show(stored.data);
            }
            if (!cached && !account.active && appkey === DataManager.userData.app) {
                await prepareOfflineData({ userInfo: defaultUserInfo, keys: DataManager.classData });
                return show({ ...defaultUserData, settings: { ...defaultUserSettings, activeClassId: localClassId } });
            }
            return show(cached ? JSON.parse(cached) : { ...defaultValue, _loaded: false });
        } catch (cause) {
            if (generation.current !== run) return;
            setError(cause instanceof Error ? cause.message : "Load failed");
            const status = (cause as { status?: number }).status;
            if (key && (status === 403 || status === 404)) await AsyncStorage.removeItem(key);
            if ((!status || status >= 500) && cached) {
                try { return show(JSON.parse(cached)); } catch { /* Leave corrupt data recoverable. */ }
            }
            return show({ ...defaultValue, _loaded: false });
        } finally {
            if (generation.current === run) setLoading(false);
        }
    };

    const save = async (newValue: any): Promise<any> => {
        const run = ++generation.current;
        try {
            const account = await readAccount(accountKey);
            const key = scopedCacheKey(appkey, dbkey, account);
            if (!isAccount && !local && identity.current !== account.token) throw new Error("Account changed.");
            let next: Fields = { ...newValue, editedAt: Date.now(), _loaded: true };
            if (isAccount) {
                const saved = await writeAccount(accountKey, next as StoredAccount);
                if (!saved) throw new Error("Account changed.");
                return readAccount(accountKey);
            } else if (dbkey === "/api/account" && account.xcenter && data.syncOptions?.settings === false && key) {
                await AsyncStorage.setItem(key, JSON.stringify(next));
            } else if (dbkey && account.token && !local) {
                const payload = account.xcenter ? updatePayload(dbkey, body, next) : { ...body, ...next };
                if (account.xcenter && key && Number.isSafeInteger(data?._revision)) {
                    // Persist first, including on a connected device. The same mutation
                    // identifier survives lost responses and process restarts.
                    await enqueue(account, key, dbkey, payload, data._revision);
                    await AsyncStorage.setItem(key, JSON.stringify(next));
                    if (network.serverPath) {
                        await syncNow(false).catch(() => {});
                        const saved = await AsyncStorage.getItem(key);
                        if (saved) next = JSON.parse(saved);
                        const queued = (await pendingChanges(account)).find(edit => edit.key === key);
                        if (queued?.issue) throw new Error("Review unsynced changes in Manage account & data.");
                    }
                } else {
                    if (!network.serverPath) throw new Error("Connect to School Manager to finish this change.");
                    const result = await post(network.serverPath + dbkey + "/update", account.token,
                        { ...payload, _mutation: randomUUID() });
                    if (result.data && !Array.isArray(result.data)) next = { ...next, ...result.data };
                    if (Number.isSafeInteger(result.revision)) next._revision = result.revision;
                    if (key) await AsyncStorage.setItem(key, JSON.stringify(next));
                }
            } else if (key) {
                await AsyncStorage.setItem(key, JSON.stringify(next));
            }
            if (generation.current === run) {
                setError(null);
                setData(next);
            }
            return next;
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : "Save failed");
            return null;
        } finally {
            if (generation.current === run) setLoading(false);
        }
    };

    const remove = async () => {
        const account = await readAccount(accountKey);
        const key = scopedCacheKey(appkey, dbkey, account);
        if (isAccount) await writeAccount(accountKey, { active: false, token: "" });
        else if (key) await AsyncStorage.removeItem(key);
        setData(defaultValue);
        return true;
    };

    const reload = useEffectEvent(load);
    const serialized = JSON.stringify(body);
    useEffect(() => {
        void reload();
        const accountChanged = watchAccount(() => {
            if (!local) {
                if (!isAccount) setData(defaultValue);
                void reload();
            }
        });
        const refreshed = watchRefresh(key => {
            if (!local && dbkey && (!key || key === appkey || (appkey && key.startsWith(appkey + ":owner:")))) {
                void reload(true);
            }
        });
        const changed = local ? watchLocalClass(key => {
            if (key === appkey) void reload(true);
        }) : undefined;
        return () => {
            generation.current++;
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
    keys: { db: string; app: string; default: unknown };
    body: object;
    onLoad: (id: string, entry: any) => void;
    onUnavailable?: (id: string, entry: null) => void;
};

export function DataLoader({ id, keys, body, onLoad, onUnavailable }: LoaderProps) {
    const item = useAppDataSync(keys.db, keys.app + ":" + id, keys.default, body);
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
    const [data, setData] = useState<any>(defaultData);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const network = useNetworkContext();

    const update = async (operation: "create" | "delete", input: object) => {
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
            if (!account.token || !network.serverPath || account.origin !== network.serverPath) {
                throw new Error(i18n.t("components.saveFailed"));
            }
            const result = await post(network.serverPath + dbkey + DataManager.db[operation], account.token, payload);
            setData(operation === "delete" ? defaultData : result.data);
            if (dbkey === DataManager.classData.db) refreshData(DataManager.userData.app);
            if (payload.classid) refreshData(DataManager.classData.app + ":" + payload.classid);
            if (payload.subjectid) refreshData(DataManager.subjectData.app + ":" + payload.subjectid);
            return operation === "delete" ? true : result.data;
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : i18n.t("components.saveFailed"));
            return null;
        } finally {
            setLoading(false);
        }
    };

    return { data, loading, error, create: (input: object) => update("create", input), remove: () => update("delete", { _id: data._id }) };
}

export async function prepareOfflineData({userInfo, keys}: {userInfo: UserInfo, keys: { db: string, app: string, default: any, offline: string }}) {
    const localstored = keys.app ? (await AsyncStorage.getItem(`${keys.app}:${keys.offline}`)) : null;
    if (!localstored) {
        let data = keys.default;
        switch (keys.app) {
            case DataManager.classData.app: 
                data = {
                    ...data,
                    _id: localClassId,
                    name: i18n.t("profile.class.offlineclass.name"),
                    notes: [i18n.t("profile.class.offlineclass.description")],
                    teachers: [{ ...defaultUserInfo, _id: localClassId, role: "teacher" }]
                } as ClassData;
                break;
            default:
                break;
        }
        await AsyncStorage.setItem(`${keys.app}:${keys.offline}`, JSON.stringify(data));
    }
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
