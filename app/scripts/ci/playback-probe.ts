// SPDX-License-Identifier: AGPL-3.0-only
// This module belongs only to the isolated simulator and emulator client.
import { toByteArray } from "base64-js";
import { createAudioPlayer } from "expo-audio";
import Constants from "expo-constants";
import { File } from "expo-file-system";
import { createVideoPlayer } from "expo-video";
import { temporaryMedia } from "@/utils/localMedia";

type Media = "Voice" | "Video";

// Only the error name crosses the simulator boundary. Don't include local
// paths or decoder messages in the screenshot report.
function failure(name: string, message: string) {
    return Object.assign(new Error(message), { name });
}

async function start(player: { play(): void; currentTime: number; duration: number }, media: Media, ready: () => boolean) {
    // A cold simulator can spend longer loading the file than playing it.
    // Wait for the decoder before starting the separate playhead check.
    for (let attempt = 0; !ready(); attempt++) {
        if (attempt === 240) throw failure(media + "LoadTimeout", "Sample did not load");
        await new Promise(resolve => setTimeout(resolve, 250));
    }

    player.play();
    for (let attempt = 0; attempt < 200; attempt++) {
        const { duration, currentTime } = player;
        if (duration >= .9 && duration < 1.2 && currentTime >= .1 && currentTime <= duration) {
            return Math.round(currentTime * 1000);
        }
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw failure(media + "PlaybackTimeout", "Playback did not advance");
}

async function playVoice(uri: string) {
    const player = createAudioPlayer(uri, { updateInterval: 100 });
    try {
        player.muted = true;
        player.loop = true;
        return await start(player, "Voice", () => player.isLoaded);
    } finally {
        player.remove();
    }
}

async function playVideo(uri: string) {
    const player = createVideoPlayer(uri);
    try {
        player.muted = true;
        player.loop = true;
        const time = await start(player, "Video", () => {
            if (player.status === "error") throw failure("VideoLoadFailed", "Video could not load");
            return player.status === "readyToPlay";
        });
        const [frame] = await player.generateThumbnailsAsync(.25);
        if (!frame) throw failure("VideoFrameMissing", "No video frame");
        try {
            if (frame.width !== 128 || frame.height !== 72) throw failure("VideoFrameSize", "Unexpected video size");
        } finally {
            frame.release();
        }
        return time;
    } finally {
        player.release();
    }
}

async function preview(encoded: string, name: string, type: string, play: (uri: string) => Promise<number>) {
    const file = await temporaryMedia(toByteArray(encoded).slice().buffer, name, type);
    try {
        return await play(file.uri);
    } finally {
        file.dispose();
        if (new File(file.uri).exists) throw new Error("Playback file was not released");
    }
}

export async function checkPlayback(report: (stage: string) => void) {
    const samples = Constants.expoConfig?.extra?.captureSamples;
    if (!samples?.audio || !samples.video) throw new Error("Missing playback samples");
    report("playing voice");
    const audioMs = await preview(samples.audio, "Voice.m4a", "audio/mp4", playVoice);
    report("playing video");
    const videoMs = await preview(samples.video, "Video.mp4", "video/mp4", playVideo);
    return { audioMs, videoMs };
}
