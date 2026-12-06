import { useEffect, useState } from "react";
import { Image, Linking, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/constants/useThemes";
import createStyling from "@/constants/styling";
import i18n from "@/constants/i18n";
import PWAInstallPrompt from "@/components/PwaInstallPrompt";
import icon from "@/assets/icons/icon-default/icon-default-light.png";

const repository = "https://github.com/Xarber/school-manager";
type Download = { label: string; url: string; size: number };
type GitHubAsset = { name: string; browser_download_url: string; size: number };

export default function WebLanding({ open }: { open: () => void }) {
    const theme = useTheme();
    const styles = createStyling.createCommonStyles(theme);
    const wide = useWindowDimensions().width >= 790;
    const [download, setDownload] = useState<{ version: string; assets: Download[] }>();

    useEffect(() => {
        const abort = new AbortController();
        fetch("https://api.github.com/repos/Xarber/school-manager/releases/latest", { signal: abort.signal })
            .then(async response => {
                if (!response.ok) return;
                const release = await response.json();
                if (release.draft || release.prerelease || !/^v\d+\.\d+\.\d+$/.test(release.tag_name)) return;
                const allowed = repository + "/releases/download/" + release.tag_name + "/";
                const assets: Download[] = [];
                for (const asset of (release.assets ?? []) as GitHubAsset[]) {
                    if (!asset.browser_download_url.startsWith(allowed)) continue;
                    const name = asset.name.toLowerCase();
                    const label = name.endsWith(".ipa") ? "iOS · IPA"
                        : name.endsWith(".apk") && !/arm64|armeabi|x86/.test(name) ? "Android · APK"
                        : name.endsWith(".dmg") ? "macOS · DMG"
                        : /\.(msi|exe)$/.test(name) ? "Windows · Installer" : undefined;
                    if (label && !assets.some(entry => entry.label === label)) {
                        assets.push({ label, url: asset.browser_download_url, size: asset.size });
                    }
                }
                if (!abort.signal.aborted) setDownload({ version: release.tag_name, assets });
            })
            .catch(() => { /* Keep the Releases link available offline or on rate limits. */ });
        return () => abort.abort();
    }, []);

    return (
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: wide ? 44 : 22, paddingBottom: 130 }}>
            <View style={{ width: "100%", maxWidth: 1050, alignSelf: "center", gap: 32 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                        <Image source={icon} style={{ width: 42, height: 42, borderRadius: 11 }} />
                        <Text style={styles.headerText}>School Manager</Text>
                    </View>
                    <Pressable accessibilityRole="link" accessibilityLabel="GitHub" onPress={() => Linking.openURL(repository)} hitSlop={10}>
                        <Ionicons name="logo-github" size={26} color={theme.text} />
                    </Pressable>
                </View>
                <View style={[styles.card, { padding: wide ? 42 : 22, gap: 18 }]}>
                    <Text accessibilityRole="header" style={[styles.headerText, { fontSize: wide ? 50 : 34, maxWidth: 650 }]}>
                        {i18n.t("introduction.landing.title")}
                    </Text>
                    <Text style={[styles.text, { fontSize: 17, maxWidth: 570 }]}>{i18n.t("introduction.landing.description")}</Text>
                    <Pressable accessibilityRole="button" onPress={open} style={({ pressed }) => [styles.button, { alignSelf: "flex-start", opacity: pressed ? 0.75 : 1 }]}>
                        <Text style={styles.buttonText}>{i18n.t("introduction.landing.open")}</Text>
                    </Pressable>
                </View>
                <View style={{ flexDirection: wide ? "row" : "column", gap: 14 }}>
                    {(["offline", "calendar", "shared"] as const).map((id, index) => (
                        <View key={id} style={[styles.card, { flex: 1, gap: 8, padding: 18 }]}>
                            <Ionicons name={(["book-outline", "calendar-outline", "people-outline"] as const)[index]} size={24} color={theme.text} />
                            <Text style={styles.headerText}>{i18n.t("introduction." + id + ".title")}</Text>
                            <Text style={styles.text}>{i18n.t("introduction." + id + ".description")}</Text>
                        </View>
                    ))}
                </View>
                <View style={{ gap: 12 }}>
                    <Text style={styles.headerText}>{i18n.t("introduction.landing.downloads")}</Text>
                    <PWAInstallPrompt inline />
                    {download?.assets.map(asset => (
                        <Pressable key={asset.url} accessibilityRole="link" style={styles.dashboardSectionItem} onPress={() => Linking.openURL(asset.url)}>
                            <Ionicons name="download-outline" size={22} color={theme.text} />
                            <Text style={styles.text}>{asset.label} · {download.version} · {(asset.size / 1_000_000).toFixed(1)} MB</Text>
                        </Pressable>
                    ))}
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 20 }}>
                        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(repository + "/releases")}>
                            <Text style={styles.text}>{i18n.t("introduction.landing.releases")}</Text>
                        </Pressable>
                        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(repository + "#readme")}>
                            <Text style={styles.text}>{i18n.t("introduction.landing.guide")}</Text>
                        </Pressable>
                        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(repository + "/blob/master/LICENSE")}>
                            <Text style={styles.text}>AGPL-3.0</Text>
                        </Pressable>
                    </View>
                </View>
            </View>
        </ScrollView>
    );
}
