import { useCallback, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "expo-router";
import { ApiError, messageFor, useSchoolApi } from "@/utils/useSchoolApi";
import { useAccountData } from "./AccountDataContext";
import { useUserData } from "./UserDataContext";
import { useClassData } from "./ClassContext";
import { DataManager, type ClassData } from "./datamanager";
import { recordIds } from "./linkedRecords";
import { cacheKeyFor } from "./outbox";
import type { Attendance, Grade, Member } from "./register";

// A conversation can belong to a different class from the one on Home.
// Always derive permissions from the roster that owns the open record.
export function useClassRoles(group: ClassData) {
    const { data: account } = useAccountData();
    const { data: user } = useUserData();
    const classid: string = group._id;
    const self: string = user.userInfo?._id;
    const local = classid === DataManager.classData.offline;
    const ready = !!(account.active && account.xcenter && classid && self && !local);
    const teacher = ready && recordIds(group.teachers).includes(self);
    const student = ready && recordIds(group.students).includes(self);
    return { classid, self, teacher, student, local, name: group.name };
}

export function useRoster() {
    const { data: group, loading } = useClassData();
    const roles = useClassRoles(group);
    const students: Member[] = group.students.filter((member: Member) => !!member?._id);
    return { ...roles, students, loading };
}

type RecordSet = { grades: Grade[]; attendance: Attendance[] };
type Snapshot<K extends keyof RecordSet> = {
    key: string;
    version: number;
    rows: RecordSet[K];
    captured?: number;
    cached?: boolean;
    loading?: boolean;
    error?: string;
};

// Only the student's own report is available offline. Staff and family
// views always require fresh authorization and never enter this cache.
export function useOwnRegister<K extends keyof RecordSet>(kind: K) {
    const { data: account } = useAccountData();
    const { student, classid } = useRoster();
    const api = useSchoolApi();
    const key = student ? cacheKeyFor([DataManager.appkey, "register", classid, kind].join(":"), account) : "";
    const [snapshot, setSnapshot] = useState<Snapshot<K>>();
    const [version, setVersion] = useState(0);
    const reload = useCallback(() => setVersion(value => value + 1), []);

    useFocusEffect(useCallback(() => {
        if (!key) return;
        const controller = new AbortController();
        const { signal } = controller;

        async function read() {
            const raw = await AsyncStorage.getItem(key).catch(() => null);
            if (signal.aborted) return;
            let stored: Snapshot<K> | undefined;
            try {
                const value = raw && JSON.parse(raw);
                if (Array.isArray(value?.rows) && Number.isFinite(value.captured)) stored = { ...value, key, version, cached: true };
            } catch { /* An incomplete local read can be repaired from the register. */ }
            setSnapshot({ key, version, rows: [], ...stored, loading: true });
            try {
                const reply = await api<{ data: RecordSet[K] }>("classes/" + kind + "/get", { classid }, signal);
                if (signal.aborted) return;
                const current = { rows: reply.data, captured: Date.now() };
                setSnapshot({ key, version, ...current });
                await AsyncStorage.setItem(key, JSON.stringify(current)).catch(() => {});
            } catch (error) {
                if (signal.aborted) return;
                const denied = error instanceof ApiError && [401, 403, 404].includes(error.status);
                if (denied) await AsyncStorage.removeItem(key).catch(() => {});
                if (signal.aborted) return;
                setSnapshot(!denied && stored ? stored : { key, version, rows: [], error: messageFor(error) });
            }
        }
        void read();
        return () => controller.abort();
    }, [api, classid, key, kind, version]));

    const current = snapshot?.key === key ? snapshot : undefined;
    const rows: RecordSet[K] = current?.rows ?? [];
    return { rows, cached: current?.cached, captured: current?.captured, error: current?.error,
        loading: Boolean(key && (!current || current.version !== version || current.loading)), reload };
}
