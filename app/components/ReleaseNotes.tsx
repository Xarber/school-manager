import { useEffect, useState } from "react";
import { AppState, Image, Modal, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { router, usePathname } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/constants/useThemes";
import { useAppLockContext } from "@/constants/AuthContext";
import i18n from "@/constants/i18n";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import { useDebugData } from "@/data/DebugDataContext";
import { acknowledgeRelease, pendingAnnouncement, releaseHistory } from "@/data/releaseHistory";
import { Announcement, mayAnnounce, Release } from "@/data/releasePolicy";
import icons from "@/data/releaseIcons.json";
import { themeIcon } from "@/constants/themeIcons";
import { Action, Note, Page, Section } from "./SchoolControls";
import { OptionLine } from "./OptionList";
import { useDeveloper } from "./DeveloperGate";
import { UpdateOffer, useUpdateOffer } from "./UpdateControls";
import { later } from "@/data/updates";
import { useAlertVisible } from "./alert/AlertContext";

const t = (key: string) => i18n.t("releaseNotes." + key);
export const showRelease = (identity: string) => router.push({
    pathname: "/profile/settings/[page]", params: { page: "changelog-" + identity },
}, { withAnchor: true });

export function NoteRow({ change }: { change: string }) {
    const theme = useTheme();
    const name = icons[change as keyof typeof icons] as keyof typeof Ionicons.glyphMap;
    if (!name) return null;
    return (
        <View style={styles.row}>
            <Ionicons accessible={false} name={name} color={theme.link} size={23} />
            <View style={styles.label}>
                <Note strong>{t(change + ".title")}</Note>
                <Note>{t(change + ".description")}</Note>
            </View>
        </View>
    );
}

function releaseLabel(release: Release) {
    const status = release.unpublished ? t("preview") : t(release.channel);
    return [status, release.date].filter(Boolean).join(" · ");
}

export function ChangelogScreen({ version }: { version?: string }) {
    const developer = useDeveloper();
    const entries = version ? releaseHistory.filter(release => release.identity === version) : releaseHistory;
    return (
        <Page title={t("history")}>
            {entries.map(release => (
                <Section key={release.identity} title={"School Manager " + release.version} icon="newspaper-outline">
                    <Note>{releaseLabel(release)}</Note>
                    {release.reconstructed && <Note>{t("reconstructed")}</Note>}
                    {(version ? release.details : release.highlights.slice(0, 3)).map(key => (
                        <NoteRow key={key} change={key} />
                    ))}
                    {version ? (
                        <>
                            <OptionLine icon="albums-outline" title={t("allVersions")}
                                onPress={() => router.push("/profile/settings/changelog")} />
                            {developer && <OptionLine title={i18n.t("developer.technical")} icon="git-branch-outline"
                                onPress={() => router.push({ pathname: "/profile/settings/[page]",
                                    params: { page: "technical-" + release.identity } })} />}
                        </>
                    ) : <OptionLine title={t("full")} icon="reader-outline" onPress={() => showRelease(release.identity)} />}
                </Section>
            ))}
            {!entries.length && <Note>{t("empty")}</Note>}
        </Page>
    );
}

export function WhatsNew() {
    const path = usePathname();
    const theme = useTheme();
    const insets = useSafeAreaInsets();
    const reduced = useReducedMotion();
    const account = useAccountData();
    const user = useUserData();
    const debug = useDebugData();
    const { isAuthenticated } = useAppLockContext();
    const alertVisible = useAlertVisible();
    const [active, setActive] = useState(AppState.currentState === "active");
    const [pending, setPending] = useState<Announcement | null>();
    const offer = useUpdateOffer();
    const ready = active && !account.loading && !user.loading && !debug.loading;
    const safe = mayAnnounce(path, ready, isAuthenticated, alertVisible);
    const existing = debug.data.firstLaunch === true;

    useEffect(() => {
        const subscription = AppState.addEventListener("change", stage => setActive(stage === "active"));
        return () => subscription.remove();
    }, []);

    useEffect(() => {
        if (!safe) return;
        let current = true;
        const timer = setTimeout(() => {
            void pendingAnnouncement(existing).then(result => { if (current) setPending(result); });
        }, 400);
        return () => { current = false; clearTimeout(timer); };
    }, [safe, existing]);

    if (!safe || pending === undefined || (!pending && !offer)) return null;
    const dismiss = () => {
        later();
        if (pending) {
            setPending(null);
            void acknowledgeRelease().catch(() => {});
        }
    };
    return (
        <Modal transparent animationType={reduced ? "none" : "fade"} onRequestClose={dismiss}>
            <View style={[styles.backdrop, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16 }]}>
                <View accessibilityViewIsModal onAccessibilityEscape={dismiss}
                    style={[styles.panel, { backgroundColor: theme.opaqueCard }]}>
                    <ScrollView contentContainerStyle={styles.content}>
                        {pending ? <AnnouncementContent value={pending} dismiss={dismiss} />
                            : offer && <UpdateOffer target={offer} />}
                    </ScrollView>
                </View>
            </View>
        </Modal>
    );
}

function AnnouncementContent({ value, dismiss }: { value: Announcement; dismiss: () => void }) {
    const { release, skipped } = value;
    const theme = useTheme();
    return (
        <>
            <View style={styles.row}>
                <Image accessible={false} source={themeIcon(theme)} style={styles.icon} />
                <View style={styles.label}>
                    <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{t("whatsNew")}</Text>
                    <Note>{release.version} · {releaseLabel(release)}</Note>
                </View>
            </View>
            {skipped && <Note>{t("skipped")}</Note>}
            {release.highlights.map(key => <NoteRow key={key} change={key} />)}
            <Action label={t("dismiss")} primary onPress={dismiss} />
            <OptionLine title={t("full")} icon="reader-outline"
                onPress={() => { dismiss(); showRelease(release.identity); }} />
        </>
    );
}

const styles = StyleSheet.create({
    row: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
    label: { flex: 1, gap: 4 },
    backdrop: { flex: 1, justifyContent: "center", backgroundColor: "#0008", paddingHorizontal: 20 },
    panel: { alignSelf: "center", borderRadius: 22, overflow: "hidden", width: "100%", maxWidth: 480, maxHeight: "100%" },
    title: { fontWeight: "700", fontSize: 24 },
    icon: { width: 48, height: 48, borderRadius: 12 },
    content: { gap: 16, padding: 20 },
});
