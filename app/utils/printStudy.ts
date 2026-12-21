import { Platform } from "react-native";
import { Asset } from "expo-asset";
import { File } from "expo-file-system";
import { NotoSans_400Regular } from "@expo-google-fonts/noto-sans/400Regular";
import { makeWorksheet } from "@/data/worksheet";
import { exportFile } from "./files";

export async function printStudy(label: string, title: string, body: string) {
    const font = await Asset.fromModule(NotoSans_400Regular).downloadAsync();
    const uri = font.localUri || font.uri;
    const bytes = Platform.OS === "web" ? new Uint8Array(await (await fetch(uri)).arrayBuffer()) : await new File(uri).bytes();
    const pdf = await makeWorksheet(bytes, label, title, body);
    await exportFile(pdf, "application/pdf", title.slice(0, 100) + ".pdf");
}
