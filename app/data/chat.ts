import type { MediaDraft } from "./chatMedia";

export type Conversation = { kind: "direct" | "class" | "classFeed" | "school"; target: string; title: string };
export type ChatMedia = { name: string; mimetype: string; size: number; alt: string; sha256: string };
export type Sharing = { maxFiles: number; maxBytes: number; canPublish: boolean };
export type EventDetails = { title: string; date: string; location: string };
export type ChatMessage = {
    announcement?: boolean;
    replyTo?: string;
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

// A participant's permissions can change independently of the record
// revision. Never reuse a row on the strength of the revision alone.
function sameMessage(a: ChatMessage, b: ChatMessage) {
    return a.revision === b.revision && a.createdAt === b.createdAt && a.mine === b.mine &&
        a.canRemove === b.canRemove && a.removed === b.removed && a.announcement === b.announcement &&
        a.username === b.username && a.text === b.text && a.replyTo === b.replyTo && a.event?.title === b.event?.title &&
        a.event?.date === b.event?.date && a.event?.location === b.event?.location &&
        a.media?.length === b.media?.length && (!a.media || a.media.every((file, index) => {
            const other = b.media![index];
            return file.sha256 === other.sha256 && file.size === other.size && file.name === other.name &&
                file.mimetype === other.mimetype && file.alt === other.alt;
        }));
}

// Keep an index only as long as the immutable list is alive. An unchanged
// poll should cost one page of comparisons, even in a long conversation.
const histories = new WeakMap<ChatMessage[], Map<string, ChatMessage>>();

export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]) {
    const saved = histories.get(current);
    let byId = saved ?? new Map(current.map(item => [messageKey(item), item]));
    for (const item of incoming) {
        const key = messageKey(item);
        const previous = byId.get(key);
        // An older page can arrive after a moderator removed a message.
        if (previous && (previous.revision > item.revision ||
            (previous.revision === item.revision && (previous.removed || sameMessage(previous, item))))) continue;
        if (byId === saved) byId = new Map(saved);
        byId.set(key, item);
    }
    if (byId === saved) return current;
    const messages = [...byId.values()].sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
    histories.set(messages, byId);
    return messages;
}

export type MessagePage = {
    messages: ChatMessage[];
    nextCursor?: string | null;
    sharing?: Sharing;
    events?: ChatMessage[];
    slowPolling?: boolean;
};
type Preview = Pick<ChatMessage, "id" | "revision" | "mine" | "text" | "username" | "removed"> & { mediaKind?: string };
export type ThreadState = {
    draft: string;
    draftId?: string;
    replyTo?: string;
    attachments?: MediaDraft;
    lastMessage?: number;
    lastEvent?: string;
    preview?: Preview;
};
export type ThreadChange = Partial<ThreadState> | { calendar: ChatMessage[] } | { withdrawnEvent: string } | null;
export type InboxEntry = Conversation & { unavailable?: boolean };

export function threadKey(room: InboxEntry) {
    return (room.unavailable ? "unlinked" : room.kind) + ":" + room.target;
}

// Show a short excerpt only for rooms the user has opened. Don't make
// additional requests or keep a copy of the message history in the inbox.
export function activityFor(message: ChatMessage) {
    const { createdAt, id, revision, mine, removed } = message;
    const preview: Preview = { id: messageKey(message), revision, mine, removed };
    if (!removed) {
        preview.username = message.username;
        preview.text = Array.from((message.event?.title || message.text || "").replace(/\s+/gu, " ").trim()).slice(0, 100).join("");
        if (message.media?.length) preview.mediaKind = message.media[0].mimetype.split("/")[0];
    }
    return { lastMessage: createdAt, preview, ...(message.event && { lastEvent: id }) };
}

export function clearPreviews(current: Map<string, ThreadState>) {
    let next = current;
    for (const [key, state] of current) {
        if (!state.preview) continue;
        if (next === current) next = new Map(current);
        next.set(key, { ...state, preview: undefined });
    }
    return next;
}

// A send may finish after the writer left the room and started a new
// draft. Clear only the draft with the matching idempotency key.
export function updateThread(current: Map<string, ThreadState>, key: string, change: ThreadChange, receipt?: string) {
    const previous = current.get(key);
    if (receipt && receipt !== previous?.draftId) return current;
    if (!change) {
        if (!previous) return current;
        const next = new Map(current);
        next.delete(key);
        return next;
    }
    // Events disappear from the calendar without a message tombstone.
    // Only a full calendar or a confirmed deletion can move the clock
    // backwards. A page of older messages is never evidence of deletion.
    if ("calendar" in change || "withdrawnEvent" in change) {
        const id = previous?.lastEvent;
        if (!id) return current;
        if ("calendar" in change ? change.calendar.some(event => event.id === id) : change.withdrawnEvent !== id) {
            return current;
        }
        const next = new Map(current);
        next.set(key, { ...previous, lastMessage: undefined, preview: undefined, lastEvent: undefined });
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
        updated.lastEvent = previous?.lastEvent;
    } else if (change.lastMessage !== undefined) {
        updated.lastEvent = change.lastEvent;
    }
    const next = new Map(current);
    next.set(key, updated);
    return next;
}

export function inboxRows(rooms: InboxEntry[], activity: ReadonlyMap<string, Pick<ThreadState, "lastMessage">>, search: string) {
    const query = search.trim().replace(/^@/, "").toLowerCase();
    const recent: { room: InboxEntry; time: number }[] = [];
    const other: InboxEntry[] = [];
    for (const room of rooms) {
        if (query && !room.title.toLowerCase().includes(query)) continue;
        const time = activity.get(threadKey(room))?.lastMessage;
        if (time) recent.push({ room, time });
        else other.push(room);
    }
    // Keep directory order for unopened conversations. Look up each
    // timestamp once, outside the comparator.
    recent.sort((a, b) => b.time - a.time);
    return recent.map(item => item.room).concat(other);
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
    let slowPolling = false;
    const messages: ChatMessage[] = [];
    const seen = new Set<string>();
    for (let index = 0; index < pages; index++) {
        if (cursor) seen.add(cursor);
        const page = await read(cursor);
        if (page.slowPolling === true) slowPolling = true;
        messages.push(...page.messages);
        cursor = page.nextCursor || undefined;
        if (!cursor) break;
        if (seen.has(cursor)) throw new Error("Repeated conversation cursor");
    }
    return { messages: mergeMessages([], messages), cursor, slowPolling };
}
