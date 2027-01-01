// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import i18n from "@/constants/i18n";
import { useNetworkContext } from "@/constants/NetworkContext";
import { useAccountData } from "@/data/AccountDataContext";
import type { Conversation } from "@/data/chat";
import { fileSize } from "@/data/chatMedia";
import { cancelSubmission, Change } from "@/data/outbox";
import { usePendingChanges } from "@/data/usePendingChanges";
import { syncNow } from "@/data/sync";
import { useSchoolAction } from "@/utils/useSchoolQuery";
import { Text, useWindowDimensions } from "./Typography";
import { useChatColors } from "./ChatIdentity";
import { Action, ConfirmAction, Note } from "./SchoolControls";
import Reveal from "./Reveal";

const t = (key: string) => i18n.t("accountSync." + key);

// Only the author's own unsent content belongs here. Neither a room title
// nor another member's profile or quoted message goes into the local queue.
export function DeliveryDetails({ item }: { item: Change }) {
    const { body, attachments } = item;
    const event = body.event as { title: string; date: string; location: string } | undefined;
    return (
        <View style={styles.group}>
            {event && (
                <>
                    <Note strong>{event.title}</Note>
                    <Note>{[new Date(event.date).toLocaleString(i18n.locale), event.location].filter(Boolean).join(" · ")}</Note>
                </>
            )}
            {typeof body.text === "string" && !!body.text && <Note>{body.text}</Note>}
            {attachments?.map((file, index) => (
                <View key={index}>
                    <Note>{file.name} · {fileSize(file.size)}</Note>
                    {!!file.alt && <Note>{file.alt}</Note>}
                </View>
            ))}
        </View>
    );
}

type Props = Pick<Conversation, "kind" | "target"> & { onChange: () => void; showHint: boolean };

export function PendingDeliveries({ kind, target, onChange, showHint }: Props) {
    const { data: account } = useAccountData();
    const { isOnline } = useNetworkContext();
    const { busy, run, error } = useSchoolAction();
    const { height } = useWindowDimensions();
    const { field, theme, muted } = useChatColors();
    const [opened, setOpened] = useState<string>();
    const pending = usePendingChanges();
    const items = pending?.changes.filter(item => item.submission && item.path.startsWith("/api/chat/") &&
        item.body.kind === kind && item.body.target === target) ?? [];
    const count = items.length;
    const previous = useRef(0);

    useEffect(() => {
        if (!pending || pending.failed) return;
        if (previous.current > count) onChange();
        previous.current = count;
    }, [count, pending, onChange]);

    if (pending?.failed) return <Note alert>{i18n.t("commonActions.error")}</Note>;
    if (!count) return showHint ? (
        <View style={styles.bar}>
            <Ionicons aria-hidden name="cloud-offline-outline" color={muted} size={19} />
            <Text accessibilityLiveRegion="polite" style={{ flex: 1, color: muted }}>{t("queueHint")}</Text>
        </View>
    ) : null;
    const expanded = items.some(item => item.id === opened);
    const issue = items.some(item => item.issue);
    const label = t(issue ? "attention" : "waiting") + " · " + count;
    return (
        <Reveal style={[styles.container, { backgroundColor: field }]}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={label}
                accessibilityHint={t("reviewPending")} onPress={() => setOpened(expanded ? undefined : items[0].id)}
                style={({ pressed }) => [styles.bar, pressed && { opacity: .7 }]}>
                <Ionicons aria-hidden name={issue ? "alert-circle-outline" : "cloud-upload-outline"} color={theme.text} size={19} />
                <Text accessibilityLiveRegion="polite" style={[styles.label, { color: theme.text }]}>{label}</Text>
                <Ionicons aria-hidden name={expanded ? "chevron-up" : "chevron-down"} color={muted} size={16} />
            </Pressable>
            {expanded && (
                <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" style={{ maxHeight: height * .32 }}
                    contentContainerStyle={styles.details}>
                    {!!error && <Note alert>{error}</Note>}
                    {items.some(item => !item.issue) && (isOnline === false ? (
                        <Note>{t("savedOffline")}</Note>
                    ) : (
                        <>
                            <Note>{t("unconfirmed")}</Note>
                            <Action label={t("retrySend")} icon="refresh-outline" busy={busy} onPress={() => run(() => syncNow(false))} />
                        </>
                    ))}
                    {items.map(item => (
                        <View key={item.id} style={styles.group}>
                            {item.issue && <Note alert>{t(item.issue)}</Note>}
                            <DeliveryDetails item={item} />
                            <ConfirmAction label={t("cancelSend")} prompt={t("cancelWarning")} disabled={busy} danger
                                onPress={() => run(() => cancelSubmission(account, item.id))} />
                        </View>
                    ))}
                </ScrollView>
            )}
        </Reveal>
    );
}

const styles = StyleSheet.create({
    container: { marginHorizontal: 6, marginVertical: 3, borderRadius: 16 },
    bar: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 6 },
    label: { flex: 1, fontSize: 14, fontWeight: "600" },
    details: { gap: 10, paddingHorizontal: 12, paddingBottom: 10 },
    group: { gap: 5 },
});
