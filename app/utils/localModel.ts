import { check, LocalModel } from "./modelTypes";

type Session = {
    prompt: (content: string, options: { signal: AbortSignal }) => Promise<string>;
    destroy: () => void;
};

type BrowserModel = {
    availability: () => Promise<string>;
    create: (options: { signal: AbortSignal }) => Promise<Session>;
};

function browserModel() {
    return (globalThis as { LanguageModel?: BrowserModel }).LanguageModel;
}

// Never trigger an implicit model download, or fall back to a hosted model.
export const localModel: LocalModel = {
    async status() {
        const model = browserModel();
        return model && await model.availability() === "available" ? "ready" : "unsupported";
    },
    async generate({ instructions, prompt }, signal) {
        const model = browserModel();
        if (!model || await localModel.status() !== "ready") throw new Error("Model unavailable");
        check(signal);
        const session = await model.create({ signal });
        try {
            check(signal);
            return await session.prompt(instructions + "\n" + prompt, { signal });
        } finally {
            session.destroy();
        }
    },
};
