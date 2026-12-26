// SPDX-License-Identifier: AGPL-3.0-only
// These native adapters run with the student's private text. Keep the
// upstream package intact in the lockfile and patch only the installed copy.
const apply = require("./native-source");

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

// The generated classes in 0.10.22 reference a Google-internal annotation
// missing from protobuf-javalite. Use the corrected Android library, keeping
// release shrinking and checks for missing classes enabled.
apply("expo-llm-mediapipe/android/build.gradle",
    "1369c7e2ba7fbf25eee0decbb49de865aca1133eb048c211d36379fe40e84c65",
    "04a062b184436615c9c927c541b0e463206c2ac6cd679b63d3846ab8a28338c2",
    source => source.replace("com.google.mediapipe:tasks-genai:0.10.22", "com.google.mediapipe:tasks-genai:0.10.35"));
