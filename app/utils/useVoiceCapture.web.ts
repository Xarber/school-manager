// SPDX-License-Identifier: AGPL-3.0-only
import { browserFile } from "./localMedia.web";

// Keep the stream handle so a cancelled permission prompt or a failing
// encoder cannot leave the browser recording in the background.
async function start(signal: AbortSignal) {
    const format = ["audio/mp4;codecs=mp4a.40.2", "audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"]
        .find(type => MediaRecorder.isTypeSupported(type));
    if (!format) throw new Error("Unsupported recorder");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const close = () => stream.getTracks().forEach(track => track.stop());
    try {
        if (signal.aborted) throw new Error("Recording cancelled");
        const recorder = new MediaRecorder(stream, { mimeType: format, audioBitsPerSecond: 128000 });
        const parts: Blob[] = [];
        const type = format.split(";")[0];
        let failed = false;
        recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
        recorder.onerror = () => { failed = true; close(); };
        recorder.start();

        return async () => {
            try {
                if (failed || recorder.state === "inactive") throw new Error("Recorder interrupted");
                await new Promise<void>((resolve, reject) => {
                    recorder.onstop = () => resolve();
                    recorder.onerror = () => reject(new Error("Recording failed"));
                    recorder.stop();
                });
                const ext = type === "audio/mp4" ? "m4a" : type.split("/")[1];
                return browserFile(new Blob(parts, { type }), "Voice." + ext);
            } finally {
                close();
            }
        };
    } catch (error) {
        close();
        throw error;
    }
}

export function useVoiceCapture() {
    return start;
}
