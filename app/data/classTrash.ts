// SPDX-License-Identifier: AGPL-3.0-only
import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import type { ClassData, SubjectData } from "./datamanager";
import { changeLocalClass, localClassId, LocalStores, publishLocalChange } from "./localClass";

export const fields = {
    classes: "classid", subjects: "subjectid", homework: "homeworkid", lessons: "lessonid",
    comunications: "comunicationid", materials: "materialid",
} as const;

export type ItemKind = keyof typeof fields;
export type TrashEntry = {
    kind: ItemKind; id: string; name: string; subjectid?: string; _revision: number; removedAt: number;
};
export type TrashTarget = Omit<TrashEntry, "removedAt">;
export type Conflict = "STALE_RECORD" | "SUBJECT_IN_USE" | "TIMETABLE";
type Deleted = { removed?: TrashEntry[] };
type Snapshot = ClassData & Deleted;
type OfflineClass = Snapshot & { previous?: (TrashEntry & { snapshot: Snapshot })[] };
type OfflineSubject = SubjectData & Deleted;

const localId = (id: string) => id.startsWith(localClassId + "-") && !id.includes(":");
const ref = (item: string | { _id: string }) => typeof item === "string" ? item : item._id;
const classKey = (stores: LocalStores) => stores.classData.app + ":" + localClassId;

async function read<T extends { _id: string }>(key: string, id: string): Promise<T | null> {
    const data = JSON.parse((await AsyncStorage.getItem(key)) ?? "null");
    return data?._id === id ? data : null;
}

export async function localTrash(stores: LocalStores): Promise<TrashEntry[]> {
    const group = await read<OfflineClass>(classKey(stores), localClassId);
    if (!group) return [];
    const result = [...(group.removed || [])];
    for (const { snapshot, ...entry } of group.previous || []) result.push(entry);
    for (const id of group.subjects.map(ref)) {
        if (!localId(id)) continue;
        const subject = await read<OfflineSubject>(stores.subjectData.app + ":" + id, id);
        if (subject?.removed) result.push(...subject.removed);
    }
    return result.sort((a, b) => b.removedAt - a.removedAt);
}

function hasWork(group: Snapshot) {
    return !!(group.subjects.length || group.schedule?.some(day => day.hours.length) || group.removed?.length
        || group.homework?.length || group.lessons?.length || group.comunications?.length
        || group.material?.length || group.files?.length);
}

// A device always has a usable offline class. Keep the old root and its
// original child IDs together. Restoring swaps roots in a single write.
async function swapClass(group: OfflineClass, target: TrashTarget, restore: boolean, stores: LocalStores,
    now: number): Promise<Conflict | undefined> {
    const { previous = [], ...snapshot } = group;
    const replaced = previous.find(row => row.id === target.id && row._revision === target._revision);
    if (restore ? !replaced : target.id !== localClassId || target._revision !== group.editedAt) return "STALE_RECORD";
    const history = previous.filter(row => row.id !== target.id);
    if (hasWork(snapshot)) {
        history.push({
            kind: "classes", id: localClassId + "-" + randomUUID(), name: snapshot.name || target.name,
            _revision: now, removedAt: now, snapshot,
        });
    }
    const empty = { ...stores.classData.default, _id: localClassId, teachers: group.teachers,
        name: group.name, notes: group.notes, addedAt: new Date(now).toISOString() };
    await publishLocalChange(classKey(stores), {
        ...(replaced?.snapshot || empty), previous: history, editedAt: now,
    });
}

export function changeLocalTrash(stores: LocalStores, target: TrashTarget, restore = false): Promise<Conflict | undefined> {
    return changeLocalClass(async () => {
        const { id, kind, subjectid } = target;
        const group = await read<OfflineClass>(classKey(stores), localClassId);
        if (!group) return "STALE_RECORD";
        const now = Math.max(Date.now(), group.editedAt + 1);
        if (kind === "classes") return swapClass(group, target, restore, stores, now);
        if (!localId(id) || !["subjects", "lessons", "homework"].includes(kind)) return "STALE_RECORD";

        let parent: OfflineClass | OfflineSubject = group;
        let key = classKey(stores);
        if (kind !== "subjects" && subjectid) {
            if (!localId(subjectid) || !group.subjects.map(ref).includes(subjectid)) return "STALE_RECORD";
            key = stores.subjectData.app + ":" + subjectid;
            const subject = await read<OfflineSubject>(key, subjectid);
            if (!subject) return "STALE_RECORD";
            parent = subject;
        }
        const entries = kind === "subjects" ? group.subjects : kind === "lessons" ? parent.lessons : parent.homework;
        const removed = parent.removed || [];
        if (!Array.isArray(entries)) return "STALE_RECORD";
        const linked = entries.some(item => ref(item) === id);
        const deleted = removed.find(row => row.kind === kind && row.id === id);
        const store = kind === "subjects" ? stores.subjectData : kind === "lessons" ? stores.lessonData : stores.homeworkData;
        const itemKey = store.app + ":" + id;
        const subject = kind === "subjects" ? await read<SubjectData>(itemKey, id) : null;
        const record = kind === "subjects" ? subject : await read<{ _id: string; editedAt: number }>(itemKey, id);
        if (!record || restore === linked || (restore ? deleted?._revision : record.editedAt) !== target._revision) {
            return "STALE_RECORD";
        }
        if (subject && !restore) {
            if (subject.homework.length || subject.lessons.length || subject.material?.length) return "SUBJECT_IN_USE";
            if (group.schedule?.some(day => day.hours.some(hour => hour.subjects.map(ref).includes(id)))) return "TIMETABLE";
        }
        const changed = Math.max(now, parent.editedAt + 1);
        await publishLocalChange(key, {
            ...parent, editedAt: changed,
            [kind]: restore ? [...entries, id] : entries.filter(entry => ref(entry) !== id),
            removed: restore ? removed.filter(entry => entry !== deleted)
                : [...removed, { ...target, _revision: changed, removedAt: changed }],
        });
    });
}
