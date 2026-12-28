// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback } from "react";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import { localFile } from "./localMedia";

// Audio mode is shared by the whole app. A new room can mount while the
// previous recorder is still preparing or restoring the playback route.
let microphone: { signal: AbortSignal; closed: Promise<void> } | undefined;

async function reserve(signal: AbortSignal) {
    while (microphone) {
        if (!microphone.signal.aborted) throw new Error("Microphone in use");
        await microphone.closed;
    }
    if (signal.aborted) throw new Error("Recording cancelled");
    let release!: () => void;
    const closed = new Promise<void>(resolve => { release = resolve; });
    microphone = { signal, closed };
    return () => {
        microphone = undefined;
        release();
    };
}

export function useVoiceCapture() {
    const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

    return useCallback(async (signal: AbortSignal) => {
        if (!(await requestRecordingPermissionsAsync()).granted || signal.aborted) throw new Error("Microphone unavailable");
        const release = await reserve(signal);
        const restore = async () => {
            try {
                await setAudioModeAsync({ allowsRecording: false });
            } finally {
                release();
            }
        };
        let previous: string | null | undefined;
        const discardPartial = () => {
            // A failed prepare can leave the recorder pointing at the last
            // successful draft. Only this attempt's new file belongs to us.
            try {
                const uri = recorder.uri;
                if (previous !== undefined && uri && uri !== previous) {
                    localFile(uri, "Voice.m4a", "audio/mp4").dispose();
                }
            } catch {
                // The native recorder may already have been released.
            }
        };
        try {
            previous = recorder.uri;
            await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
            if (signal.aborted) throw new Error("Recording cancelled");
            await recorder.prepareToRecordAsync();
            if (signal.aborted) throw new Error("Recording cancelled");
            recorder.record();
        } catch (error) {
            try { await recorder.stop(); } catch { /* Not yet prepared. */ }
            discardPartial();
            await restore().catch(() => {});
            throw error;
        }

        let stopped = false;
        return async () => {
            if (stopped) throw new Error("Recording ended");
            stopped = true;
            try {
                await recorder.stop();
                if (!recorder.uri) throw new Error("No recording");
                return localFile(recorder.uri, "Voice.m4a", "audio/mp4");
            } catch (error) {
                discardPartial();
                throw error;
            } finally {
                await restore().catch(() => {});
            }
        };
    }, [recorder]);
}
