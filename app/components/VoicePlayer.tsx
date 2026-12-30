// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { Text } from "@/components/Typography";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useFocusEffect } from "expo-router";
import { elapsed } from "@/data/chatMedia";
import i18n from "@/constants/i18n";
import { ChatControl, useChatColors } from "./ChatIdentity";

export default function VoicePlayer({ uri }: { uri: string }) {
    const player = useAudioPlayer(uri, { updateInterval: 250 });
    const status = useAudioPlayerStatus(player);
    const { surface, muted, line, theme } = useChatColors();
    const [failed, setFailed] = useState(false);
    const time = status.currentTime;
    const duration = status.duration;
    const progress = duration > 0 && Number.isFinite(time) ? Math.min(1, Math.max(0, time / duration)) : 0;

    useFocusEffect(useCallback(() => {
        const listener = AppState.addEventListener("change", stage => {
            if (stage !== "active" && player.playing) player.pause();
        });
        return () => { listener.remove(); if (player.playing) player.pause(); };
    }, [player]));

    const toggle = async () => {
        try {
            setFailed(false);
            if (status.playing) return player.pause();
            if (progress === 1 || status.didJustFinish) await player.seekTo(0);
            player.play();
        } catch {
            setFailed(true);
        }
    };

    return (
        <View style={[styles.player, { backgroundColor: surface }]}>
            <ChatControl label={i18n.t(status.playing ? "media.pause" : "media.play")} onPress={toggle}
                icon={status.playing ? "pause" : "play"} busy={status.isBuffering && !status.isLoaded} />
            <View style={styles.info}>
                <View style={[styles.track, { backgroundColor: line }]}>
                    <View style={[styles.track, { backgroundColor: theme.link, width: (progress * 100 + "%") as `${number}%` }]} />
                </View>
                <Text style={{ color: muted, fontSize: 13, fontVariant: ["tabular-nums"] }}>
                    {failed || status.playbackState === "error" ? i18n.t("media.playFailed")
                        : elapsed(time) + (duration > 0 && Number.isFinite(duration) ? " / " + elapsed(duration) : "")}
                </Text>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    player: { flex: 1, flexDirection: "row", alignItems: "center", borderRadius: 16, minHeight: 54, paddingRight: 10 },
    info: { flex: 1, gap: 5 },
    track: { height: 4, borderRadius: 2 },
});
