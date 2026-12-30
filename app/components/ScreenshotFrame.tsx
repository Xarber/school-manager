import { lazy, Suspense } from "react";
import { Image, Platform, useWindowDimensions, View } from "react-native";
import { Text } from "@/components/Typography";
import * as Device from "expo-device";
import { Ionicons } from "@expo/vector-icons";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import { captureIndex } from "@/data/captureIndex";
import { CaptureDetails, deviceClass, targetName } from "@/data/screenshots";
import { SampleFeature } from "@/data/samples";
import { buildInfo } from "@/data/buildInfo";
import { isDesktop } from "@/utils/desktop";
import manifest from "@/assets/images/screenshots.json";

const SampleScreen = lazy(() => import("./SampleScreen"));

export default function ScreenshotFrame({ feature }: { feature: SampleFeature }) {
    const { width, height } = useWindowDimensions();
    const theme = useTheme();
    const tablet = Platform.OS === "ios" ? Platform.isPad : Device.deviceType === Device.DeviceType.TABLET
        || (Device.deviceType === null && Math.min(width, height) >= 600);
    const device = deviceClass(Platform.OS, width, tablet, isDesktop);
    const desktop = device === "webDesktop" || device === "desktop";
    const web = device === "webDesktop" || device === "webMobile";
    const locale = i18n.locale === "it" ? "it" : "en";
    const file = targetName({ device, locale, version: buildInfo.version, revision: null, theme: theme.type }, feature);
    const image = (manifest.captures as CaptureDetails[]).find(item => item.file === file && item.version === buildInfo.version);
    const src = captureIndex[file]?.();
    const label = i18n.t("samples." + feature);

    if (!image || !src) {
        // Stay honest when a platform has not been captured. Render the real
        // sample directly with its own label, without borrowing another device.
        return (
            <View accessible accessibilityRole="image" accessibilityLabel={label} pointerEvents="none" style={{ width: "100%", gap: 8 }}>
                <Text style={{ color: theme.text, textAlign: "center", fontSize: 13 }}>{i18n.t("samples.reference")}</Text>
                <View style={{ overflow: "hidden", borderRadius: 18 }}>
                    <Suspense fallback={<Ionicons name="school-outline" size={40} color={theme.text} />}>
                        <SampleScreen feature={feature} theme={theme.type} wide={false} />
                    </Suspense>
                </View>
            </View>
        );
    }

    const aspectRatio = image.width / image.height;
    const maxHeight = height < 440 ? Math.max(132, height - 160)
        : desktop ? 460 : Math.min(Math.max(height * 0.4, 225), 480);
    const frame = theme.type === "light" ? "#d6dfef" : "#374153";
    const rim = web ? 2 : tablet ? 9 : 6;
    const radius = desktop ? 15 : device === "iphone" ? 30 : tablet ? 17 : 23;
    return (
        <View style={{ alignSelf: "center", width: "100%", maxWidth: Math.min(maxHeight * aspectRatio, desktop ? 760 : tablet ? 530 : 360),
            backgroundColor: frame, borderColor: frame, borderWidth: rim, borderRadius: radius, overflow: "hidden" }}>
            {web || desktop ? (
                <View style={{ flexDirection: "row", height: desktop ? 30 : 23, gap: 5, paddingHorizontal: 10, alignItems: "center" }}>
                    {[0, 1, 2].map(dot => <View key={dot} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: "#7889a1" }} />)}
                    <View style={{ marginHorizontal: 15, marginRight: 45, flex: 1, height: 12, borderRadius: 6, backgroundColor: theme.card }} />
                </View>
            ) : !tablet && (
                <View style={{ paddingVertical: 5, backgroundColor: "#111", alignItems: "center" }}>
                    <View style={{ width: device === "iphone" ? 52 : 8, height: 8, borderRadius: 6, backgroundColor: "#384151" }} />
                </View>
            )}
            {/* React Native Web adds the PNG's intrinsic height when only width
                is set. Size the frame first so each device keeps its real ratio. */}
            <View style={{ width: "100%", aspectRatio }}>
                <Image accessible accessibilityRole="image" source={src} accessibilityLabel={label}
                    resizeMode="contain" style={{ width: "100%", height: "100%" }} />
            </View>
        </View>
    );
}
