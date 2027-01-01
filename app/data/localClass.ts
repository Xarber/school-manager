import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { storageQueue, watchOtherTabs } from "./storageTransactions";

export const localClassId = "oflclsid";

export function isLocalClassKey(key: string | null) {
    return key?.split(":").some(part => part === localClassId || part.startsWith(localClassId + "-")) ?? false;
}

type LocalType = "subject" | "lesson" | "homework";
type Reference = string | { _id: string };
const reference = (item: Reference) => typeof item === "string" ? item : item._id;
type Store = { app: string | null; default: object };
export type LocalStores = { classData: Store; subjectData: Store; lessonData: Store; homeworkData: Store };
type LocalRecord = { _id?: string; [key: string]: unknown };

const listeners = new Set<(key: string) => void>();

export function watchLocalClass(listener: (key: string) => void) {
    listeners.add(listener);
    const stop = watchOtherTabs(key => {
        if (isLocalClassKey(key)) listener(key);
    });
    return () => { stop(); listeners.delete(listener); };
}

// All writes to offline parents share one queue. In particular a timetable
// edit must not bring back a subject removed while the editor was open.
export const changeLocalClass = storageQueue("class");

// Version 1.0.5 selected the local class by its storage key and left the
// record's ID blank. Read it under the same lock as subject creation so an
// upgrade in another tab cannot put an older list of subjects back.
export function openLocalClass(prefix: string, create: () => object) {
    const key = prefix + ":" + localClassId;
    return changeLocalClass(async () => {
        const saved = await AsyncStorage.getItem(key);
        const group = saved === null ? create() : JSON.parse(saved);
        if (saved !== null && (group?._id !== "" || typeof group.name !== "string"
            || !Array.isArray(group.subjects) || !Array.isArray(group.teachers))) return saved;

        const value = JSON.stringify({ ...group, _id: localClassId });
        await AsyncStorage.setItem(key, value);
        return value;
    });
}

export async function publishLocalChange(key: string, value: object) {
    await AsyncStorage.setItem(key, JSON.stringify(value));
    for (const listener of listeners) listener(key);
}

export function saveLocalRecord(key: string, value: LocalRecord, expected: number) {
    return changeLocalClass(async () => {
        if (!isLocalClassKey(key)) return null;
        const current = JSON.parse((await AsyncStorage.getItem(key)) ?? "null");
        if (!current || current._id !== value._id || current.editedAt !== expected) return null;
        if (value._id === localClassId && Array.isArray(value.schedule)) {
            const subjects = new Set((current.subjects || []).map(reference));
            for (const day of value.schedule) {
                for (const hour of day.hours) {
                    if (hour.subjects.some((item: Reference) => !subjects.has(reference(item)))) return null;
                }
            }
        }
        const next = { ...value, editedAt: Math.max(Date.now(), expected + 1) };
        await publishLocalChange(key, next);
        return next;
    });
}

export function createLocalClassItem(kind: LocalType, input: LocalRecord, stores: LocalStores) {
    return changeLocalClass(async () => {
        const classKey = stores.classData.app + ":" + localClassId;
        const classData = JSON.parse((await AsyncStorage.getItem(classKey)) ?? "{}");
        const subjectId = input.subjectid;
        const subjectIds: string[] = (classData.subjects ?? []).map(reference);
        const subjectKey = stores.subjectData.app + ":" + subjectId;
        if (kind !== "subject" && (typeof subjectId !== "string" || !subjectIds.includes(subjectId))) {
            throw new Error("Choose a subject from this offline class.");
        }
        const parentKey = kind === "subject" ? classKey : subjectKey;
        const parent = kind === "subject"
            ? { ...stores.classData.default, ...classData, _id: localClassId }
            : JSON.parse((await AsyncStorage.getItem(parentKey)) ?? "null");
        if (!parent) throw new Error("The subject could not be opened.");
        const id = localClassId + "-" + randomUUID();
        const timestamp = Math.max(Date.now(), (parent.editedAt || 0) + 1);
        const { classid, subjectid, isScheduled, audience, ...fields } = input;
        const store = stores[kind + "Data" as "subjectData" | "lessonData" | "homeworkData"];
        const itemKey = store.app + ":" + id;
        const item = { ...store.default, ...fields, _id: id, editedAt: timestamp, addedAt: new Date(timestamp).toISOString(),
            ...(kind === "lesson" ? { scheduled: false } : {}) };
        const relation = { subject: "subjects", lesson: "lessons", homework: "homework" }[kind];
        const updatedParent = { ...parent, [relation]: [...(parent[relation] ?? []), id], editedAt: timestamp };

        // Write the child first. A failed parent write cannot leave a
        // reference to a nonexistent subject, lesson or assignment.
        await AsyncStorage.setItem(itemKey, JSON.stringify(item));
        await publishLocalChange(parentKey, updatedParent);
        return id;
    });
}

