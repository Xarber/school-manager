// SPDX-License-Identifier: AGPL-3.0-only
// The app owns the destinations, icons and translations. Feature modules
// may request a named action, never a URL, a record ID or an executable.
const actions = {
    homework: { path: "/registry/planner?add=homework&from=shortcut", icon: "compose", key: "agenda.ownHomework" },
    calendar: { path: "/calendar", icon: "date", key: "root.tabs.calendar.label" },
    study: { path: "/registry/planner?add=session&from=shortcut", icon: "time", key: "study.new" },
    search: { path: "/ai", icon: "search", key: "root.tabs.ai.label" },
} as const;

export type Shortcut = keyof typeof actions | "registry";
type Source = "launcher" | "notification";
type Entry = { source: "launcher"; id: keyof typeof actions } | { source: "notification"; id: "registry" };

export type FeatureManifest = {
    apiVersion: 1;
    id: string;
    permissions: readonly Source[];
    actions: readonly Entry[];
};

const features: readonly FeatureManifest[] = [
    {
        id: "agenda", apiVersion: 1, permissions: ["launcher"],
        actions: [{ source: "launcher", id: "homework" }, { source: "launcher", id: "calendar" }],
    },
    {
        id: "study", apiVersion: 1, permissions: ["launcher"],
        actions: [{ source: "launcher", id: "study" }, { source: "launcher", id: "search" }],
    },
    {
        id: "registry", apiVersion: 1, permissions: ["notification"],
        actions: [{ source: "notification", id: "registry" }],
    },
];

// Only reviewed modules bundled with School Manager are registered.
// Rebuild the table after a configuration change instead of mutating
// a live subscription. A disabled feature also rejects old queued events.
export function actionRegistry(manifests = features, disabled: ReadonlySet<string> = new Set()) {
    const installed = new Set<string>();
    const allowed = new Map<string, Entry>();
    for (const feature of manifests) {
        if (feature.apiVersion !== 1 || !feature.id || installed.has(feature.id)) {
            throw new Error("Unsupported or duplicate school feature");
        }
        installed.add(feature.id);
        if (disabled.has(feature.id)) continue;
        for (const item of feature.actions) {
            const known = item.source === "launcher"
                ? Object.prototype.hasOwnProperty.call(actions, item.id)
                : item.source === "notification" && item.id === "registry";
            if (!known || allowed.has(item.id) || !feature.permissions.includes(item.source)) {
                throw new Error("Invalid school action");
            }
            allowed.set(item.id, { ...item });
        }
    }

    return {
        shortcuts: Array.from(allowed.values()).flatMap(item =>
            item.source === "launcher" ? [{ id: item.id, ...actions[item.id] }] : []),
        resolve(source: Source, id: string) {
            const item = allowed.get(id);
            if (!item || item.source !== source) return null;
            return item.source === "notification" ? "/registry" as const : actions[item.id].path;
        },
    };
}

export const schoolActions = actionRegistry();
export const shortcutIds = schoolActions.shortcuts.map(item => item.id);

// Siri can launch the app before the router has mounted. Ignore stale
// requests after a restart and accept only the public launcher actions.
export function assistantAction(value: unknown, now = Date.now()) {
    if (typeof value !== "string") return;
    const request = /^(\d{13}):([a-z]+)$/.exec(value);
    if (!request || !schoolActions.resolve("launcher", request[2])) return;
    const started = Number(request[1]);
    if (started <= now && now - started < 120_000) return { id: request[2], expires: started + 120_000 };
}

export function destination(id: string) {
    return schoolActions.resolve(id === "registry" ? "notification" : "launcher", id);
}

export function canOpenShortcut(pathname: string) {
    return pathname !== "/" && !/^\/(welcome|passkeys|modal)(\/|$)/.test(pathname);
}
