// SPDX-License-Identifier: AGPL-3.0-only
import { memo, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import Reveal from "./Reveal";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import i18n from "@/constants/i18n";
import type { ChatMessage } from "@/data/chat";
import { postExcerpt, postTime } from "@/data/schoolPost";
import { Avatar, ChatControl, useChatColors } from "./ChatIdentity";
import ChatAttachments from "./ChatAttachments";
import { Action, ConfirmAction, Row } from "./SchoolControls";

const t = (key: string) => i18n.t("schoolPost." + key);

// Keep the full local timestamp in the reading order. Browsers can drop
// an accessibility label on plain text, even when it works on native.
function WebPostTime({ date, short, full }: { date: Date; short: string; full: string }) {
    return (
        <time dateTime={Number.isFinite(date.getTime()) ? date.toISOString() : undefined} title={full}>
            <span aria-hidden="true">· {short}</span>
            <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)" }}>
                {full}
            </span>
        </time>
    );
}

type Props = {
    item: ChatMessage;
    parent?: ChatMessage;
    classPost?: boolean;
    visible?: boolean;
    now: number;
    busy: boolean;
    mention: (username: string, id: string) => void;
    remove: (item: ChatMessage) => void;
};

function EventDetails({ event }: { event: NonNullable<ChatMessage["event"]> }) {
    const { theme, field, muted, surface } = useChatColors();
    const date = new Date(event.date);
    const when = date.toLocaleString(i18n.locale, { dateStyle: "long", timeStyle: "short" });
    return (
        <View style={[styles.event, { backgroundColor: field }]}>
            <View aria-hidden accessible={false} style={[styles.calendar, { backgroundColor: surface }]}>
                <Text style={{ color: theme.link, fontSize: 13, fontWeight: "700" }}>
                    {date.toLocaleDateString(i18n.locale, { month: "short" }).toLocaleUpperCase(i18n.locale)}
                </Text>
                <Text style={{ color: theme.text, fontSize: 23, fontWeight: "600" }}>{date.getDate()}</Text>
            </View>
            <View style={styles.content}>
                <Text accessibilityRole="header" style={[styles.author, { color: theme.text }]}>{event.title}</Text>
                <Text style={{ color: muted, marginTop: 4 }}>{when}</Text>
                {!!event.location && <Text style={{ color: muted, marginTop: 3 }}>{event.location}</Text>}
            </View>
        </View>
    );
}

export function ReplyPreview({ parent, cancel, busy }: { parent?: ChatMessage; cancel?: () => void; busy?: boolean }) {
    const { theme, field, muted } = useChatColors();
    const author = parent?.username?.replace(/^@/, "");
    const preview = author && !parent?.removed
        ? "@" + author + " · " + (parent?.text || parent?.media?.[0]?.name || "")
        : t(parent?.removed ? "removed" : "earlier");
    return (
        <View style={[styles.reference, { backgroundColor: field, borderLeftColor: theme.link }]}>
            <Ionicons aria-hidden accessible={false} name="return-up-back-outline" size={16} color={muted} />
            <Text numberOfLines={2} style={{ color: muted, fontSize: 14, flex: 1 }}>{preview}</Text>
            {cancel && <ChatControl icon="close" label={t("cancelReply")} disabled={busy} onPress={cancel} />}
        </View>
    );
}

