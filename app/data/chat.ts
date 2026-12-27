import type { MediaDraft } from "./chatMedia";

export type Conversation = { kind: "direct" | "class" | "school"; target: string; title: string };
export type ChatMedia = { name: string; mimetype: string; size: number; alt: string; sha256: string };
export type Sharing = { maxFiles: number; maxBytes: number; canPublish: boolean };
export type EventDetails = { title: string; date: string; location: string };
export type ChatMessage = {
    announcement?: boolean;
    event?: EventDetails;
    media?: ChatMedia[];
    id: string;
    revision: number;
    username?: string;
    text?: string;
    createdAt: number;
    mine: boolean;
    removed?: boolean;
    canRemove: boolean;
};

export function messageKey(item: ChatMessage) {
    return item.event ? "event:" + item.id : item.id;
}

export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]) {
    const byId = new Map(current.map(item => [messageKey(item), item]));
    for (const item of incoming) {
        const previous = byId.get(messageKey(item));
        // An older page can arrive after a moderator removed a message.
        if (!previous || previous.revision < item.revision || previous.revision === item.revision && !previous.removed) {
            byId.set(messageKey(item), item);
        }
    }
    return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
}

export type MessagePage = { messages: ChatMessage[]; nextCursor?: string | null; sharing?: Sharing; events?: ChatMessage[] };
type Preview = Pick<ChatMessage, "id" | "revision" | "mine" | "text" | "username" | "removed"> & { mediaKind?: string };
export type ThreadState = { draft: string; draftId?: string; attachments?: MediaDraft; lastMessage?: number; preview?: Preview };
export type InboxEntry = Conversation & { unavailable?: boolean };

export function threadKey(room: InboxEntry) {
    return (room.unavailable ? "unlinked" : room.kind) + ":" + room.target;
}

// Show a short excerpt only for rooms the user has opened. Don't make
// additional requests or keep a copy of the message history in the inbox.
export function activityFor(message: ChatMessage) {
    const { createdAt, id, revision, mine, removed } = message;
    const preview: Preview = { id, revision, mine, removed };
    if (!removed) {
        preview.username = message.username;
        preview.text = Array.from((message.event?.title || message.text || "").replace(/\s+/gu, " ").trim()).slice(0, 100).join("");
        if (message.media?.length) preview.mediaKind = message.media[0].mimetype.split("/")[0];
    }
    return { lastMessage: createdAt, preview };
}

export function clearPreviews(current: Map<string, ThreadState>) {
    const next = new Map(current);
    for (const [key, state] of next) {
        if (state.preview) next.set(key, { ...state, preview: undefined });
    }
    return next;
}

// A send may finish after the writer left the room and started a new
// draft. Clear only the draft with the matching idempotency key.
export function updateThread(current: Map<string, ThreadState>, key: string, change: Partial<ThreadState> | null, receipt?: string) {
    const previous = current.get(key);
    if (receipt && receipt !== previous?.draftId) return current;
    const next = new Map(current);
    if (!change) {
        next.delete(key);
        return next;
    }
    const latest = previous?.lastMessage ?? 0;
    const incoming = change.preview;
    const old = previous?.preview;
    const ignore = change.lastMessage !== undefined && (change.lastMessage < latest ||
        (change.lastMessage === latest && (!incoming || (incoming.id === old?.id && incoming.revision <= old.revision))));
    if (ignore && change.draft === undefined) return current;
    const updated = { draft: "", ...previous, ...change };
    if (ignore) {
        updated.lastMessage = latest;
        updated.preview = old;
    }
    next.set(key, updated);
    return next;
}

export function inboxRows(rooms: InboxEntry[], activity: ReadonlyMap<string, ThreadState>, search: string) {
    const query = search.trim().replace(/^@/, "").toLowerCase();
    const latest = (room: Conversation) => activity.get(threadKey(room))?.lastMessage ?? 0;
    // Keep the directory order for conversations we haven't opened.
    return rooms.filter(room => room.title.toLowerCase().includes(query))
        .sort((a, b) => latest(b) - latest(a));
}

export function initials(name: string) {
    const words = name.trim().replace(/^@/, "").split(/[\s._-]+/u).filter(Boolean);
    const first = (word = "") => Array.from(word)[0] || "";
    return (first(words[0]) + (words.length > 1 ? first(words[words.length - 1]) : "")).toUpperCase();
}

export function sameDay(time: number, other: number) {
    return new Date(time).toDateString() === new Date(other).toDateString();
}

export function grouped(item: ChatMessage, neighbour?: ChatMessage) {
    if (!neighbour || item.removed || neighbour.removed || item.mine !== neighbour.mine) return false;
    if (!item.mine && (!item.username || item.username !== neighbour.username)) return false;
    return Math.abs(item.createdAt - neighbour.createdAt) < 5 * 60_000
        && sameDay(item.createdAt, neighbour.createdAt);
}

// Service records are paginated by key. A reply can land after the first
// page. Bound explicit reads, then carry on from the cursor on the next poll.
export async function readMessages(read: (cursor?: string) => Promise<MessagePage>, start?: string, pages = 3) {
    let cursor = start;
    let messages: ChatMessage[] = [];
    const seen = new Set<string>();
    for (let index = 0; index < pages; index++) {
        if (cursor) seen.add(cursor);
        const page = await read(cursor);
        messages = mergeMessages(messages, page.messages);
        cursor = page.nextCursor || undefined;
        if (!cursor) break;
        if (seen.has(cursor)) throw new Error("Repeated conversation cursor");
    }
    return { messages, cursor };
}
