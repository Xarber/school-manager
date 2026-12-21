export type School = {
    id: string;
    name: string;
    city: string;
    domain: string;
    joined: boolean;
    staff: boolean;
    canPublish: boolean;
};

export type SchoolDirectory = { schools: School[]; admin: boolean };
export type SchoolEvent = { id: string; title: string; description: string; location: string; date: string; _revision: number };

export function schoolAddress(address: string, domain: string) {
    const parts = address.trim().toLowerCase().split("@");
    return parts.length === 2 && !!parts[0] && !/\s/.test(parts[0]) && parts[1] === domain;
}

export function validSchoolCode(value: string) {
    return /^[a-zA-Z0-9_-]{24}$/.test(value);
}
