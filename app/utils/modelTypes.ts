import type { studyPrompt } from "@/data/study";

export type Prompt = ReturnType<typeof studyPrompt>;
export type ModelState = "ready" | "missing" | "unsupported";
export type LocalModel = {
    status: () => Promise<ModelState>;
    generate: (input: Prompt, signal: AbortSignal) => Promise<string>;
    install?: (digest: string) => Promise<boolean>;
    remove?: () => Promise<void>;
};

export function check(signal: AbortSignal) {
    if (signal.aborted) throw new Error("Cancelled");
}
