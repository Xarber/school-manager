// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback } from "react";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { localFile } from "./localMedia";

export function useVoiceCapture() {
    const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

    return useCallback(async (signal: AbortSignal) => {
        if (!(await requestRecordingPermissionsAsync()).granted || signal.aborted) throw new Error("Microphone unavailable");
        const restore = () => setAudioModeAsync({ allowsRecording: false }).catch(() => {});
        try {
            await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
            await recorder.prepareToRecordAsync();
            if (signal.aborted) throw new Error("Recording cancelled");
            recorder.record();
        } catch (error) {
            await recorder.stop().catch(() => {});
            await restore();
            throw error;
        }

        return async () => {
            try {
                await recorder.stop();
                if (!recorder.uri) throw new Error("No recording");
                return localFile(recorder.uri, "Voice.m4a", "audio/mp4");
            } finally {
                await restore();
            }
        };
    }, [recorder]);
}
