import { useEffect, useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { Text } from "@/components/Typography";
import { router } from "expo-router";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useAccountData } from "@/data/AccountDataContext";
import { developer } from "@/data/developerMode";
import { buildInfo } from "@/data/buildInfo";
import { recentRequests } from "@/data/diagnostics";
import { onQueueChange, pendingChanges } from "@/data/outbox";
import { isDesktop } from "@/utils/desktop";
import { Action, Note, Page, Section } from "./SchoolControls";
import { CopyText } from "./ServerSwitcher";
import { Disclosure, OptionLine } from "./OptionList";
import { SampleOptions } from "./ScreenshotStudio";
import { useDeveloper } from "./DeveloperGate";

const t = (key: string) => i18n.t("developer." + key);
const version = "School Manager " + buildInfo.version + (buildInfo.number ? " (" + buildInfo.number + ")" : "");

export function DeveloperEntry({ onOpen }: { onOpen?: () => void } = {}) {
    const theme = useTheme();
    const enabled = useDeveloper();
    return (
        <View style={{ padding: 12 }}>
            <Pressable testID="school-version" onPress={developer.tap} accessibilityRole="button"
                style={{ minHeight: 48, justifyContent: "center", alignItems: "center" }}>
                <Text style={{ color: theme.text, fontSize: 15 }}>{version}</Text>
            </Pressable>
            {enabled && <OptionLine icon="code-slash-outline" title={t("title")}
                onPress={() => { onOpen?.(); router.push("/profile/settings/developer"); }} />}
        </View>
    );
}

function Diagnostics() {
    const { data: account } = useAccountData();
    const network = useNetworkContext();
    const [events, setEvents] = useState(recentRequests);
    const [queue, setQueue] = useState<{ pending: number; issues: number }>();

    useEffect(() => {
        let version = 0;
        const read = async () => {
            const id = ++version;
            const changes = await pendingChanges(account).catch(() => undefined);
            if (version === id) setQueue(changes && {
                pending: changes.length, issues: changes.filter(item => item.issue).length,
            });
        };
        void read();
        const unsubscribe = onQueueChange(read);
        return () => { version++; unsubscribe(); };
    }, [account]);

    const details = {
        build: buildInfo,
        platform: isDesktop ? "desktop" : Platform.OS,
        connection: network.type,
        reachable: network.serverReachable,
        uploads: network.uploadsAllowed,
        queue, events,
    };

    return (
        <Section title={t("diagnostics")} icon="pulse-outline">
            <Note>{details.platform} · {buildInfo.environment} · {network.type || t("unknown")}</Note>
            <Note>{t("channel")} · {buildInfo.channel} · {buildInfo.variant}</Note>
            {buildInfo.date && <Note>{t("date")} · {new Date(buildInfo.date).toLocaleString(i18n.locale)}</Note>}
            <Note>{t("pending")} · {queue?.pending ?? t("unknown")}   {t("conflicts")} · {queue?.issues ?? t("unknown")}</Note>
            <Disclosure title={t("activity")} icon="time-outline">
                <Note>{t("redaction")}</Note>
                <Action label={t("refresh")} onPress={() => { network.refresh(); setEvents(recentRequests()); }}
                    icon="refresh-outline" />
                {!events.length && <Note>{t("noActivity")}</Note>}
                {events.map((event, index) => (
                    <Note key={index}>
                        {new Date(event.time).toLocaleTimeString(i18n.locale)} · {event.section} · {event.status ?? "—"} · {event.duration} ms
                    </Note>
                ))}
            </Disclosure>
            <CopyText value={JSON.stringify(details, null, 2)} label={t("copy")} />
        </Section>
    );
}

export default function DeveloperOptions() {
    return (
        <Page title={t("title")}>
            <Section title={t("tools")} icon="construct-outline">
                <OptionLine icon="bulb-outline" title={i18n.t("ideas.title")}
                    onPress={() => router.push("/profile/settings/ideas")} />
                <SampleOptions />
                <OptionLine icon="server-outline" title={i18n.t("hosting.title")}
                    onPress={() => router.push("/profile/settings/servers")} />
                <OptionLine icon="git-commit-outline" title={t("technical")}
                    onPress={() => router.push("/profile/settings/technical")} />
            </Section>
            <Diagnostics />
            <Section title={version} icon="code-slash-outline">
                <Note>{t("source")} · {buildInfo.revision || t("unknown")}</Note>
                <Action icon="lock-closed-outline" label={t("exit")} onPress={developer.close} />
            </Section>
        </Page>
    );
}
