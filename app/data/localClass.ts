import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";

export const localClassId = "oflclsid";

export function isLocalClassKey(key: string | null) {
    return key?.split(":").some(part => part === localClassId || part.startsWith(localClassId + "-")) ?? false;
}

type LocalType = "subject" | "lesson" | "homework";
type Store = { app: string | null; default: object };
type LocalStores = { classData: Store; subjectData: Store; lessonData: Store; homeworkData: Store };
type LocalRecord = { _id?: string; [key: string]: unknown };

let writeQueue: Promise<unknown> = Promise.resolve();
const listeners = new Set<(key: string) => void>();

export function watchLocalClass(listener: (key: string) => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function createLocalClassItem(kind: LocalType, input: LocalRecord, stores: LocalStores) {
    const write = writeQueue.then(async () => {
        const classKey = stores.classData.app + ":" + localClassId;
        const classData = JSON.parse((await AsyncStorage.getItem(classKey)) ?? "{}");
        const subjectId = input.subjectid;
        const subjectIds: string[] = (classData.subjects ?? []).map((subject: string | { _id: string }) =>
            typeof subject === "string" ? subject : subject._id);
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
        const timestamp = Date.now();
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
        await AsyncStorage.setItem(parentKey, JSON.stringify(updatedParent));
        for (const listener of listeners) listener(parentKey);
        return id;
    });
    writeQueue = write.catch(() => {});
    return write;
}

// Local homework belongs to this device even if a managed account is open.
// Keep its completion flag out of the signed-in student's settings.
export function setLocalHomeworkDone(prefix: string, id: string, completed: boolean) {
    const operation = writeQueue.then(async () => {
        if (!id.startsWith(localClassId + "-")) throw new Error("Not an offline assignment");
        const key = prefix + ":" + id;
        const item = JSON.parse((await AsyncStorage.getItem(key)) ?? "null");
        if (item?._id !== id) throw new Error("Assignment unavailable");
        await AsyncStorage.setItem(key, JSON.stringify({ ...item, completed, editedAt: Math.max(Date.now(), (item.editedAt || 0) + 1) }));
        for (const listener of listeners) listener(key);
    });
    writeQueue = operation.catch(() => {});
    return operation;
}

export type AssignmentChanges = { title: string; description: string } & (
    { dueDate: string } | { date: string; time: string } | { date?: never; time?: never; dueDate?: never }
);

// Keep the existing identity, attachments and completion state. This shares
// the local creation queue so an old form cannot undo a later change.
export function editLocalAssignment(prefix: string, id: string, editedAt: number, patch: AssignmentChanges) {
    const operation = writeQueue.then(async () => {
        if (!id.startsWith(localClassId + "-")) return false;
        const key = prefix + ":" + id;
        const current = JSON.parse((await AsyncStorage.getItem(key)) ?? "null");
        if (current?._id !== id || current.editedAt !== editedAt || !patch.title.trim()) return false;
        const next = { ...current, title: patch.title.trim(), description: patch.description,
            editedAt: Math.max(Date.now(), editedAt + 1) };
        if (typeof current.dueDate === "string" && "dueDate" in patch && patch.dueDate) next.dueDate = patch.dueDate;
        else if ("date" in patch && patch.date && patch.time && !current.scheduled && typeof current.date === "string") {
            next.date = patch.date;
            next.time = patch.time;
        } else return false;
        await AsyncStorage.setItem(key, JSON.stringify(next));
        for (const listener of listeners) listener(key);
        return true;
    });
    writeQueue = operation.catch(() => {});
    return operation;
}