function SchoolPost({ item, now, busy, mention, remove, visible = true, parent, classPost }: Props) {
    const { theme, field, muted, line } = useChatColors();
    const [expanded, setExpanded] = useState(false);
    const [options, setOptions] = useState(false);
    const [copied, setCopied] = useState<boolean>();
    const username = item.username?.replace(/^@/, "");
    const author = username ? "@" + username : item.event ? i18n.t("media.calendar") : t("member");
    const text = item.text || "";
    const excerpt = postExcerpt(text);
    const time = postTime(item.createdAt, now, i18n.locale, t("now"));
    const published = new Date(item.createdAt);
    const date = published.toLocaleString(i18n.locale, { dateStyle: "long", timeStyle: "short" });

    const details = item.event;
    const copy = details ? [details.title, new Date(details.date).toLocaleString(i18n.locale),
        details.location, text].filter(Boolean).join("\n") : text;

    if (item.removed) {
        return (
            <View style={[styles.removed, { borderBottomColor: line }]}>
                <Ionicons aria-hidden accessible={false} name="remove-circle-outline" size={18} color={muted} />
                <Text style={{ color: muted, flexShrink: 1 }}>{t("removed")}</Text>
            </View>
        );
    }

    return (
        <View role={Platform.OS === "web" ? "article" : undefined} style={[styles.post, { borderBottomColor: line }]}>
            <View style={styles.row}>
                <Avatar title={username || ""} kind={details || item.announcement ? "school" : "direct"} size={42} />
                <View style={styles.content}>
                    <View style={styles.heading}>
                        <Text numberOfLines={1} style={[styles.author, { color: theme.text }]}>{author}</Text>
                        {item.mine && <Text style={{ color: muted }}>{i18n.t("chat.you")}</Text>}
                        {!!item.createdAt && <Text style={[styles.time, { color: muted }]} accessibilityLabel={Platform.OS === "web" ? undefined : date}>
                            {Platform.OS === "web" ? <WebPostTime date={published} short={time} full={date} /> : "· " + time}
                        </Text>}
                        {(!!copy || item.canRemove) && <View style={styles.menu}>
                            <ChatControl icon="ellipsis-horizontal" label={t("options") + " · " + author}
                                expanded={options} onPress={() => { setOptions(!options); setCopied(undefined); }} />
                        </View>}
                    </View>
                    {item.announcement && (
                        <View style={styles.notice}>
                            <Ionicons aria-hidden accessible={false} name="megaphone" color={theme.link} size={16} />
                            <Text style={{ color: theme.link, fontSize: 14, fontWeight: "600", flexShrink: 1 }}>
                                {i18n.t("media.announcement")}
                            </Text>
                        </View>
                    )}
                    {details && <EventDetails event={details} />}
                    {classPost && item.replyTo && <ReplyPreview parent={parent} />}
                    {!!text && <Text selectable style={[styles.body, { color: theme.text }]}>{expanded ? text : excerpt}</Text>}
                    {excerpt !== text && (
                        <Pressable accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded}
                            style={styles.more} onPress={() => setExpanded(!expanded)}>
                            <Text style={{ color: theme.link, fontWeight: "600" }}>{t(expanded ? "less" : "more")}</Text>
                        </Pressable>
                    )}
                    {!!item.media?.length && <ChatAttachments item={item} visible={visible} />}
                    {username && (classPost || !item.mine) && (
                        <Pressable accessibilityRole="button" accessibilityLabel={t("reply") + " · " + author}
                            accessibilityHint={t(classPost ? "classReplyHint" : "replyHint")} disabled={busy}
                            style={({ pressed }) => [styles.reply, { backgroundColor: pressed ? field : "transparent" }]}
                            onPress={() => mention(username, item.id)}>
                            <Ionicons aria-hidden accessible={false} name="chatbubble-outline" size={17} color={muted} />
                            <Text style={{ color: muted, fontSize: 14 }}>{t("reply")}</Text>
                        </Pressable>
                    )}
                </View>
            </View>
            {options && (
                <Reveal duration={120} style={[styles.actions, { backgroundColor: field }]}>
                    <Text style={{ color: muted, fontSize: 14 }}>{author}{item.createdAt ? " · " + date : ""}</Text>
                    <Row>
                        {!!copy && <Action label={t("copy")} icon="copy-outline" onPress={async () => {
                            setCopied(await Clipboard.setStringAsync(copy).catch(() => false));
                        }} />}
                        {item.canRemove && <ConfirmAction label={t("remove")}
                            prompt={details ? i18n.t("media.removeEvent") : t(classPost ? "classConfirm" : "confirm")}
                            danger disabled={busy} icon="trash-outline" onPress={() => remove(item)} />}
                    </Row>
                    {copied !== undefined && (
                        <Text accessibilityLiveRegion="polite" style={{ color: theme.text }}>
                            {i18n.t("commonActions." + (copied ? "copied" : "copyFailed"))}
                        </Text>
                    )}
                </Reveal>
            )}
        </View>
    );
}

export default memo(SchoolPost);

const styles = StyleSheet.create({
    reference: { flexDirection: "row", alignItems: "center", gap: 7, marginVertical: 6,
        paddingHorizontal: 10, paddingVertical: 7, borderRadius: 9, borderLeftWidth: 3 },
    post: { paddingTop: 14, paddingBottom: 10, paddingHorizontal: 15, borderBottomWidth: StyleSheet.hairlineWidth },
    event: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 8, padding: 12, borderRadius: 16 },
    calendar: { minWidth: 51, padding: 6, alignItems: "center", borderRadius: 11 },
    notice: { flexDirection: "row", alignItems: "center", gap: 7, marginVertical: 5 },
    row: { flexDirection: "row", alignItems: "flex-start", gap: 11 },
    content: { flex: 1, minWidth: 0 },
    heading: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 25 },
    author: { minWidth: 0, flexShrink: 1, fontWeight: "700", fontSize: 16 },
    time: { fontSize: 14, fontVariant: ["tabular-nums"] },
    menu: { marginLeft: "auto", marginRight: -10, marginVertical: -10 },
    body: { fontSize: 16, lineHeight: 22, marginTop: 2, marginBottom: 4 },
    reply: { flexDirection: "row", alignSelf: "flex-start", alignItems: "center", gap: 7,
        marginLeft: -9, marginBottom: -6, paddingHorizontal: 10, minHeight: 44, borderRadius: 22 },
    more: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center" },
    actions: { padding: 12, marginTop: 8, gap: 9, borderRadius: 15 },
    removed: { flexDirection: "row", alignItems: "center", gap: 10, padding: 18, borderBottomWidth: StyleSheet.hairlineWidth },
});
