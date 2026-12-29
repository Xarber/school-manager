// SPDX-License-Identifier: AGPL-3.0-only
// Only the isolated mobile runner imports this check. Use its own sample
// capture, without opening a photo library or sending anything to a server.
import { File, Paths } from "expo-file-system";
import type { CaptureDetails } from "@/data/screenshots";
import { digestBytes } from "@/utils/files";
import { prepareLibrary, temporaryMedia } from "@/utils/localMedia";
import { checkPlayback } from "./playback-probe";

export async function checkMedia(details: CaptureDetails, bytes: ArrayBuffer) {
    // The host can report where a stalled simulator stopped without
    // treating a progress marker as a successful media check.
    const progress = new File(Paths.document, "media-step.txt");
    progress.writeSync("reading photo");
    const source = await temporaryMedia(bytes, details.file, "image/png");
    const file = new File(source.uri);
    try {
        const sha256 = await digestBytes(await file.arrayBuffer());
        progress.writeSync("converting photo");
        const [photo] = await prepareLibrary([{
            uri: source.uri, type: "image", width: details.width, height: details.height,
        }], 1);
        const jpeg = new File(photo.uri);
        try {
            const result = new Uint8Array(await jpeg.arrayBuffer());
            if (file.exists || result.byteLength !== photo.size || result[0] !== 0xff || result[1] !== 0xd8 ||
                result.at(-2) !== 0xff || result.at(-1) !== 0xd9) throw new Error("Invalid photo");
        } finally {
            photo.dispose();
        }
        if (jpeg.exists) throw new Error("Photo was not released");
        const playback = await checkPlayback(stage => progress.writeSync(stage));
        progress.writeSync("saving receipt");
        return { source: details.file, sha256, jpegBytes: photo.size, ...playback };
    } finally {
        source.dispose();
    }
}
