import { requireOptionalNativeModule } from "expo-modules-core";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import { check, LocalModel } from "./modelTypes";

type Inference = {
    createModel(path: string, tokens: number, topK: number, temperature: number, seed: number): Promise<number>;
    generateResponse(handle: number, id: number, prompt: string): Promise<string>;
    releaseModel(handle: number): Promise<boolean>;
};

const bridge = requireOptionalNativeModule<Inference>("ExpoLlmMediapipe");
const model = new File(Paths.cache, "school-manager-study.task");
let busy = false;

// A single native inference engine owns this file at a time. Cancelling a
// screen discards late results without freeing a model still running in JNI.
async function exclusive<T>(work: () => Promise<T>) {
    if (busy) throw new Error("Model busy");
    busy = true;
    try {
        return await work();
    } finally {
        busy = false;
    }
}

export const localModel: LocalModel = {
    async status() {
        if (!bridge) return "unsupported";
        return model.exists ? "ready" : "missing";
    },
    install: digest => exclusive(async () => {
        if (!bridge || model.exists || !/^[a-f0-9]{64}$/i.test(digest)) throw new Error("Invalid configuration");
        const selected = await DocumentPicker.getDocumentAsync({
            multiple: false, copyToCacheDirectory: false, base64: false,
        });
        if (selected.canceled) return false;
        const { uri, name, size } = selected.assets[0];
        const staging = new File(Paths.cache, "school-manager-study.partial");
        if (staging.exists) await staging.delete();
        if (!name.toLowerCase().endsWith(".task") || !size || size > Paths.availableDiskSpace - 256 * 1024 ** 2) {
            throw new Error("Check file and free space");
        }
        try {
            await new File(uri).copy(staging);
            if (staging.size !== size || (await staging.digest("SHA-256")).toLowerCase() !== digest.toLowerCase()) {
                throw new Error("Model integrity check failed");
            }
            await staging.move(model);
            return true;
        } finally {
            // move() updates the URI of its receiver.
            const partial = new File(Paths.cache, "school-manager-study.partial");
            if (partial.exists) await partial.delete();
        }
    }),
    remove: () => exclusive(async () => {
        if (model.exists) await model.delete();
    }),
    generate: ({ instructions, prompt }, signal) => exclusive(async () => {
        if (!bridge || !model.exists) throw new Error("Model unavailable");
        check(signal);
        const path = decodeURIComponent(model.uri.replace(/^file:\/\//, ""));
        const handle = await bridge.createModel(path, 2048, 32, 0.4, 17);
        try {
            check(signal);
            // The library previews a short prefix in native diagnostics.
            const prefix = "School Manager local tutoring instructions.\n";
            const result = await bridge.generateResponse(handle, 1, prefix + instructions + "\n" + prompt);
            check(signal);
            return result;
        } finally {
            await bridge.releaseModel(handle);
        }
    }),
};
