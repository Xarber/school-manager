// SPDX-License-Identifier: AGPL-3.0-only
import { normalizeText, type Activity } from "./agenda";
import type { ChatMessage } from "./chat";
import type { ComunicationData } from "./datamanager";
import { assignSeat } from "./examSeats";
import { samples } from "./samples";
import { postLimit } from "./schoolPost";

export const sampleStudent = "sample:self";
export type SampleChannel = "chat" | "feed" | "posts";
const oral = "sample:oral";

// The screen owns this entire session. There is deliberately no account,
// storage adapter, upload handle or send queue attached to the class.
export function sampleClass(translate: (key: string) => string) {
    const { day, agenda, schedule, messages, posts, feedTime } = samples(translate);
    const items = agenda.items.map(item => item.kind === "exam" && item.subjectid === "sample:physics"
        ? { ...item, id: oral } : item);
    const exam = items.find(item => item.id === oral)!;
    const chat: ChatMessage[] = messages.map(message => ({ ...message, media: undefined }));
    const discussion: ChatMessage[] = [
        { id: "sample:rulers", username: "lea", text: translate("rulers"), replyTo: "sample:materials" },
        { id: "sample:materials", username: "nico", text: translate("materials") },
        { id: "sample:groups", username: "fisica", text: translate("groups") },
    ].map((item, index) => ({
        ...item, revision: 1, createdAt: feedTime - (index + 1) * 60000, mine: false, canRemove: false,
    }));

    // Informational notices only. A real confirmation would load the
    // signed-in student's private answers and delivery queue.
    const notices: ComunicationData[] = [
        { _id: "sample:lab", title: translate("lab"), content: translate("labNotice") },
        { _id: "sample:concert", title: translate("concertTitle"), content: translate("concertNotice") },
    ].map((entry, index) => ({
        ...entry, date: undefined, time: undefined, urgency: "low", requiresConfirmation: false, confirmationType: "accept",
        sender: "sample:teacher", addedAt: index ? "2027-04-09T08:30:00Z" : "2027-04-12T08:30:00Z", editedAt: 0,
        responses: [], material: [],
    }));
    const current = schedule.dates.find(slot => slot.students.includes(sampleStudent));

    // The sample calendar and the seat picker must agree, even when the
    // example timetable changes.
    if (current) exam.date = new Date(current.day);
    return {
        day, selected: day, subjects: agenda.subjects, schedule, exam,
        items: chronological(current ? items : items.filter(item => item !== exam)),
        chat, feed: posts, posts: discussion, notices, feedTime, next: 1,
    };
}

export type SampleClass = ReturnType<typeof sampleClass>;
export type SampleWork = { type: "lesson" | "homework"; subject: string; title: string; date: Date };

export type SampleChange = SampleWork
    | { type: "day"; date: Date }
    | { type: "subject"; name: string }
    | { type: "complete"; id: string }
    | { type: "book"; when: string | null }
    | { type: "publish"; channel: SampleChannel; text: string; replyTo?: string }
    | { type: "remove"; channel: SampleChannel; id: string };

function chronological(items: Activity[]) {
    return items.sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function newSubject(state: SampleClass, name: string) {
    const label = normalizeText(name);
    return !!label && !state.subjects.some(subject => normalizeText(subject.name) === label);
}

export function changeSample(state: SampleClass, change: SampleChange): SampleClass {
    const id = "sample:added:" + state.next;
    const next = state.next + 1;
    switch (change.type) {
        case "day":
            return { ...state, selected: change.date };
        case "subject": {
            if (!newSubject(state, change.name)) return state;
            const subject = { _id: id, name: change.name.trim() };
            return { ...state, subjects: [...state.subjects, subject], next };
        }
        case "lesson":
        case "homework": {
            const subject = state.subjects.find(row => row._id === change.subject);
            const title = change.title.trim();
            if (!subject || !title || !Number.isFinite(change.date.getTime())) return state;
            const item: Activity = {
                id, kind: change.type, date: change.date, title, description: "", completed: false,
                subjectid: subject._id, subject: subject.name,
            };
            return { ...state, items: chronological([...state.items, item]), selected: item.date, next };
        }
        case "complete":
            return { ...state, items: state.items.map(item => item.id === change.id && item.kind === "homework"
                ? { ...item, completed: !item.completed } : item) };
        case "book": {
            const schedule = assignSeat(state.schedule, sampleStudent, change.when);
            if (!schedule) return state;
            const items = state.items.filter(item => item.id !== oral);
            const selected = change.when ? new Date(change.when) : state.selected;
            if (change.when) items.push({ ...state.exam, date: selected });
            schedule._revision++;
            return { ...state, schedule, items: chronological(items), selected };
        }
        case "publish": {
            const { channel, replyTo } = change;
            const text = change.text.trim();
            const rows = state[channel];
            if (!text || text.length > postLimit) return state;
            if (replyTo && (channel !== "posts" || !rows.some(item => item.id === replyTo))) return state;
            const recent = channel === "chat" ? rows.at(-1) : rows[0];
            const createdAt = Math.max(state.feedTime, recent?.createdAt ?? 0) + 60000;
            const item: ChatMessage = {
                id, revision: 1, username: "group.4b", text, createdAt, replyTo, mine: true, canRemove: true,
            };
            return channel === "chat"
                ? { ...state, chat: [...rows, item], next }
                : { ...state, [channel]: [item, ...rows], feedTime: createdAt, next };
        }
        case "remove":
            return { ...state, [change.channel]: state[change.channel].filter(item => item.id !== change.id || !item.canRemove) };
    }
}
