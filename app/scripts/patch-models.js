// SPDX-License-Identifier: AGPL-3.0-only
// These native adapters run with the student's private text. Keep the
// upstream package intact in the lockfile and patch only the installed copy.
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { createHash } = require("node:crypto");

function apply(file, original, reviewed, change) {
    const path = join(__dirname, "../node_modules", file);
    const digest = source => createHash("sha256").update(source).digest("hex");
    const source = readFileSync(path, "utf8");
    if (digest(source) === reviewed) return;
    if (digest(source) !== original) throw new Error("Review native model adapter changes in " + file);
    const next = change(source);
    if (digest(next) !== reviewed) throw new Error("Check native model adapter replacements in " + file);
    if (process.argv.includes("--check")) throw new Error("Missing model privacy fix in " + file);
    writeFileSync(path, next);
}

apply("react-native-apple-llm/ios/AppleLLMModule.swift",
    "820631a2be7f48997db96a0b5e4ffcb360453b93ad48b9eea9a56826214e990c",
    "5406564675eb33c5be5b724798f64350b51d4185b6811e1c772a4fb495f40242",
    source => source.replace(/^ *print\("result: .*?\n/gm, "")
        .replaceAll('options["shouldStream"] != nil', 'options["shouldStream"] as? Bool == true')
        // Foundation Models can also throw cancellation or system errors.
        .replaceAll("handleGeneratedError(error as! LanguageModelSession.GenerationError)",
            '(error as? LanguageModelSession.GenerationError).map(handleGeneratedError) ?? "Generation interrupted"'));

apply("expo-llm-mediapipe/android/src/main/java/expo/modules/llmmediapipe/ExpoLlmMediapipeModule.kt",
    "3688229c45b0f362413a88ec6d0df045c9ed832b07237920b1b368f2fe2de1a2",
    "fea11254cbd36de9c9788254d970e9359bcb988f34b7a404973d66d61d05969c",
    source => source.replaceAll(' with prompt: ${prompt.take(30)}...', "")
        .replace('Creating model from path: $modelPath', "Creating local model")
        .replace('Generation error: ${e.message}', "Generation failed"));
