// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from "react";
import { Modal, Platform, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import i18n from "@/constants/i18n";
import type { ChatMedia } from "@/data/chat";
import AlbumControl from "./AlbumControl";
import AttachmentPages, { AttachmentPosition } from "./AttachmentPages";
import Loading from "./Loading";
import { Attachment, useAttachmentPreview } from "./useAttachmentPreview";

const t = (key: string) => i18n.t("media." + key);

function FullPhoto({ uri, file, fail }: { uri: string; file: ChatMedia; fail: () => void }) {
    const reduced = useReducedMotion();
    return (
        <Image source={uri} contentFit="contain" style={styles.full} cachePolicy="none" onError={fail}
            transition={reduced ? 0 : 125} accessible accessibilityLabel={file.alt || file.name} />
    );
}

function OtherPhoto(props: Attachment) {
    const { failed, begin, uri, failure } = useAttachmentPreview(props);
    if (uri && !failed) return <FullPhoto uri={uri} file={props.file} fail={failure} />;
    return (
        <View style={[styles.full, styles.center]}>
            {failed ? <AlbumControl icon="reload" label={t("retry")} onPress={begin} /> : <Loading color="#fff" />}
        </View>
    );
}

type Props = Omit<Attachment, "file"> & { files: ChatMedia[]; uri: string; close: () => void; fail: () => void };

export default function PhotoViewer({ id, event, files, index, uri, close, fail }: Props) {
    const insets = useSafeAreaInsets();
    const reduced = useReducedMotion();
    // Display photos only. Download requests must still use the original
    // positions in an album containing videos, voice notes or documents.
    const photos = files.flatMap((file, i) => file.mimetype.startsWith("image/") ? [i] : []);
    const [page, setPage] = useState(() => photos.indexOf(index));
    const count = photos.length;
    const selected = Math.min(page, count - 1);
    const current = photos[selected];

    useEffect(() => {
        if (Platform.OS !== "web" || count < 2) return;
        const key = (event: KeyboardEvent) => {
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const step = event.key === "ArrowLeft" ? -1 : 1;
            setPage(value => Math.max(0, Math.min(count - 1, value + step)));
        };
        document.addEventListener("keydown", key);
        return () => document.removeEventListener("keydown", key);
    }, [count]);

    if (current === undefined) return null;
    const file = files[current];
    return (
        <Modal visible accessibilityLabel={file.alt || file.name} animationType={reduced ? "none" : "fade"} onRequestClose={close}
            supportedOrientations={["portrait", "landscape"]}>
            <View accessibilityViewIsModal onAccessibilityEscape={close} style={[styles.screen, {
                paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right,
            }]}>
                <View style={styles.bar}>
                    {count > 1 && <>
                        <AlbumControl icon="chevron-back" label={t("previousPhoto")} disabled={!selected}
                            onPress={() => setPage(selected - 1)} />
                        <AttachmentPosition active={selected} count={count} full color="white" />
                        <AlbumControl icon="chevron-forward" label={t("nextPhoto")} disabled={selected === count - 1}
                            onPress={() => setPage(selected + 1)} />
                    </>}
                    <View style={styles.spacer} />
                    <AlbumControl icon="close" label={t("close")} onPress={close} />
                </View>
                <AttachmentPages full count={count} active={selected} change={setPage}>
                    {() => current === index
                        ? <FullPhoto uri={uri} file={file} fail={fail} />
                        : <OtherPhoto key={current + ":" + file.sha256} id={id} event={event} index={current} file={file} />}
                </AttachmentPages>
                <ScrollView key={current} style={styles.description}>
                    <Text style={styles.caption}>{file.alt || file.name}</Text>
                </ScrollView>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    screen: { flex: 1, backgroundColor: "#08090c" },
    full: { flex: 1, minHeight: 0 },
    center: { alignItems: "center", justifyContent: "center" },
    bar: { flexDirection: "row", alignItems: "center", padding: 8, gap: 8 },
    spacer: { flexGrow: 1 },
    description: { flexGrow: 0, maxHeight: "25%" },
    caption: { color: "white", fontSize: 15, padding: 14, textAlign: "center" },
});
