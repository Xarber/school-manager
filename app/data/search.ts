import AsyncStorage from "@react-native-async-storage/async-storage";
import { normalizeText, refId } from "./agenda";
import { localClassId } from "./localClass";
import { cacheKeyFor, ownerScope } from "./outbox";
import type { StoredAccount } from "@/utils/accountStorage";
import type { ClassData, ComunicationData, HomeworkData, LessonData, MaterialData, SubjectData, UserData } from "./datamanager";
import type { Attendance, Grade } from "./register";
import type { Draft } from "./personal";

type Group = "class" | "subject" | "announcement" | "lesson" | "homework" | "exam" | "resource" | "grade" | "attendance";
export type Source = {
    key: string;
    id: string;
    kind: Group | Draft["kind"];
    title: string;
    notes: string;
    classid: string;
    subjectid?: string;
    group?: string;
    subject?: string;
    date?: string;
    personal?: boolean;
    assessment?: string;
    captured?: number;
};

type Reference = string | { _id: string };
function references(...lists: (Reference[] | undefined)[]) {
    const ids = lists.flatMap(list => Array.isArray(list) ? list.filter(Boolean).map(refId) : []);
    return [...new Set(ids.filter(id => typeof id === "string" && /^[a-z0-9_-]{1,120}$/i.test(id)))];
}

