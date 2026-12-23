import { developer } from "./developerMode";

const sections = ["classes", "users", "personal", "chat", "notifications", "account", "schools",
    "management", "resources", "family", "invitation", "auth", "passkeys", "hosting"] as const;

type Section = typeof sections[number] | "other";
export type RequestEvent = { time: number; section: Section; action: "read" | "write"; status: number | null; duration: number };

let events: RequestEvent[] = [];
developer.subscribe(() => { if (!developer.current()) events = []; });

// Never retain paths, identifiers, query strings, headers, response data or
// exception messages. Start and stop recording with the temporary session.
export function trackRequest(url: URL, method?: string) {
    if (!developer.current()) return;
    const key = url.pathname.split("/")[2];
    const section = sections.find(item => item === key) || "other";
    const start = Date.now();
    const action = !method || method === "GET" ? "read" : "write";
    const target = events;
    return (status: number | null) => {
        if (target !== events || !developer.current()) return;
        const time = Date.now();
        target.unshift({ section, action, status, time, duration: Math.max(0, time - start) });
        if (target.length > 50) target.pop();
    };
}

export function recentRequests() {
    return events.map(event => ({ ...event }));
}
