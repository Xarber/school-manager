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

export type SchoolReport = { id: string; revision: number; requestId: string; domain: string };
export type SchoolDirectory = { schools: School[]; admin: boolean; reports?: SchoolReport[] };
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

export function schoolAddress(address: string, domain?: string) {
    const email = address.trim().toLowerCase();
    const [local, suffix, extra] = email.split("@");
    if (email.length > 254 || !local || !suffix || extra !== undefined || /\s/.test(email)) return false;
    if (local.startsWith(".") || local.endsWith(".") || email.includes("..")) return false;
    if (domain && suffix !== domain) return false;
    return suffix.includes(".") && suffix.split(".").every(label =>
        !!label && label.length <= 63 && !/^-|-$|[/:?#%\\]/.test(label));
}

export function validSchoolCode(value: string) {
    return typeof value === "string" && /^[a-zA-Z0-9_-]{24}$/.test(value);
}

// Only the manual entry form allows spaces. Keep the opaque QR payload
// case sensitive and preserve both '-' and '_' when copying the groups.
export function badgeInput(value: string) {
    return value.replace(/[ \t\r\n]/g, "");
}

export function badgeGroups(code: string) {
    return validSchoolCode(code) ? code.match(/.{4}/g)!.join(" ") : "";
}

export type SchoolPerson = { name: string; surname: string; username?: string };

export function schoolPerson({ name, surname, username }: SchoolPerson) {
    return [name, surname, username && "@" + username].filter(Boolean).join(" ");
}
