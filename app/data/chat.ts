export type Conversation = { kind: "direct" | "class" | "school"; target: string; title: string };
export type ChatMessage = {
    id: string;
    revision: number;
    username?: string;
    text?: string;
    createdAt: number;
    mine: boolean;
    removed?: boolean;
    canRemove: boolean;
};

export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]) {
    const byId = new Map(current.map(item => [item.id, item]));
    for (const item of incoming) {
        const previous = byId.get(item.id);
        // An older page can arrive after a moderator removed a message.
        if (!previous || previous.revision < item.revision || previous.revision === item.revision && !previous.removed) {
            byId.set(item.id, item);
        }
    }
    return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
}
