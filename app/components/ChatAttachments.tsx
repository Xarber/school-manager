// SPDX-License-Identifier: AGPL-3.0-only
import { ComponentRef, createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useReducedMotion } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import i18n from "@/constants/i18n";
import { ChatMedia, ChatMessage, messageKey } from "@/data/chat";
import { fileSize, LocalMedia } from "@/data/chatMedia";
import { digestBytes, exportFile } from "@/utils/files";
import { temporaryMedia } from "@/utils/localMedia";
import { ChatControl, useChatColors } from "./ChatIdentity";
import VoicePlayer from "./VoicePlayer";
import InlineVideo from "./InlineVideo";
import Loading from "./Loading";

const t = (key: string) => i18n.t("media." + key);
export type LoadMedia = (id: string, event: boolean, index: number, signal: AbortSignal) => Promise<ArrayBuffer>;
export const MediaContext = createContext<{ active: boolean; load: LoadMedia } | undefined>(undefined);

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
    file: ChatMedia;
    id: string;
    event: boolean;
    index: number;
    size: number;
};

function Photo({ uri, label, size, fail }: { uri: string; label: string; size: number; fail: () => void }) {
    const [open, setOpen] = useState(false);
    const reduced = useReducedMotion();
    const insets = useSafeAreaInsets();
    const close = () => setOpen(false);
    return (
        <>
            <Pressable accessibilityRole="button" accessibilityLabel={t("open") + " · " + label}
                style={{ height: size }} onPress={() => setOpen(true)}>
                <Image source={uri} style={styles.flex} contentFit="cover" cachePolicy="none" onError={fail}
                    transition={reduced ? 0 : 125} accessibilityLabel={label} />
            </Pressable>
            {open && (
                <Modal visible animationType={reduced ? "none" : "fade"} onRequestClose={close}>
                    <View style={[styles.lightbox, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
                        <Pressable accessibilityRole="button" accessibilityLabel={t("close")} onPress={close}
                            style={[styles.circle, { alignSelf: "flex-end", margin: 8, marginRight: insets.right + 8 }]}>
                            <Ionicons aria-hidden accessible={false} color="white" name="close" size={25} />
                        </Pressable>
                        <Image source={uri} contentFit="contain" style={styles.flex} cachePolicy="none"
                            accessible accessibilityLabel={label} />
                        <Text style={styles.caption}>{label}</Text>
                    </View>
                </Modal>
            )}
        </>
    );
}

function Slide({ id, event, file, index, size }: SlideProps) {
    const load = useContext(MediaContext)?.load;
    const { theme, muted, surface } = useChatColors();
    const image = file.mimetype.startsWith("image/");
    const video = file.mimetype.startsWith("video/");
    const audio = file.mimetype.startsWith("audio/");
    const [preview, setPreview] = useState(image && !!load);
    const [loaded, setLoaded] = useState<LocalMedia>();
    const [failed, setFailed] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveFailed, setSaveFailed] = useState(false);
    const transfer = useRef<AbortController | undefined>(undefined);
    useEffect(() => () => transfer.current?.abort(), []);
    const [attempt, setAttempt] = useState(0);
    const label = file.alt || file.name;
    const failure = () => setFailed(true);
    const verifiedBytes = useCallback(async (signal: AbortSignal) => {
        if (!load || signal.aborted) throw new Error("Unavailable");
        const bytes = await load(id, event, index, signal);
        if (signal.aborted || bytes.byteLength !== file.size || await digestBytes(bytes) !== file.sha256)
            throw new Error("Damaged file");
        return bytes;
    }, [load, id, event, index, file.size, file.sha256]);

    useEffect(() => {
        if (!preview) return;
        const controller = new AbortController();
        const signal = controller.signal;
        let local: LocalMedia | undefined;
        const read = async () => {
            const bytes = await verifiedBytes(signal);
            if (signal.aborted) return;
            local = await temporaryMedia(bytes, file.name, file.mimetype);
            if (signal.aborted) local.dispose();
            else setLoaded(local);
        };
        read().catch(() => { if (!signal.aborted) failure(); });
        return () => { controller.abort(); local?.dispose(); };
    }, [preview, verifiedBytes, file.mimetype, file.name, attempt]);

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
    const begin = () => {
        setLoaded(undefined);
        setFailed(false);
        setPreview(true);
        setAttempt(n => n + 1);
    };

    return (
        <View style={{ backgroundColor: surface }}>
            {preview && !failed && (
                !loaded ? <View style={[styles.center, { height: size }]}><Loading /></View>
                    : image ? <Photo uri={loaded.uri} size={size} label={label} fail={failure} />
                    : video ? <InlineVideo uri={loaded.uri} height={size} label={label} />
                    : <View style={styles.row}><VoicePlayer uri={loaded.uri} /></View>
            )}
            {load && (failed || (!preview && (video || audio))) && (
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
                    disabled={!load} busy={saving} onPress={save} />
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
    const [width, setWidth] = useState(0);
    const [active, setActive] = useState(0);
    // Sample screens have no router, provider or downloadable file.
    const focused = useContext(MediaContext)?.active ?? true;
    const reduced = useReducedMotion();
    const pages = useRef<ComponentRef<typeof ScrollView>>(null);

    const change = (index: number) => {
        if (index < 0 || index >= files.length) return;
        pages.current?.scrollTo({ x: width * index, animated: !reduced });
        setActive(index);
    };
    const visual = files.some(file => /^(image|video)\//.test(file.mimetype));
    const size = visual ? Math.min(350, Math.round(width * .78)) : 70;
    const gallery = [styles.gallery, { borderColor: line, backgroundColor: field }];

    // A single document or voice note needs neither a measured width nor
    // a horizontal scroll view inside the conversation.
    if (files.length === 1 && !visual) {
        return (
            <View style={gallery}>
                {focused && visible ? (
                    <Slide id={item.id} file={files[0]} index={0} event={!!item.event} size={size} />
                ) : <View style={{ height: files[0].mimetype.startsWith("audio/") ? size + 53 : 53 }} />}
            </View>
        );
    }
    return (
        <View style={gallery}
            onLayout={e => setWidth(e.nativeEvent.layout.width - 2)}>
            {width > 0 && (
                <ScrollView ref={pages} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
                    scrollEnabled={files.length > 1} scrollEventThrottle={32}
                    onContentSizeChange={() => pages.current?.scrollTo({ x: width * active, animated: false })}
                    onMomentumScrollEnd={e => setActive(Math.min(files.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width))))}
                    onScroll={e => {
                        const page = e.nativeEvent.contentOffset.x / width;
                        const index = Math.round(page);
                        if (index !== active && Math.abs(page - index) < .015 && index >= 0 && index < files.length) {
                            setActive(index);
                        }
                    }}>
                    {files.map((file, index) => (
                        <View key={index + ":" + file.sha256} style={{ width }}>
                            {focused && visible && active === index ? (
                                <Slide id={item.id} file={file} index={index} event={!!item.event} size={size} />
                            ) : <View style={{ height: size + 53 }} />}
                        </View>
                    ))}
                </ScrollView>
            )}
            {files.length > 1 && (
                <View style={styles.controls}>
                    <ChatControl label={t("previous")} icon="chevron-back" disabled={!active} onPress={() => change(active - 1)} />
                    <Text accessibilityLiveRegion="polite" style={{ color: muted, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
                        {active + 1} / {files.length}
                    </Text>
                    <ChatControl label={t("next")} icon="chevron-forward" disabled={active === files.length - 1}
                        onPress={() => change(active + 1)} />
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
    lightbox: { flex: 1, backgroundColor: "#08090c" },
    circle: { width: 46, height: 46, backgroundColor: "#25272c", borderRadius: 23, alignItems: "center", justifyContent: "center" },
    caption: { color: "white", fontSize: 15, padding: 14, textAlign: "center" },
});
