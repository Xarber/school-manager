// SPDX-License-Identifier: AGPL-3.0-only
import * as DocumentPicker from "expo-document-picker";
import type { LocalMedia } from "@/data/chatMedia";

export function browserFile(file: Blob, name: string): LocalMedia {
    const uri = URL.createObjectURL(file);
    return { uri, file, name, mimetype: file.type.split(";")[0], size: file.size, dispose: () => URL.revokeObjectURL(uri) };
}

export async function temporaryMedia(bytes: ArrayBuffer, name: string, mimetype: string) {
    return browserFile(new Blob([bytes], { type: mimetype }), name);
}

// Export a fresh image like the native picker. Keep document attachments
// intact when someone has explicitly chosen the original via Files.
async function photo(uri: string) {
    const image = new Image();
    image.src = uri;
    await image.decode();
    const scale = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Cannot process photo");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const file = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", .86));
    if (!file) throw new Error("Cannot export photo");
    return browserFile(file, "Photo.jpg");
}

export async function pickMedia(source: "library" | "files", remaining: number, formats?: string[]): Promise<LocalMedia[]> {
    const library = source === "library";
    const selection = await DocumentPicker.getDocumentAsync({
        type: library ? ["image/*", "video/*"] : formats ?? "*/*", multiple: remaining > 1, base64: false,
    });
    if (selection.canceled) return [];
    const items: LocalMedia[] = [];
    try {
        if (selection.assets.length > remaining) throw new RangeError();
        for (const { uri, file, name } of selection.assets) {
            if (!file) throw new Error("Missing file");
            if (library && !/^(?:image|video)\//.test(file.type)) throw new Error("Unsupported photo");
            items.push(library && file.type.startsWith("image/") ? await photo(uri) : browserFile(file, name));
        }
        return items;
    } catch (error) {
        items.forEach(item => item.dispose());
        throw error;
    } finally {
        for (const item of selection.assets) URL.revokeObjectURL(item.uri);
    }
}
