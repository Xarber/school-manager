import { randomUUID } from "expo-crypto";

export const categories = ["feature", "improvement", "bug", "design", "performance", "other"] as const;
export const statuses = ["pending", "approved", "deferred", "progress", "implemented", "rejected"] as const;
export const priorities = ["none", "low", "normal", "high"] as const;
export const project = "Xarber/school-manager";
export const maxBytes = 1_500_000;
export type Status = typeof statuses[number];
export type Decision = "keep" | "replace" | "both";
export type IdeaFields = {
    title: string;
    description: string;
    steps: string;
    category: typeof categories[number];
    priority: typeof priorities[number];
    status: Status;
    reference: string;
    version: string;
};
type Transition = { at: string; status: Status; reference: string; version: string };
export type Idea = IdeaFields & {
    id: string;
    created: string;
    updated: string;
    history: Transition[];
};
export type IdeaFilter = {
    text: string;
    category: Idea["category"] | "all";
    status: Status | "all";
    sort: "updated" | "created" | "priority" | "title";
};
export const initialFilter: IdeaFilter = { text: "", category: "all", status: "all", sort: "updated" };
export const emptyIdea: IdeaFields = {
    title: "", description: "", steps: "", category: "feature", priority: "none", status: "pending", reference: "", version: "",
};

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const iso = (value: string) => typeof value === "string" && Number.isFinite(Date.parse(value))
    && value === new Date(value).toISOString();
const text = (value: string, limit: number) => typeof value === "string" && value.length <= limit && !value.includes("\0");

function validState(value: IdeaFields | Transition) {
    return statuses.includes(value?.status) && text(value.reference, 180) && text(value.version, 48)
        && (value.status !== "implemented" || (!!value.reference.trim() && !!value.version.trim()));
}

export function validIdea(item: Idea) {
    if (!item || !text(item.id, 36) || !uuid.test(item.id) || !text(item.title, 160) || !item.title.trim()
        || !text(item.description, 6000) || !text(item.steps, 4000) || !categories.includes(item.category)
        || !priorities.includes(item.priority) || !validState(item) || !iso(item.created) || !iso(item.updated)
        || item.updated < item.created || !Array.isArray(item.history) || !item.history.length || item.history.length > 200) return false;
    let previous = item.created;
    for (const change of item.history) {
        if (!validState(change) || !iso(change.at) || change.at < previous || change.at > item.updated) return false;
        previous = change.at;
    }
    const last = item.history[item.history.length - 1];
    return last.status === item.status && last.reference === item.reference && last.version === item.version;
}

export function revise(fields: IdeaFields, prior?: Idea, now = new Date()): Idea {
    const { category, priority, status } = fields;
    const updated = new Date(Math.max(now.getTime(), prior ? Date.parse(prior.updated) + 1 : 0)).toISOString();
    const reference = fields.reference.trim();
    const version = fields.version.trim();
    const history = [...(prior?.history || [])];
    if (!prior || prior.status !== status || prior.reference !== reference || prior.version !== version) {
        history.push({ at: updated, status, reference, version });
    }
    const idea: Idea = {
        id: prior?.id || randomUUID(), title: fields.title.trim(), description: fields.description.trim(), steps: fields.steps.trim(),
        category, priority, status, reference, version, created: prior?.created || updated, updated, history,
    };
    if (!validIdea(idea)) throw new Error("Invalid idea.");
    return idea;
}

export function duplicate(idea: Idea) {
    return revise({ ...idea, status: "pending", reference: "", version: "" });
}

export function visibleIdeas(ideas: Idea[], filter: IdeaFilter) {
    const needle = filter.text.trim().toLocaleLowerCase();
    return ideas.filter(item => (filter.category === "all" || item.category === filter.category)
        && (filter.status === "all" || item.status === filter.status)
        && [item.title, item.description, item.steps, item.reference].some(field => field.toLocaleLowerCase().includes(needle)))
        .sort((a, b) => {
            if (filter.sort === "title") return a.title.localeCompare(b.title);
            if (filter.sort === "priority" && a.priority !== b.priority) {
                return priorities.indexOf(b.priority) - priorities.indexOf(a.priority);
            }
            return filter.sort === "created" ? b.created.localeCompare(a.created) : b.updated.localeCompare(a.updated);
        });
}

export function exportIdeas(ideas: Idea[], now = new Date()) {
    const raw = JSON.stringify({
        schemaVersion: 1, application: "School Manager", project, exportedAt: now.toISOString(), ideas,
    }, null, 2);
    if (new TextEncoder().encode(raw).length > maxBytes) throw new Error("Ideas export too large.");
    return raw;
}

// Copy only the documented fields. Extra keys must never be round-tripped
// into an account or included in a subsequent export.
function fieldsOf(item: Idea): Idea {
    const { id, title, description, steps, category, priority, status, reference, version, created, updated } = item;
    return {
        id, title, description, steps, category, priority, status, reference, version, created, updated,
        history: item.history.map(event => ({
            at: event.at, status: event.status, reference: event.reference, version: event.version,
        })),
    };
}

export function validateIdeas(items: unknown): Idea[] {
    if (!Array.isArray(items) || !items.every(validIdea) || new Set(items.map(item => item.id)).size !== items.length) {
        throw new Error("Invalid ideas collection.");
    }
    return items.map(fieldsOf);
}

export function parseIdeas(raw: string): Idea[] {
    if (new TextEncoder().encode(raw).length > maxBytes) throw new Error("Ideas import too large.");
    const data = JSON.parse(raw);
    if (data?.schemaVersion !== 1 || data.application !== "School Manager"
        || (data.project !== undefined && data.project !== project)
        || (data.exportedAt !== undefined && !iso(data.exportedAt))) throw new Error("Invalid project.");
    return validateIdeas(data.ideas);
}

export function compareIdeas(current: Idea[], incoming: Idea[]) {
    const existing = new Map(current.map(item => [item.id, item]));
    const additions: Idea[] = [];
    const conflicts: { current: Idea; incoming: Idea }[] = [];
    for (const item of incoming) {
        const previous = existing.get(item.id);
        if (!previous) additions.push(item);
        else if (JSON.stringify(fieldsOf(previous)) !== JSON.stringify(fieldsOf(item))) {
            conflicts.push({ current: previous, incoming: item });
        }
    }
    return { additions, conflicts, identical: incoming.length - additions.length - conflicts.length };
}

export function mergeIdeas(current: Idea[], incoming: Idea[], decisions: Record<string, Decision>) {
    const { additions, conflicts } = compareIdeas(current, incoming);
    const result = new Map(current.map(item => [item.id, item]));
    for (const item of additions) result.set(item.id, item);
    for (const { incoming: item } of conflicts) {
        if (decisions[item.id] === "replace") result.set(item.id, item);
        if (decisions[item.id] === "both") {
            const id = randomUUID();
            result.set(id, { ...item, id });
        }
    }
    return [...result.values()];
}

export function ideaMarkdown(ideas: Idea[]) {
    // Treat descriptions as plain text in exported Markdown.
    const quote = (value: string) => value.replace(/[\\\x60*_[\]<>#()!|]/g, "\\$&").replace(/\n/g, "\n> ");
    return ideas.map(item => [
        "## " + quote(item.title), [item.category, item.priority, item.status].join(" · "),
        "> " + quote(item.description), item.steps && "> " + quote(item.steps),
        item.reference && quote(item.reference + " · " + item.version),
        item.updated + " · " + item.id,
    ].filter(Boolean).join("\n\n")).join("\n\n---\n\n");
}
