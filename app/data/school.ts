export type School = {
    id: string;
    name: string;
    city: string;
    domain: string;
    joined: boolean;
    suspended?: boolean;
    staff: boolean;
    canPublish: boolean;
};

export type SchoolDirectory = { schools: School[]; admin: boolean };
export type SchoolPanel = "events" | "office" | "documents" | "join" | "badge";

// Keep the last section only while it is still accessible. Office access
// alone never makes events, documents or conversations available.
export function schoolPanel(school: School, previous?: SchoolPanel): SchoolPanel | undefined {
    if (previous === "office" && school.staff) return "office";
    if (school.joined && !school.suspended) {
        return previous === "documents" || previous === "badge" ? previous : "events";
    }
    if (previous === "join" && !school.suspended) return "join";
    if (school.staff) return "office";
    return school.suspended ? undefined : "join";
}

export type SchoolEvent = { id: string; title: string; description: string; location: string; date: string; _revision: number };

export function schoolAddress(address: string, domain: string) {
    const parts = address.trim().toLowerCase().split("@");
    return parts.length === 2 && !!parts[0] && !/\s/.test(parts[0]) && parts[1] === domain;
}

export function validSchoolCode(value: string) {
    return /^[a-zA-Z0-9_-]{24}$/.test(value);
}

export type SchoolPerson = { name: string; surname: string; username?: string };

export function schoolPerson({ name, surname, username }: SchoolPerson) {
    return [name, surname, username && "@" + username].filter(Boolean).join(" ");
}
