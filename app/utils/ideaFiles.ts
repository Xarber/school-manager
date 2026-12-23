import { Platform } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { exportIdeas, ideaMarkdown, Idea, maxBytes, parseIdeas } from "@/data/ideas";
import { exportFile } from "./files";

export async function chooseIdeas() {
    const picked = await DocumentPicker.getDocumentAsync({
        type: ["application/json", "text/json", "text/plain"], multiple: false, copyToCacheDirectory: true, base64: false,
    });
    if (picked.canceled) return;
    const asset = picked.assets[0];
    const file = Platform.OS === "web" ? asset.file : new File(asset.uri);
    if (!file || file.size > maxBytes) throw new Error("Invalid file.");
    return parseIdeas(await file.text());
}

export async function shareIdeas(ideas: Idea[], markdown = false) {
    const value = markdown ? ideaMarkdown(ideas) : exportIdeas(ideas);
    const bytes = new TextEncoder().encode(value);
    await exportFile(bytes.buffer as ArrayBuffer, markdown ? "text/markdown" : "application/json",
        markdown ? "IDEAS.md" : "IDEAS.json");
}
