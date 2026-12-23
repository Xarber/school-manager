import { Platform } from "react-native";
import { check, LocalModel } from "./modelTypes";

export const localModel: LocalModel = {
    async status() {
        if (parseInt(String(Platform.Version), 10) < 26) return "unsupported";
        const apple = await import("react-native-apple-llm");
        return await apple.isFoundationModelsEnabled() === "available" ? "ready" : "unsupported";
    },
    async generate({ instructions, prompt }, signal) {
        const { AppleLLMSession } = await import("react-native-apple-llm");
        check(signal);
        const session = new AppleLLMSession();
        try {
            if (!await session.configure({ instructions })) throw new Error("Model unavailable");
            check(signal);
            const result = await session.generateText({ prompt });
            check(signal);
            return result;
        } finally {
            session.dispose();
        }
    },
};
