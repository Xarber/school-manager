// SPDX-License-Identifier: AGPL-3.0-only
import type { ChatMessage, Conversation, Sharing } from "./chat";
import { mergeMessages } from "./chat";

export type Publication = "message" | "announcement" | "event";
export type LocalMedia = {
    uri: string;
    name: string;
    mimetype: string;
    size: number;
    alt?: string;
    file?: Blob;
    dispose: () => void;
};

export type MediaDraft = {
    type: Publication;
    files: LocalMedia[];
    title: string;
    location: string;
    date: Date;
};

// Keep local files alive across room changes. Editing alt text creates a
// new descriptor, while the actual file and its cleanup handle stay put.
export function retainDrafts(previous: Set<() => void>, drafts: Iterable<{ attachments?: MediaDraft }>) {
    const next = new Set<() => void>();
    for (const draft of drafts) {
        for (const file of draft.attachments?.files ?? []) next.add(file.dispose);
    }
    for (const release of previous) if (!next.has(release)) release();
    return next;
}

export const maxVoiceSeconds = 120;

export function elapsed(seconds: number) {
    const time = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
    return Math.floor(time / 60) + ":" + String(time % 60).padStart(2, "0");
}

export function fileSize(bytes: number) {
    return bytes < 1024 * 1024 ? Math.max(1, Math.ceil(bytes / 1024)) + " KB"
        : (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

export function selectionError(files: Pick<LocalMedia, "size">[], limits: Sharing) {
    if (files.length > limits.maxFiles) return "count";
    if (files.some(file => !Number.isSafeInteger(file.size) || file.size <= 0)) return "invalid";
    if (files.reduce((total, file) => total + file.size, 0) > limits.maxBytes) return "size";
}

// School calendar entries are a complete snapshot. Chat history, by
// contrast, arrives one page at a time and must retain the other pages.
export function updateTimeline(previous: ChatMessage[], messages: ChatMessage[], events?: ChatMessage[]) {
    if (!events) return mergeMessages(previous, messages);
    const calendar = new Set(events.map(entry => entry.id));
    const missing = (entry: ChatMessage) => entry.event && !calendar.has(entry.id);
    const retained = previous.some(missing) ? previous.filter(entry => !missing(entry)) : previous;
    return mergeMessages(retained, [...messages, ...events]);
}

export function publicationFields(room: Conversation, text: string, type: Publication,
    event?: ChatMessage["event"], replyTo?: string) {
    return {
        kind: room.kind, target: room.target, type, text, event,
        ...(replyTo && room.kind === "classFeed" && { replyTo }),
    };
}

export function publicationBody(room: Conversation, id: string, text: string, type: Publication,
    files: LocalMedia[], event?: ChatMessage["event"], replyTo?: string) {
    return attachPublication({ ...publicationFields(room, text, type, event, replyTo), id }, files);
}

export function attachPublication(fields: object, files: Omit<LocalMedia, "dispose">[]) {
    const post = { ...fields, descriptions: files.map(item => item.alt || "") };
    if (!files.length) return post;
    const body = new FormData();
    body.append("post", JSON.stringify(post));
    for (const { file, uri, name, mimetype } of files) {
        if (file) body.append("file", file, name);
        else body.append("file", { uri, name, type: mimetype } as unknown as Blob);
    }
    return body;
}
