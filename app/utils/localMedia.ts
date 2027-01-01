// SPDX-License-Identifier: AGPL-3.0-only
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { File, Paths } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import type { LocalMedia } from "@/data/chatMedia";

function discard(uri: string) {
    // A provider can return the original file. Only discard a private
    // working copy in our own cache, never the source in the photo library.
    try {
        const root = Paths.cache.uri.replace(/\/$/, "") + "/";
        if (!uri.startsWith(root) || decodeURIComponent(uri).split("/").includes("..")) return;
        const file = new File(uri);
        if (file.uri.startsWith(root) && file.exists) file.delete();
    } catch {
        // The system can purge temporary files while the app is suspended.
    }
}

export function localFile(uri: string, name: string, mimetype: string): LocalMedia {
    try {
        const file = new File(uri);
        return { uri, name, mimetype, size: file.size || 0, dispose: () => discard(uri) };
    } catch (error) {
        discard(uri);
        throw error;
    }
}

export async function temporaryMedia(bytes: ArrayBuffer, name: string, mimetype: string) {
    const extension = name.match(/\.[a-z0-9]{1,6}$/i)?.[0] || "";
    const file = new File(Paths.cache, "sm-media-" + randomUUID() + extension);
    try {
        await file.write(new Uint8Array(bytes));
        return localFile(file.uri, name, mimetype);
    } catch (error) {
        discard(file.uri);
        throw error;
    }
}

async function photo(asset: ImagePicker.ImagePickerAsset) {
    if (asset.type === "video") {
        const name = asset.fileName || "Video." + (asset.mimeType === "video/quicktime" ? "mov" : "mp4");
        return localFile(asset.uri, name, asset.mimeType || "video/mp4");
    }
    // A fresh JPEG normalizes HEIC and orientation, and avoids sharing
    // the location metadata attached to the original camera image.
    const context = ImageManipulator.manipulate(asset.uri);
    try {
        if (Math.max(asset.width, asset.height) > 2048) {
            context.resize(asset.width > asset.height ? { width: 2048 } : { height: 2048 });
        }
        const image = await context.renderAsync();
        try {
            const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: .86 });
            return localFile(result.uri, "Photo.jpg", "image/jpeg");
        } finally {
            image.release();
        }
    } finally {
        context.release();
    }
}

// Both pickers can finish copying several files before the first photo
// is decoded. On failure release even the copies we have not visited yet.
async function prepare<T extends { uri: string }>(assets: T[], remaining: number,
    convert: (asset: T) => LocalMedia | Promise<LocalMedia>) {
    const cleanup = new Set(assets.map(asset => asset.uri));
    const items: LocalMedia[] = [];
    try {
        if (assets.length > remaining) throw new RangeError();
        for (const asset of assets) {
            const item = await convert(asset);
            cleanup.add(item.uri);
            items.push(item);
        }
        for (const item of items) cleanup.delete(item.uri);
        return items;
    } finally {
        for (const uri of cleanup) discard(uri);
    }
}

export function prepareLibrary(assets: ImagePicker.ImagePickerAsset[], remaining: number) {
    // Decode one photo at a time on smaller phones.
    return prepare(assets, remaining, photo);
}

export async function pickMedia(source: "library" | "files", remaining: number, formats?: string[]): Promise<LocalMedia[]> {
    if (remaining < 1) throw new RangeError();
    if (source === "files") {
        const selection = await DocumentPicker.getDocumentAsync({
            copyToCacheDirectory: true, multiple: remaining > 1, type: formats ?? "*/*",
        });
        return selection.canceled ? [] : prepare(selection.assets, remaining, item =>
            localFile(item.uri, item.name, item.mimeType ?? "application/octet-stream"));
    }

    const selection = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"], allowsMultipleSelection: remaining > 1, selectionLimit: remaining,
        orderedSelection: true, exif: false, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    });
    return selection.canceled ? [] : prepareLibrary(selection.assets, remaining);
}
