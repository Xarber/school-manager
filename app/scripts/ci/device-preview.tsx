// SPDX-License-Identifier: AGPL-3.0-only
// This is the entire root of the temporary capture client. No login,
// persisted user data, notification registration or network providers.
import { registerRootComponent } from "expo";
import Constants from "expo-constants";
import * as Device from "expo-device";
import { File, Paths } from "expo-file-system";
import { useFonts } from "expo-font";
import { Ionicons } from "@expo/vector-icons";
import { ComponentRef, useEffect, useRef, useState } from "react";
import { Platform, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { buildInfo } from "@/data/buildInfo";
import { setLocale } from "@/constants/i18n";
import { sampleFeatures } from "@/data/samples";
import { Capture, CaptureDetails, deviceClass, imageBytes, targetName } from "@/data/screenshots";
import { capturePreview } from "@/utils/captureScreens";
import { isDesktop } from "@/utils/desktop";
import SampleScreen from "@/components/SampleScreen";
import ChatProbe from "./chat-probe";
import SchoolsProbe from "./schools-probe";
import PickerProbe from "./picker-probe";

const batch = (["en", "it"] as const).flatMap(locale =>
    (["light", "dark"] as const).flatMap(theme => sampleFeatures.map(feature => ({ feature, locale, theme }))));
const desktop = globalThis as typeof globalThis & {
    sampleFrame?: Omit<CaptureDetails, "width" | "height" | "captured">;
    sampleNext?: (file: string) => boolean;
    sampleFailure?: string;
};
const target = Constants.expoConfig?.extra?.captureTarget;

async function save(result: Capture, entries: CaptureDetails[]) {
    const bytes = imageBytes(result.image);
    await new File(Paths.document, result.details.file).write(bytes);
    entries.push(result.details);
    if (entries.length === batch.length) {
        const { checkMedia } = await import("./media-probe");
        const media = await checkMedia(result.details, bytes.slice().buffer);
        await new File(Paths.document, "screenshots.json").write(JSON.stringify({ schemaVersion: 1, captures: entries, media }));
    }
}

function renderError(reason: string) {
    if (isDesktop) desktop.sampleFailure = reason;
    else if (Platform.OS !== "web") new File(Paths.document, "capture-error.txt").writeSync(reason);
}

function DevicePreview() {
    const [ready, fontError] = useFonts(Ionicons.font);
    const [index, setIndex] = useState(0);
    const [failed, setFailed] = useState(false);
    const entries = useRef<CaptureDetails[]>([]);
    const view = useRef<ComponentRef<typeof View>>(null);
    const { width, height } = useWindowDimensions();
    const tablet = Platform.OS === "ios" ? Platform.isPad : Device.deviceType === Device.DeviceType.TABLET
        || (Device.deviceType === null && Math.min(width, height) >= 600);
    const device = deviceClass(Platform.OS, width, tablet, isDesktop);
    const item = batch[index];

    useEffect(() => {
        if (!item || failed) return;
        const controller = new AbortController();
        const { signal } = controller;

        async function take() {
            if (fontError) throw fontError;
            if (!ready) return;
            const config = {
                locale: item.locale, theme: item.theme, device, version: buildInfo.version, revision: buildInfo.revision,
            };
            if (isDesktop) {
                // Capture actual WebKit pixels via the driver. Keep the same
                // frame mounted until the controller accepts the matching PNG.
                await document.fonts.ready;
                if (signal.aborted) return;
                const file = targetName(config, item.feature);
                await new Promise<void>(resolve => {
                    desktop.sampleFrame = { ...config, source: "desktop", feature: item.feature, file };
                    desktop.sampleNext = name => {
                        if (signal.aborted || name !== file) return false;
                        delete desktop.sampleFrame;
                        delete desktop.sampleNext;
                        resolve();
                        return true;
                    };
                    signal.addEventListener("abort", resolveOnAbort, { once: true });
                    function resolveOnAbort() {
                        delete desktop.sampleFrame;
                        delete desktop.sampleNext;
                        resolve();
                    }
                });
            } else {
                const result = await capturePreview(view, item.feature, config, signal);
                if (signal.aborted) return;
                await save(result, entries.current);
            }
            if (signal.aborted) return;
            const next = batch[index + 1];
            if (next && next.locale !== item.locale) setLocale(next.locale);
            setIndex(index + 1);
        }

        void take().catch(error => {
            if (signal.aborted) return;
            setFailed(true);
            const stage = entries.current.length === batch.length ? "media" : [item.locale, item.theme, item.feature].join(" ");
            renderError([device, stage, error?.name ?? "CaptureError"].join(" "));
        });
        return () => controller.abort();
    }, [device, failed, fontError, index, item, ready]);

    if (failed) return <Text>Capture failed</Text>;
    if (!item) return isDesktop ? <PickerProbe /> : <ChatProbe><SchoolsProbe><PickerProbe /></SchoolsProbe></ChatProbe>;
    if (!ready) return null;
    return (
        <ScrollView removeClippedSubviews={false}>
            <View ref={view} key={index} nativeID="sample-screen" collapsable={false} pointerEvents="none">
                <SampleScreen feature={item.feature} theme={item.theme} wide={width >= 820} />
            </View>
        </ScrollView>
    );
}

if (target !== (isDesktop ? "desktop" : Platform.OS) || !buildInfo.revision ||
    buildInfo.channel !== "development" || buildInfo.variant !== "development" ||
    (!isDesktop && (Device.isDevice || Platform.OS === "web"))) {
    throw new Error("Run the isolated preview on the matching simulator or emulator.");
}
setLocale(batch[0].locale);
registerRootComponent(DevicePreview);