function parse(raw: string | null) {
    try {
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

type RecordValue = { _id: string; classid?: string; subjectid?: string; hidden?: boolean; priorityOnly?: boolean; audience?: string[] };

// Follow links from this owner's current classes. Scanning every storage
// key would include disconnected accounts, old drafts and revoked items.
export async function readIndex(prefix: string, account: StoredAccount, user: UserData,
    entries: Draft[], signal?: AbortSignal): Promise<Source[]> {
    if (account.active && (!ownerScope(account) || account.userid !== user.userid)) return [];
    const member = user.userInfo ? refId(user.userInfo) : "";
    const joined = account.active ? references(user.classes) : [];
    const rows: Source[] = [];
    const names = new Map<string, string>();
    const courses = new Map<string, string>();

    for (const classid of new Set([localClassId, ...joined])) {
        if (signal?.aborted) return [];
        const local = classid === localClassId;
        const key = (part: string) => local ? prefix + ":" + part : cacheKeyFor(prefix + ":" + part, account);
        const load = async <T extends RecordValue>(store: string, ids: string[]) => {
            const result: T[] = [];
            for (let index = 0; index < ids.length; index += 50) {
                if (signal?.aborted) return [];
                const batch = ids.slice(index, index + 50);
                const values = await AsyncStorage.multiGet(batch.map(id => key(store + ":" + id)));
                values.forEach(([, raw], position) => {
                    const value = parse(raw);
                    if (value?._id !== batch[position] || value.archived || value.hidden || value.priorityOnly
                        || value.audience?.length || value.onlineOnly || value._loaded === false) return;
                    if (value.classid && value.classid !== classid) return;
                    result.push(value);
                });
            }
            return result;
        };
        const [group] = await load<ClassData>("classData", [classid]);
        if (!group || (!local && !references(group.students, group.teachers).includes(member))) continue;
        names.set(classid, group.name);
        const add = (kind: Group, id: string, title: string, notes: string, subjectid?: string, date?: string,
            report?: Pick<Source, "assessment" | "captured">) => {
            if (typeof title !== "string" || !title.trim()) return;
            rows.push({
                key: kind + "-" + id, kind, id, title, notes: typeof notes === "string" ? notes : "",
                classid, group: group.name, subjectid, subject: subjectid && courses.get(subjectid), date, ...report,
            });
        };
        add("class", classid, group.name, Array.isArray(group.notes) ? group.notes.join("\n") : "");
        const subjects = await load<SubjectData>("subjectData", references(group.subjects));
        const owners = new Map<string, string>();
        for (const subject of subjects) {
            courses.set(subject._id, subject.name);
            const times = Array.isArray(group.schedule) ? group.schedule.flatMap(period =>
                Array.isArray(period?.hours) ? period.hours.filter(hour => references(hour?.subjects).includes(subject._id)
                    && typeof hour.startTime === "string" && typeof hour.endTime === "string")
                    .map(hour => hour.startTime.slice(0, 5) + " – " + hour.endTime.slice(0, 5)) : []) : [];
            add("subject", subject._id, subject.name, [...new Set(times)].join("\n"), subject._id);
            for (const id of references(subject.homework, subject.lessons, subject.material)) owners.set(id, subject._id);
        }
        const linked = (field: "homework" | "lessons" | "material") =>
            references(group[field], ...subjects.map(subject => subject[field]));
        for (const row of await load<LessonData & RecordValue>("lessonData", linked("lessons"))) {
            if (row.subjectid && owners.has(row._id) && row.subjectid !== owners.get(row._id)) continue;
            add(row.isExam ? "exam" : "lesson", row._id, row.title, row.description, owners.get(row._id), row.date + "T" + row.time);
        }
        for (const row of await load<HomeworkData & RecordValue>("homeworkData", linked("homework"))) {
            if (row.subjectid && owners.has(row._id) && row.subjectid !== owners.get(row._id)) continue;
            add("homework", row._id, row.title, row.description, owners.get(row._id), row.dueDate);
        }
        for (const row of await load<ComunicationData>("comunicationData", references(group.comunications))) {
            add("announcement", row._id, row.title, row.content, undefined, row.date);
        }
        for (const row of await load<MaterialData>("materialData", linked("material"))) {
            add("resource", row._id, row.title, row.description, owners.get(row._id));
        }
        if (local || !references(group.students).includes(member)) continue;
        const report = async (kind: string) => parse(await AsyncStorage.getItem(key("register:" + classid + ":" + kind)));
        const grades = await report("grades");
        if (Array.isArray(grades?.rows)) {
            const captured = Number.isFinite(grades.captured) ? grades.captured : undefined;
            for (const row of grades.rows as Grade[]) {
                if (row?.user !== member || !row._id || row.archived || (row.class && row.class !== classid) ||
                    !subjects.some(subject => subject._id === row.subject)) continue;
                const assessment = row.exam ? "exam-" + row.exam : row.homework ? "homework-" + row.homework : undefined;
                add("grade", row._id, row.title, row.description, row.subject, row.addedAt, { assessment, captured });
            }
        }
        const attendance = await report("attendance");
        if (Array.isArray(attendance?.rows)) {
            for (const row of attendance.rows as Attendance[]) {
                if (!row?.date || !row.status) continue;
                add("attendance", classid + "-" + row.date, row.date, row.status, undefined, row.date);
            }
        }
    }
    for (const entry of entries) {
        if (entry.removed) continue;
        rows.push({ key: "private-" + entry.id, kind: entry.kind, personal: true, id: entry.id,
            title: entry.title, notes: entry.description, classid: entry.classid, group: names.get(entry.classid),
            subjectid: entry.subjectid, subject: courses.get(entry.subjectid), date: entry.date });
    }
    return signal?.aborted ? [] : rows;
}

export function searchIndex(rows: Source[], query: string, label: (row: Source) => string) {
    const phrase = normalizeText(query);
    if (!phrase) return [];
    const terms = phrase.split(/\s+/);
    const matches: { score: number; source: Source }[] = [];
    for (const source of rows) {
        const name = normalizeText(source.title);
        const meta = normalizeText([source.group, source.subject, source.date, label(source)].join(" "));
        const content = name + " " + meta + " " + normalizeText(source.notes);
        if (!terms.every(term => content.includes(term))) continue;
        const score = name === phrase ? 4 : name.startsWith(phrase) ? 3 : name.includes(phrase) ? 2 : meta.includes(phrase) ? 1 : 0;
        matches.push({ score, source });
    }
    return matches.sort((a, b) => b.score - a.score || a.source.title.localeCompare(b.source.title)).map(row => row.source);
}

// Spelling suggestions are derived only from actual titles in the index.
export function nearbyTitles(rows: Source[], query: string) {
    const grams = (text: string) => {
        const word = " " + normalizeText(text) + " ";
        const pairs = new Set<string>();
        for (let i = 1; i < word.length; i++) pairs.add(word.slice(i - 1, i + 1));
        return pairs;
    };
    const tokens = grams(query);
    if (tokens.size < 4) return [];
    return rows.map(source => {
        const pairs = grams(source.title);
        const common = [...pairs].filter(pair => tokens.has(pair)).length;
        return { source, similarity: 2 * common / (pairs.size + tokens.size) };
    }).filter(row => row.similarity >= 0.45).sort((a, b) => b.similarity - a.similarity)
        .slice(0, 5).map(row => row.source);
}
