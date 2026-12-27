// SPDX-License-Identifier: AGPL-3.0-only
import { useEvent } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import i18n from "@/constants/i18n";
import { Note } from "./SchoolControls";

export default function InlineVideo({ uri, height, label }: { uri: string; height: number; label: string }) {
    const player = useVideoPlayer(uri);
    const { status } = useEvent(player, "statusChange", { status: player.status });
    if (status === "error") return <Note alert>{i18n.t("media.playFailed")}</Note>;
    return <VideoView style={{ height, backgroundColor: "#08090c" }} player={player} nativeControls playsInline
        fullscreenOptions={{ enable: true }} contentFit="contain" accessibilityLabel={label} />;
}
