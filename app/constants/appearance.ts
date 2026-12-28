import type { Scheme, Theme } from "./colors";

export const publicThemes = ["system", "light", "dark", "schoolmanager"] as const;
export type ThemeGrant = { name: "rainbow" } | { name: "redgradient"; id: string };
const schemes = [...publicThemes.slice(1), "exams", "rainbow", "redgradient"];
export type Preference = Scheme | "system";
export type AppearanceOptions = { theme?: Preference; accent?: string; tintBackground?: boolean };
export type Palette = Theme & { link: string; fieldBorder: string; scheme?: Scheme };

// The private preference is independent of the service assignment. Old
// versions offered restricted themes as ordinary radio buttons.
export function activeTheme(preference: unknown, grant?: ThemeGrant | null): Preference {
    if (grant?.name === "rainbow" || (grant?.name === "redgradient" && grant.id)) return grant.name;
    return publicThemes.find(key => key === preference) ?? (preference === "exams" ? "exams" : "system");
}

export function iconName(theme?: Scheme) {
    switch (theme) {
        case "rainbow": return "IconRainbow";
        case "exams": return "IconExams";
        case "redgradient": return "IconRedgradient";
        default: return null;
    }
}

export const accents = {
    blue: "#135bb6",
    violet: "#6644b8",
    teal: "#057361",
    brown: "#955214",
    rose: "#b02152",
} as const;

export function schemeFor(value: unknown, system: "light" | "dark"): Scheme {
    return schemes.some(item => item === value) ? value as Scheme : system;
}

export function accentColor(input: unknown): string | undefined {
    if (typeof input !== "string") return;
    const hex = input.trim().replace(/^#/, "");
    return /^[a-f0-9]{6}$/i.test(hex) ? "#" + hex.toLowerCase() : undefined;
}

export type SavedTheme = {
    name: string;
    theme: typeof publicThemes[number];
    accent: string;
    tintBackground: boolean;
};

export const themeLimit = 12;
export const themeName = (name: string) => name.trim().normalize("NFC").toLowerCase();

export function namedAppearance(name: string, value: AppearanceOptions): SavedTheme | undefined {
    const label = name.trim();
    const theme = publicThemes.find(key => key === value.theme);
    if (!theme || !label || label.length > 36 || /[\p{Cc}\p{Cf}]/u.test(label)) return;
    const accent = value.accent === "" ? "" : accentColor(value.accent);
    if (accent === undefined || typeof value.tintBackground !== "boolean") return;
    return { name: label, theme, accent, tintBackground: value.tintBackground };
}

// Keep a damaged collection intact for recovery. Never copy unknown
// fields from stored data into live preferences when applying a look.
export function readThemes(value: unknown) {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > themeLimit) return null;
    const themes: SavedTheme[] = [];
    const names = new Set<string>();
    for (const item of value) {
        if (!item || typeof item.name !== "string") return null;
        const entry = namedAppearance(item.name, item);
        const key = themeName(item.name);
        if (!entry || names.has(key)) return null;
        names.add(key);
        themes.push(entry);
    }
    return themes;
}

function channels(hex: string) {
    return [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16));
}

function mix(hex: string, value: number, weight: number) {
    return "#" + channels(hex).map(channel =>
        Math.round(channel + (value - channel) * weight).toString(16).padStart(2, "0")).join("");
}

function luminance(hex: string) {
    const [r, g, b] = channels(hex).map(value => value / 255)
        .map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
    const high = luminance(a);
    const low = luminance(b);
    return (Math.max(high, low) + 0.05) / (Math.min(high, low) + 0.05);
}

// Buttons have white labels even in dark mode. Text links need a different
// shade on dark glass. Adjust the visible colors without changing the saved hue.
function legible(input: string, against: string, target: number) {
    for (let step = 0; step < 20; step++) {
        const color = mix(input, target, step / 20);
        if (contrast(color, against) >= 4.5) return color;
    }
    return mix(input, target, 1);
}

export function palette(base: Theme, options: AppearanceOptions): Palette {
    const dark = base.type === "dark";
    const special = options.theme && ["rainbow", "exams", "redgradient"].includes(options.theme);
    const color = special ? accentColor(base.primary) ?? accents.blue : accentColor(options.accent) ?? accents.blue;
    const primary = legible(color, "#ffffff", 0);
    const link = options.theme === "rainbow" ? legible(color, "#7b7be6", 0)
        : dark ? legible(color, "#384e68", 255) : legible(color, "#dce1ea", 0);
    const scheme = options.theme;
    const tint = options.tintBackground && (!scheme || ["system", "dark", "light"].includes(scheme));
    const gradient = tint ? {
        colors: [mix(color, dark ? 0 : 255, dark ? 0.8 : 0.9), dark ? "#090c12" : "#ffffff"] as [string, string],
        start: { x: 0, y: 0 }, end: { x: 1, y: 1 },
    } : base.appThemeGradient;

    // Field boundaries need to read against both the input and the card.
    // The disabled tint is intentionally much softer than this stroke.
    const fieldBorder = dark ? "#9aa8bc" : "#687284";
    return { ...base, primary, link, fieldBorder, appThemeGradient: gradient };
}
