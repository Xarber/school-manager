// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import i18n from "@/constants/i18n";
import type { Sharing } from "@/data/chat";
import { elapsed, fileSize, LocalMedia, maxVoiceSeconds, MediaDraft, Publication, selectionError } from "@/data/chatMedia";
import { pickMedia } from "@/utils/localMedia";
import { useVoiceDraft } from "@/utils/useVoiceDraft";
import { ChatControl, useChatColors } from "./ChatIdentity";
import { Action, Field, Note, Row } from "./SchoolControls";
import DateField from "./DateField";
import VoicePlayer from "./VoicePlayer";

const t = (key: string) => i18n.t("media." + key);
const appear = FadeIn.duration(150).reduceMotion(ReduceMotion.System);
const initialDate = () => {
    const date = new Date();
    date.setHours(date.getHours() + 1, 0, 0, 0);
    return date;
};

type PreviewProps = {
    file: LocalMedia;
    position: number;
    disabled: boolean;
    remove: () => void;
    describe: (alt: string) => void;
};

function Preview({ file, position, disabled, remove, describe }: PreviewProps) {
    const { surface, muted, theme, field } = useChatColors();
    const photo = file.mimetype.startsWith("image/");
    const video = file.mimetype.startsWith("video/");
    const audio = file.mimetype.startsWith("audio/");
    const { width } = useWindowDimensions();
    return (
        <View style={[styles.preview, { backgroundColor: surface, width: Math.min(width - 72, 278) }]}>
            <View style={styles.row}>
                {audio ? <VoicePlayer uri={file.uri} /> : (
                    <>
                        {photo ? <Image source={file.uri} cachePolicy="none" style={styles.thumbnail} contentFit="cover" />
                            : <Ionicons aria-hidden accessible={false} color={muted} size={24}
                                name={video ? "videocam-outline" : "document-outline"} />}
                        <View style={styles.flex}>
                            <Text style={{ color: theme.text, fontWeight: "600" }} numberOfLines={1}>{file.name}</Text>
                            <Text style={{ color: muted, fontSize: 13 }}>{fileSize(file.size)}</Text>
                        </View>
                    </>
                )}
                <ChatControl icon="close-circle" label={t("discard") + " " + position} disabled={disabled} onPress={remove} />
            </View>
            {(photo || video) && (
                <TextInput placeholder={t("describe")} accessibilityLabel={t("describe") + " " + position}
                    placeholderTextColor={muted} style={[styles.description, { color: theme.text, backgroundColor: field }]}
                    value={file.alt || ""} maxLength={400} onChangeText={describe} editable={!disabled} />
            )}
        </View>
    );
}

