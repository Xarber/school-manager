import { Platform } from "react-native";
import { check, LocalModel } from "./modelTypes";

// The native module owns one session, even with multiple JS wrappers.
let busy = false;

export const localModel: LocalModel = {
    async status() {
        if (parseInt(String(Platform.Version), 10) < 26) return "unsupported";
        const apple = await import("react-native-apple-llm");
        return await apple.isFoundationModelsEnabled() === "available" ? "ready" : "unsupported";
    },
    async generate({ instructions, prompt }, signal) {
        const { AppleLLMSession } = await import("react-native-apple-llm");
        check(signal);
        if (busy) throw new Error("Model busy");
        const session = new AppleLLMSession();
        busy = true;
        try {
            if (!await session.configure({ instructions })) throw new Error("Model unavailable");
            check(signal);
            const result = await session.generateText({ prompt });
            check(signal);
            return result;
        } finally {
            try {
                await session.reset();
            } finally {
                busy = false;
                session.dispose();
            }
        }
    },
};
