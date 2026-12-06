import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { Stack, usePathname, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/constants/useThemes";
import createStyling from "@/constants/styling";
import i18n from "@/constants/i18n";
import { acknowledgeRelease, appVersion, releaseAcknowledged, releaseHistory } from "@/data/releaseHistory";

type Release = (typeof releaseHistory)[number];

function Highlights({ release }: { release: Release }) {
    const theme = useTheme();
    const style = createStyling.createCommonStyles(theme);
    return release.highlights.map(row => (
        <View key={row.key} style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
            <Ionicons name={row.icon} color={theme.text} size={22} />
            <View style={{ flex: 1, gap: 4 }}>
                <Text style={style.headerText}>{i18n.t("releaseNotes." + row.key + ".title")}</Text>
                <Text style={style.text}>{i18n.t("releaseNotes." + row.key + ".description")}</Text>
            </View>
        </View>
    ));
}

export function ChangelogScreen({ version }: { version?: string }) {
    const theme = useTheme();
    const style = createStyling.createCommonStyles(theme);
    const router = useRouter();
    const entries = version ? releaseHistory.filter(release => release.version === version) : releaseHistory;
    return (
        <ScrollView contentContainerStyle={{ padding: 18, gap: 12 }}>
            <Stack.Screen options={{ title: i18n.t("releaseNotes.history") }} />
            {entries.map(release => (
                <View key={release.version} style={[style.card, { gap: 14, padding: 18 }]}>
                    <Text accessibilityRole="header" style={style.headerText}>School Manager {release.version}</Text>
                    <Text style={style.text}>{release.date} · {i18n.t("releaseNotes.stable")}</Text>
                    {version ? release.details.map(key => (
                        <View key={key} style={{ gap: 4 }}>
                            <Text style={style.headerText}>{i18n.t("releaseNotes." + key + ".title")}</Text>
                            <Text style={style.text}>{i18n.t("releaseNotes." + key + ".description")}</Text>
                        </View>
                    )) : <>
                        <Highlights release={release} />
                        <Pressable accessibilityRole="link" style={style.button} onPress={() => router.push("/profile/settings/changelog-" + release.version as `/profile/settings/${string}`)}>
                            <Text style={style.buttonText}>{i18n.t("releaseNotes.full")}</Text>
                        </Pressable>
                    </>}
                </View>
            ))}
            {!entries.length && <Text style={style.text}>{i18n.t("releaseNotes.empty")}</Text>}
        </ScrollView>
    );
}

export function WhatsNew() {
    const pathname = usePathname();
    const router = useRouter();
    const theme = useTheme();
    const style = createStyling.createCommonStyles(theme);
    const [show, setShow] = useState(false);
    const release = releaseHistory.find(entry => entry.version === appVersion);

    useEffect(() => {
        if (!release || pathname !== "/home") return;
        let active = true;
        releaseAcknowledged(release.version)
            .then(acknowledged => { if (active && !acknowledged) setShow(true); })
            .catch(() => {});
        return () => { active = false; };
    }, [pathname, release]);

    if (!release) return null;
    const dismiss = () => {
        setShow(false);
        void acknowledgeRelease().catch(() => {});
    };
    return (
        <Modal visible={show && pathname === "/home"} transparent animationType="none" onRequestClose={dismiss}>
            <View style={{ flex: 1, justifyContent: "center", backgroundColor: "#0008", padding: 20 }}>
                <ScrollView style={[style.card, { alignSelf: "center", width: "100%", maxWidth: 480, maxHeight: "90%" }]}
                    contentContainerStyle={{ gap: 16, padding: 18 }} accessibilityViewIsModal>
                    <Text accessibilityRole="header" style={style.headerText}>{i18n.t("releaseNotes.whatsNew")} · {release.version}</Text>
                    <Highlights release={release} />
                    <Pressable accessibilityRole="button" onPress={dismiss} style={style.button}>
                        <Text style={style.buttonText}>{i18n.t("introduction.finish")}</Text>
                    </Pressable>
                    <Pressable accessibilityRole="link" onPress={() => {
                        dismiss();
                        router.push("/profile/settings/changelog-" + release.version as `/profile/settings/${string}`);
                    }} style={{ padding: 10 }}>
                        <Text style={style.text}>{i18n.t("releaseNotes.full")}</Text>
                    </Pressable>
                </ScrollView>
            </View>
        </Modal>
    );
}
