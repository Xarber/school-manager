export type Visit = { entered: boolean; introduced: boolean };
export type Entry = "landing" | "tour" | "home";
export const enteredKey = "schoolmanager.web.entered";
export const introductionKey = "schoolmanager.introduction.completed";

// A bookmarked lesson or a sign-in callback bypasses this route entirely.
// Returning to the landing page never revokes the first-visit preference.
export function firstScreen(visit: Visit, web: boolean, existing: boolean, replay?: Entry): Entry {
    if (replay === "tour") return "tour";
    if (web && (replay === "landing" || !visit.entered && !existing && !visit.introduced)) return "landing";
    return visit.introduced || existing ? "home" : "tour";
}
