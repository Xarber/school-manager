// Shortcuts are public system UI. Keep titles generic, and always resolve
// actions locally. Never interpret a push payload as a URL or route.
export const shortcutIds = ["homework", "calendar", "study", "search"] as const;
export type Shortcut = typeof shortcutIds[number] | "registry";

export function destination(id: string) {
    switch (id) {
        case "homework": return "/registry/planner?add=homework";
        case "calendar": return "/calendar";
        case "study": return "/registry/planner?add=session";
        case "search": return "/ai";
        case "registry": return "/registry";
        default: return null;
    }
}