export function useMediaComposer(limits: Sharing | undefined, feed: boolean, busy: boolean,
    saved: MediaDraft | undefined, save: (next: MediaDraft) => void) {
    const [start] = useState(initialDate);
    const draft: MediaDraft = saved ?? { type: "message", title: "", date: start, location: "", files: [] };
    const { files, type, title, location, date } = draft;
    const [open, setOpen] = useState(false);
    const [choosing, setChoosing] = useState(false);
    const [issue, setIssue] = useState("");
    const version = useRef(0);
    const pending = useRef(false);
    const mounted = useRef(false);
    const { field, muted, theme } = useChatColors();
    const { height } = useWindowDimensions();

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    const reset = useCallback(() => {
        version.current++;
        setOpen(false);
        setIssue("");
    }, []);

    const replace = (next: LocalMedia[]) => {
        setIssue("");
        save({ ...draft, files: next });
    };

    const attach = (picked: LocalMedia[]) => {
        if (!picked.length) return;
        const next = [...files, ...picked];
        const problem = limits ? selectionError(next, limits) : "invalid";
        if (!mounted.current || problem) {
            picked.forEach(file => file.dispose());
            if (mounted.current && problem) setIssue(problem);
            return;
        }
        replace(next);
        setOpen(false);
    };
    const voice = useVoiceDraft(file => attach([file]), () => setIssue("microphone"));
    const canShare = !!limits && limits.maxBytes > 0;
    const canPublish = feed && limits?.canPublish;
    const disabled = busy || choosing || voice.recording;
    const remaining = (limits?.maxFiles ?? 0) - files.length;
    const choose = async (source: "library" | "files") => {
        if (pending.current || disabled || remaining <= 0) return;
        pending.current = true;
        const request = version.current;
        setChoosing(true);
        setIssue("");
        try {
            const picked = await pickMedia(source, remaining);
            if (request === version.current) attach(picked);
            else picked.forEach(file => file.dispose());
        } catch (error) {
            if (mounted.current) setIssue(error instanceof RangeError ? "count" : "invalid");
        } finally {
            pending.current = false;
            if (mounted.current) setChoosing(false);
        }
    };
    const select = (choice: Publication) => {
        const when = choice === "event" && type !== choice && !title ? initialDate() : date;
        save({ ...draft, type: choice, date: when });
        setOpen(false);
    };
    const event = type === "event" ? { title, date: date.toISOString(), location } : undefined;
    const unavailable = (type !== "message" && !canPublish)
        || (files.length > 0 && (!limits || !!selectionError(files, limits)));
    const ready = !disabled && !unavailable && (!event || !!title.trim());

    const button = (canShare || canPublish || type !== "message") ? (
        <ChatControl icon={open ? "close-circle" : "add-circle-outline"} label={t("add")}
            busy={choosing} disabled={disabled} expanded={open} onPress={() => {
                Keyboard.dismiss();
                setOpen(!open);
                setIssue("");
            }} />
    ) : undefined;

    const tray = (open || files.length > 0 || type !== "message" || voice.recording || !!issue) ? (
        <Animated.View entering={appear} style={[styles.tray, { backgroundColor: field }]}>
            {open && !voice.recording && (
                <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: Math.max(100, height * .32) }}
                    contentContainerStyle={styles.menu} nestedScrollEnabled>
                    {canPublish && (
                        <Row>
                            <Action label={t("message")} selected={type === "message"} icon="text-outline"
                                onPress={() => select("message")} disabled={disabled} />
                            <Action label={t("announcement")} selected={type === "announcement"} icon="megaphone-outline"
                                onPress={() => select("announcement")} disabled={disabled} />
                            <Action label={t("event")} selected={type === "event"} icon="calendar-outline"
                                onPress={() => select("event")} disabled={disabled} />
                        </Row>
                    )}
                    {canShare && (
                        <>
                            <Row>
                                <Action label={t("library")} icon="images-outline" onPress={() => choose("library")}
                                    disabled={disabled || remaining < 1} />
                                <Action label={t("files")} icon="document-outline" onPress={() => choose("files")}
                                    disabled={disabled || remaining < 1} />
                                {!feed && <Action label={t("voice")} icon="mic-outline" disabled={disabled || remaining < 1}
                                    onPress={() => { setOpen(false); setIssue(""); void voice.start(); }} />}
                            </Row>
                            <Text style={{ color: muted, fontSize: 13 }}>
                                {i18n.t("media.limit", { number: limits.maxFiles, size: fileSize(limits.maxBytes) })}
                            </Text>
                        </>
                    )}
                </ScrollView>
            )}
            {voice.recording && (
                <View style={styles.row}>
                    <ChatControl label={t("cancel")} icon="trash-outline" onPress={() => voice.stop(false)} />
                    <Ionicons aria-hidden accessible={false} color={theme.link} name="mic" size={19} />
                    <Text style={[styles.flex, { color: theme.text, fontVariant: ["tabular-nums"] }]}>
                        {voice.seconds === undefined ? t("voice") : elapsed(voice.seconds) + " / " + elapsed(maxVoiceSeconds)}
                    </Text>
                    <ChatControl icon="stop-circle" label={t("stop")} onPress={() => voice.stop(true)} busy={voice.pending} />
                </View>
            )}
            {type !== "message" && (
                <View style={styles.row}>
                    <Ionicons aria-hidden accessible={false} name={event ? "calendar-outline" : "megaphone-outline"} size={20} color={theme.link} />
                    <Text style={[styles.flex, { color: theme.text, fontWeight: "600" }]}>{t(type)}</Text>
                    <ChatControl icon="close" label={t("message")} onPress={() => select("message")} disabled={disabled} />
                </View>
            )}
            {event && (
                <View pointerEvents={busy ? "none" : "auto"} style={styles.menu}>
                    <Field label={t("title")} value={title} maxLength={120} editable={!disabled}
                        onChangeText={value => save({ ...draft, title: value })} />
                    <DateField value={date} onChange={value => save({ ...draft, date: value })} />
                    <Field label={i18n.t("school.location")} value={location} maxLength={150} editable={!disabled}
                        onChangeText={value => save({ ...draft, location: value })} />
                </View>
            )}
            {files.length > 0 && (
                <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={styles.previews}>
                    {files.map((file, index) => (
                        <Preview key={file.uri} file={file} position={index + 1} disabled={disabled}
                            remove={() => replace(files.filter(item => file !== item))}
                            describe={alt => replace(files.map(item => file === item ? { ...file, alt } : item))} />
                    ))}
                </ScrollView>
            )}
            {(!!issue || unavailable) && <Note alert>{t(unavailable ? "unavailable" : issue)}</Note>}
        </Animated.View>
    ) : undefined;

    return { type, files, event, reset, button, tray, ready, hasContent: !!event || files.length > 0, stop: voice.stop };
}

const styles = StyleSheet.create({
    flex: { flex: 1, minWidth: 0 },
    tray: { marginTop: 6, padding: 8, gap: 7, borderRadius: 20 },
    menu: { gap: 10, paddingHorizontal: 4, paddingVertical: 5 },
    row: { flexDirection: "row", alignItems: "center", gap: 7 },
    previews: { gap: 9 },
    preview: { paddingLeft: 9, paddingVertical: 6, borderRadius: 15, gap: 4 },
    thumbnail: { width: 52, height: 52, borderRadius: 10 },
    description: { paddingHorizontal: 10, minHeight: 44, fontSize: 15, borderRadius: 9, marginRight: 8 },
});
