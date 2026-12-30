// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { Image } from "expo-image";
import { useReducedMotion } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import i18n from "@/constants/i18n";
import { ChatMedia, ChatMessage, messageKey } from "@/data/chat";
import { fileSize } from "@/data/chatMedia";
import { exportFile } from "@/utils/files";
import AlbumControl from "./AlbumControl";
import AttachmentPages, { AttachmentPosition } from "./AttachmentPages";
import PhotoViewer from "./PhotoViewer";
import { MediaContext, useAttachmentPreview } from "./useAttachmentPreview";
import { ChatControl, useChatColors } from "./ChatIdentity";
import VoicePlayer from "./VoicePlayer";
import InlineVideo from "./InlineVideo";
import Loading from "./Loading";

const t = (key: string) => i18n.t("media." + key);

// FlatList renders a window much larger than the display. Start a private
// download only when the corresponding row and album page are on screen.
export function useVisibleMedia() {
    const [visible, setVisible] = useState<Set<string>>(() => new Set());
    const changed = useCallback(({ viewableItems }: { viewableItems: { item: ChatMessage }[] }) => {
        const next = new Set<string>();
        for (const { item } of viewableItems) {
            if (!item.removed && item.media?.length) next.add(messageKey(item));
        }
        setVisible(previous => {
            if (previous.size !== next.size) return next;
            for (const key of previous) if (!next.has(key)) return next;
            return previous;
        });
    }, []);
    return { visible, changed };
}

type SlideProps = {
    files: ChatMedia[];
    id: string;
    event: boolean;
    index: number;
    size: number;
};

function Slide({ id, event, files, index, size }: SlideProps) {
    const file = files[index];
    const { available, uri, preview, begin, failed, failure, verifiedBytes } = useAttachmentPreview({ id, event, index, file });
    const [open, setOpen] = useState(false);
    const reduced = useReducedMotion();
    const { theme, muted, surface } = useChatColors();
    const image = file.mimetype.startsWith("image/");
    const video = file.mimetype.startsWith("video/");
    const audio = file.mimetype.startsWith("audio/");
    const [saving, setSaving] = useState(false);
    const [saveFailed, setSaveFailed] = useState(false);
    const transfer = useRef<AbortController | undefined>(undefined);
    useEffect(() => () => transfer.current?.abort(), []);
    const label = file.alt || file.name;

    const save = async () => {
        if (transfer.current) return;
        const controller = new AbortController();
        const signal = controller.signal;
        transfer.current = controller;
        setSaving(true);
        setSaveFailed(false);
        try {
            // A save can happen long after the preview loaded. Recheck
            // membership before starting a new download or share sheet.
            const bytes = await verifiedBytes(signal);
            if (!signal.aborted) await exportFile(bytes, file.mimetype, file.name);
        } catch {
            if (!signal.aborted) setSaveFailed(true);
        } finally {
            transfer.current = undefined;
            if (!signal.aborted) setSaving(false);
        }
    };

    return (
        <View style={{ backgroundColor: surface }}>
            {preview && !failed && (
                !uri ? <View style={[styles.center, { height: size }]}><Loading /></View>
                    : image ? (
                        <>
                            <Pressable accessibilityRole="button" accessibilityLabel={t("open") + " · " + label}
                                style={{ height: size }} onPress={() => setOpen(true)}>
                                <Image source={uri} style={styles.flex} contentFit="cover" cachePolicy="none" onError={failure}
                                    transition={reduced ? 0 : 125} accessibilityLabel={label} />
                            </Pressable>
                            {open && <PhotoViewer {...{ id, event, files, index, uri }} close={() => setOpen(false)}
                                fail={() => { setOpen(false); failure(); }} />}
                        </>
                    )
                    : video ? <InlineVideo uri={uri} height={size} label={label} />
                    : <View style={styles.row}><VoicePlayer uri={uri} /></View>
            )}
            {available && (failed || (!preview && (video || audio))) && (
                <Pressable accessibilityRole="button" accessibilityLabel={failed ? t("retry") : t(audio ? "listen" : "watch")}
                    onPress={begin}
                    style={({ pressed }) => [styles.center, { height: size, gap: 7, opacity: pressed ? .7 : 1 }]}>
                    <Ionicons aria-hidden accessible={false} size={28} color={theme.link} name={failed ? "reload" : "play-circle"} />
                    <Text style={{ color: theme.text, fontWeight: "600" }}>{failed ? t("retry") : t(audio ? "listen" : "watch")}</Text>
                </Pressable>
            )}
            <View style={styles.row}>
                <Ionicons aria-hidden accessible={false} size={18} color={muted}
                    name={image ? "image-outline" : audio ? "mic-outline" : video ? "videocam-outline" : "document-outline"} />
                <View style={styles.flex}>
                    <Text numberOfLines={2} style={{ color: theme.text, fontSize: 14 }}>{label}</Text>
                    <Text style={{ color: muted, fontSize: 12 }}>{fileSize(file.size)}</Text>
                </View>
                <ChatControl icon="download-outline" label={t("save") + " · " + file.name}
                    disabled={!available} busy={saving} onPress={save} />
            </View>
            {saveFailed && <Text accessibilityRole="alert" style={{ color: theme.text, padding: 10 }}>
                {i18n.t("commonActions.unavailable")}
            </Text>}
        </View>
    );
}

export default function ChatAttachments({ item, visible }: { item: ChatMessage; visible: boolean }) {
    const files = item.media ?? [];
    const { field, line, muted } = useChatColors();
    const [selected, setSelected] = useState(0);
    const active = Math.min(selected, files.length - 1);
    // Sample screens have no router, provider or downloadable file.
    const focused = useContext(MediaContext)?.active ?? true;
    if (!files.length) return null;
    const file = files[active];
    const slide = (size: number) => focused && visible
        ? <Slide key={active + ":" + file.sha256} id={item.id} files={files} index={active} event={!!item.event} size={size} />
        : <View style={{ height: size + 53 }} />;
    const visual = /^(image|video)\//.test(file.mimetype);
    const compact = file.mimetype.startsWith("audio/") ? 70 : 0;
    return (
        <View style={[styles.gallery, { borderColor: line, backgroundColor: field }]}>
            {files.length === 1 && !visual ? slide(compact) : (
                <AttachmentPages count={files.length} active={active} change={setSelected}>
                    {width => slide(visual ? Math.min(350, Math.round(width * .78)) : compact)}
                </AttachmentPages>
            )}
            {files.length > 1 && (
                <View style={styles.controls}>
                    <AlbumControl inline label={t("previous")} icon="chevron-back" disabled={!active}
                        onPress={() => setSelected(active - 1)} />
                    <AttachmentPosition active={active} count={files.length} color={muted} />
                    <AlbumControl inline label={t("next")} icon="chevron-forward" disabled={active === files.length - 1}
                        onPress={() => setSelected(active + 1)} />
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    flex: { flex: 1, minWidth: 0 },
    center: { alignItems: "center", justifyContent: "center" },
    gallery: { overflow: "hidden", borderWidth: 1, borderRadius: 16, marginVertical: 6 },
    row: { flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 10, paddingVertical: 4, minHeight: 53 },
    controls: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 3 },
});
