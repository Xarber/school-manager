import { Platform } from "react-native";
import { File, Paths } from "expo-file-system";
import * as Crypto from "expo-crypto";
import * as Sharing from "expo-sharing";
import i18n from "@/constants/i18n";
import { ApiError } from "./useSchoolApi";

export async function digestBytes(data: ArrayBuffer) {
    const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data);
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function exportFile(data: ArrayBuffer, mimeType: string, name: string) {
    const clean = name.replace(/[^a-zA-Z0-9._ -]/g, "_").replace(/^\.+/, "").slice(0, 130) || "document";
    if (Platform.OS === "web") {
        const url = URL.createObjectURL(new Blob([data], { type: mimeType }));
        const link = document.createElement("a");
        link.href = url;
        link.download = clean;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        return;
    }
    if (!await Sharing.isAvailableAsync()) throw new ApiError(i18n.t("library.shareFailed"), 0);
    const file = new File(Paths.cache, Crypto.randomUUID() + "-" + clean);
    try {
        await file.write(new Uint8Array(data));
        await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: clean });
    } finally {
        if (file.exists) await file.delete();
    }
}

export function linkAddress(input: string) {
    try {
        const url = new URL(input.trim());
        if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
        return url;
    } catch {
        return null;
    }
}
