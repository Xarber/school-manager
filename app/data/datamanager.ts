import { createLocalClassItem, isLocalClassKey, localClassId, watchLocalClass } from "@/data/localClass";
import { readAccount, writeAccount } from "@/utils/accountStorage";
import { useNetworkContext } from '@/constants/NetworkContext';
import i18n from '@/constants/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from "expo-constants";
import { useEffect, useState } from 'react';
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

const defaultOutboxData = [{
    keys: {
        app: "" as string,
        db: "" as string,
        method: "" as "GET" | "POST",
        token: "" as string,
        body: undefined as Object | undefined
    },
    data: {} as any,
    addedAt: "" as string | undefined,
    editedAt: 0 as number
}];
export type OutboxData = typeof defaultOutboxData;

const defaultAccountData = {
    _id: "" as string,
    userid: "" as string,
    userData: "" as string | UserData, // _id rel
    userDebug: "" as string | DebugData, // _id rel
    token: "" as string,
    xcenter: false as boolean,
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
    role: 'student' as 'student' | 'teacher',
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
    userInfo: "" as string | UserInfo, // _id rel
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

function scopedCacheKey(appkey: string | null, dbkey: string | null, account: any): string | null {
    if (!appkey || !dbkey || isLocalClassKey(appkey)) return appkey;
    if (account.xcenter && account.userid && account.active) return appkey + ":owner:" + account.userid;
    if (!account.active && account.xcenter) return appkey + ":guest";
    return appkey;
}

export function useAppDataSync(dbkey: string | null, appkey: string | null, defaultValue: any, body: Object = {}) {
    const [data, setData]: any = useState(defaultValue);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const network = useNetworkContext();

    const load = async () => {
        const storedAccount = await readAccount(DataManager.accountData.app);
        const userToken = storedAccount.token;
        let loadDebug = {
            mode: "pending",
            operation: "load",
            key: [dbkey, appkey],
            body
        }
        try {
            setLoading(true);
            const cacheKey = scopedCacheKey(appkey, dbkey, storedAccount);
            const localstored = appkey === DataManager.accountData.app
                ? JSON.stringify(storedAccount)
                : (cacheKey ? await AsyncStorage.getItem(cacheKey) : null);
            let isOfflineId = isLocalClassKey(appkey);
            if (dbkey != null && !!userToken && network.serverReachable && !isOfflineId) {
                loadDebug.mode = "database";
                const stored = await fetch(network.serverPath + dbkey + DataManager.db.get, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': 'Bearer ' + userToken,
                        'Accept-Language': i18n.locale
                    },
                    body: JSON.stringify(body)
                })
                .then(async response => {
                    const responseData = await response.json().catch(() => ({}));
                    if (response.ok && responseData.success) return responseData;
                    else throw Object.assign(new Error(responseData.error || response.statusText), { status: response.status });
                });
                if (cacheKey) await AsyncStorage.setItem(cacheKey, JSON.stringify(stored.data));
                setData(stored.data);
                return stored.data;
            } else {
                loadDebug.mode = "local";
                let outputData = localstored ? (JSON.parse(localstored) as any) : { ...defaultValue, _loaded: false };
                setData(outputData);
                return outputData;
            }
        } catch (err) {
            console.error(err);
            loadDebug.mode = "failed";
            setError(err instanceof Error ? err.message : 'Load failed');
            const cacheKey = scopedCacheKey(appkey, dbkey, storedAccount);
            const status = (err as { status?: number }).status;
            const canUseCache = status === undefined || status >= 500;
            const cached = canUseCache && cacheKey && appkey !== DataManager.accountData.app
                ? await AsyncStorage.getItem(cacheKey) : null;
            if (!canUseCache && cacheKey) await AsyncStorage.removeItem(cacheKey);
            const outputData = cached ? JSON.parse(cached) : { ...defaultValue, _loaded: false };
            setData(outputData);
            return outputData;
        } finally {
            //console.log(loadDebug);
            setLoading(false);
        }
    };

    const save = async (newValue: Object) => {
        const storedAccount = await readAccount(DataManager.accountData.app);
        const userToken = storedAccount.token;
        (newValue as any).editedAt = Date.now();
        let loadDebug = {
            mode: "pending",
            operation: "save",
            key: [dbkey, appkey],
            body
        }
        try {
            let updated = { data: newValue };
            let isOfflineId = isLocalClassKey(appkey);
            if (dbkey != null && !!userToken && network.serverReachable && !isOfflineId) {
                loadDebug.mode = "database";
                const response = await fetch(network.serverPath + dbkey + DataManager.db.update, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': 'Bearer ' + userToken,
                        'Accept-Language': i18n.locale
                    },
                    body: JSON.stringify({...body, ...newValue})
                })
                .then(async response => {
                    let responseData = await response.json() as any;
                    if (response.ok) return responseData;
                    else throw new Error(responseData.error || response.statusText);
                });
                if (!response.success) throw new Error(response.error || response.message || 'Save failed');
            } else if (dbkey != null && !!userToken && !isOfflineId) {
                // Save operation to outbox
                loadDebug.mode = "outbox";
                let outbox = JSON.parse((await AsyncStorage.getItem(DataManager.outbox.app)) ?? "[]");
                let outboxData = {
                    keys: {
                        app: appkey,
                        db: dbkey,
                        method: "POST",
                        token: userToken,
                        body: body
                    },
                    data: { data: newValue },
                    addedAt: new Date().toISOString(),
                    editedAt: Date.now()
                } as OutboxData[0];
                outbox.push(outboxData);
                await AsyncStorage.setItem(DataManager.outbox.app, JSON.stringify(outbox));
            } else {
                loadDebug.mode = "local";
            }
            if (appkey === DataManager.accountData.app) await writeAccount(appkey, updated.data);
            else {
                const cacheKey = scopedCacheKey(appkey, dbkey, storedAccount);
                if (cacheKey) await AsyncStorage.setItem(cacheKey, JSON.stringify(updated.data));
            }
            setData(updated.data);
            return updated.data;
        } catch (err) {
            console.error(err);
            loadDebug.mode = "failed";
            setError('Save failed');
            return data;
        } finally {
            //console.log(loadDebug);
        }
    };

    const remove = async () => {
        try {
            if (appkey) await AsyncStorage.removeItem(appkey);
            setData(defaultValue);
            return true;
        } catch (err) {
            setError('Clear failed');
            return false;
        }
    }

    const clear = async () => {
        try {
            await AsyncStorage.clear();
            setData(defaultValue);
            return true;
        } catch (err) {
            setError('Clear failed');
            return false;
        }
    }

    useEffect(() => {
        load();
    }, [appkey]);

    useEffect(() => {
        if (!isLocalClassKey(appkey)) return;
        return watchLocalClass(key => { if (key === appkey) void load(); });
        // The local key determines the subscription and the local store.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [appkey]);

    return { data, loading, error, load, save, remove, clear };
}

export function DataLoader({ id, keys, body, onLoad }: { id: string, keys: { db: string, app: string, default: any }, body: Object, onLoad: (id: string, data: any) => void }) {
    const item = useAppDataSync(
        keys.db,
        `${keys.app}:${id}`,
        keys.default,
        body
    );

    useEffect(() => {
        if (!item.loading && item.data._loaded != false) {
            onLoad(id, {
                data: item.data,
                save: item.save,
                reload: item.load
            });
        }
    }, [item.loading, item.data, id, onLoad]);

    useEffect(() => {
        item.load();
    }, [JSON.stringify(body)]);

    return null;
}

export function useDBitem(dbkey: string, defaultData: Object, body: Object = {}) {
    const [data, setData]: any = useState({ _id: null });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const network = useNetworkContext();

    const create = async (itemdata: Object) => {
        setLoading(true);
        const storedAccount = await readAccount(DataManager.accountData.app);
        const userToken = storedAccount.token;
        let loadDebug = {
            mode: "pending",
            operation: "create",
            key: [dbkey],
            body
        }
        try {
            const payload = { ...body, ...itemdata } as { classid?: string; [key: string]: unknown };
            if (payload.classid === localClassId) {
                const kind = dbkey === DataManager.subjectData.db ? "subject"
                    : dbkey === DataManager.lessonData.db ? "lesson"
                    : dbkey === DataManager.homeworkData.db ? "homework" : undefined;
                if (!kind) throw new Error("This action requires a shared class.");
                const id = await createLocalClassItem(kind, payload, DataManager);
                setData(id);
                return id;
            }
            if (!!userToken && network.serverReachable) {
                loadDebug.mode = "database";
                const response = await fetch(network.serverPath + dbkey + DataManager.db.create, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': 'Bearer ' + userToken,
                        'Accept-Language': i18n.locale
                    },
                    body: JSON.stringify({...body, ...itemdata})
                })
                .then(async response => {
                    let responseData = await response.json() as any;
                    if (response.ok) return responseData;
                    else throw new Error(responseData.error || response.statusText);
                });
                if (response.success) setData(response.data);
                else throw new Error(response.error || response.message || 'Create failed');
                return response.data;
            } else {
                loadDebug.mode = "no-token";
                throw new Error('Create failed: ' + ((!!userToken) ? 'Offline' : 'No token'));
            }
        } catch (err) {
            console.error(err);
            loadDebug.mode = "failed";
            setError(err instanceof Error ? err.message : 'Create failed');
            setData({});
            return {};
        } finally {
            //console.log(loadDebug);
            setLoading(false);
        }
    };

    const remove = async () => {
        setLoading(true);
        const storedAccount = await readAccount(DataManager.accountData.app);
        const userToken = storedAccount.token;
        let loadDebug = {
            mode: "pending",
            operation: "remove",
            key: [dbkey],
            body
        }
        try {
            if (!!userToken && network.serverReachable) {
                loadDebug.mode = "database";
                const response = await fetch(network.serverPath + dbkey + DataManager.db.delete, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': 'Bearer ' + userToken,
                        'Accept-Language': i18n.locale
                    },
                    body: JSON.stringify({ ...body, _id: data._id })
                })
                .then(async response => {
                    let responseData = await response.json() as any;
                    if (response.ok) return responseData;
                    else throw new Error(responseData.error || response.statusText);
                });
                if (response.success) setData({ _id: null });
                else throw new Error(response.error || response.message || 'Delete failed');
                return { _id: null };
            } else {
                loadDebug.mode = "no-token";
                throw new Error('Delete failed: ' + ((!!userToken) ? 'Offline' : 'No token'));
            }
        } catch (err) {
            console.error(err);
            loadDebug.mode = "failed";
            setError(err instanceof Error ? err.message : 'Delete failed');
            return false;
        } finally {
            //console.log(loadDebug);
            setLoading(false);
        }
    };

    return { data, loading, error, create, remove };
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
                    teachers: [userInfo]
                } as ClassData;
                break;
            default:
                break;
        }
        await AsyncStorage.setItem(`${keys.app}:${keys.offline}`, JSON.stringify(data));
    }
}

console.log(`\n[DATAMANAGER]\nRunning in ${env} mode;\nisProductionBinary: ${isProductionBinary};\nisStoreClient: ${isStoreClient};\nisExpoGo: ${isExpoGo};\nisDevClient: ${isDevClient}\nUsing local DB: ${(devMode) ? "true" : "false"}\n`);
let dmappkey = `@app${devMode ? ":dev" : ""}`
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
                    const res = await fetch(DataManager.db.connect);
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
    outbox: {
        app: `${dmappkey}:outbox`,
        db: null,
        default: defaultOutboxData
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