export type LocalAssignment = { kind: "homework" | "lessons"; id: string; subjectid: string };

// Deleted records stay on disk for recovery. Check live parent links inside
// the same write queue as deletion, including after a class was replaced.
async function assignmentKey(stores: LocalStores, { id, kind, subjectid }: LocalAssignment) {
    if (!id.startsWith(localClassId + "-") || id.includes(":")) return;
    const group = await AsyncStorage.getItem(stores.classData.app + ":" + localClassId);
    if (!group) return;
    let parent = JSON.parse(group);
    if (subjectid) {
        if (!parent.subjects?.map(reference).includes(subjectid)) return;
        const subject = await AsyncStorage.getItem(stores.subjectData.app + ":" + subjectid);
        if (!subject) return;
        parent = JSON.parse(subject);
    }
    if (parent._id !== (subjectid || localClassId) || !parent[kind]?.map(reference).includes(id)) return;
    const store = kind === "homework" ? stores.homeworkData : stores.lessonData;
    return store.app + ":" + id;
}

// Local homework belongs to this device even if a managed account is open.
// Keep its completion flag out of the signed-in student's settings.
export function setLocalHomeworkDone(stores: LocalStores, id: string, subjectid: string, completed: boolean) {
    return changeLocalClass(async () => {
        const key = await assignmentKey(stores, { id, subjectid, kind: "homework" });
        if (!key) throw new Error("Assignment unavailable");
        const item = JSON.parse((await AsyncStorage.getItem(key)) ?? "null");
        if (item?._id !== id) throw new Error("Assignment unavailable");
        await publishLocalChange(key, { ...item, completed, editedAt: Math.max(Date.now(), (item.editedAt || 0) + 1) });
    });
}

export type AssignmentChanges = { title: string; description: string } & (
    { dueDate: string } | { date: string; time: string } | { date?: never; time?: never; dueDate?: never }
);

// Keep the existing identity, attachments and completion state. This shares
// the local creation queue so an old form cannot undo a later change.
export function editLocalAssignment(stores: LocalStores, target: LocalAssignment, editedAt: number, patch: AssignmentChanges) {
    return changeLocalClass(async () => {
        const { id } = target;
        const key = await assignmentKey(stores, target);
        if (!key) return false;
        const current = JSON.parse((await AsyncStorage.getItem(key)) ?? "null");
        if (current?._id !== id || current.editedAt !== editedAt || !patch.title.trim()) return false;
        const next = { ...current, title: patch.title.trim(), description: patch.description,
            editedAt: Math.max(Date.now(), editedAt + 1) };
        if (typeof current.dueDate === "string" && "dueDate" in patch && patch.dueDate) next.dueDate = patch.dueDate;
        else if ("date" in patch && patch.date && patch.time && !current.scheduled && typeof current.date === "string") {
            next.date = patch.date;
            next.time = patch.time;
        } else return false;
        await publishLocalChange(key, next);
        return true;
    });
}
