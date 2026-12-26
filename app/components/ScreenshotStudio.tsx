import { ComponentRef, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Image, Platform, useWindowDimensions, View } from "react-native";
import * as Device from "expo-device";
import { router } from "expo-router";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import { buildInfo } from "@/data/buildInfo";
import { developer } from "@/data/developerMode";
import { SampleFeature, sampleFeatures } from "@/data/samples";
import { Appearance, Capture, CaptureConfig, CaptureGroup, captureGroup, deviceClass, DeviceClass } from "@/data/screenshots";
import { isDesktop } from "@/utils/desktop";
import { capturePreview, exportCapture, exportCaptures } from "@/utils/captureScreens";
import { Action, Note, Page, Row, Section } from "./SchoolControls";
import { Choice, Disclosure, OptionLine } from "./OptionList";
import SampleScreen from "./SampleScreen";

const t = (key: string) => i18n.t("samples." + key);
const options = <T extends string>(keys: readonly T[]) => keys.map(value => ({ value, title: t(value) }));
const useSamples = () => useSyncExternalStore(developer.subscribe, developer.samples, () => false);
type Task = { config: CaptureConfig; features: SampleFeature[]; index: number };

export function SampleOptions({ inStudio }: { inStudio?: boolean }) {
    const active = useSamples();
    return (
        <>
            <OptionLine checked={active} title={t("enable")} icon="flask-outline" onPress={developer.toggleSamples}
                detail={active ? t("enabled") : undefined} />
            {!inStudio && <OptionLine icon="camera-outline" title={t("title")}
                onPress={() => router.push("/profile/settings/screenshots")} />}
        </>
    );
}

function Renderer() {
    const { width, height } = useWindowDimensions();
    const appearance = useTheme();
    const [theme, setTheme] = useState<Appearance>(appearance.type);
    const [feature, setFeature] = useState<SampleFeature>("agenda");
    const [scope, setScope] = useState<CaptureGroup>("current");
    const [mobile, setMobile] = useState(false);
    const [task, setTask] = useState<Task>();
    const [captures, setCaptures] = useState<Capture[]>([]);
    const [message, setMessage] = useState("");
    const [sharing, setSharing] = useState(false);
    const view = useRef<ComponentRef<typeof View>>(null);
    const tablet = Platform.OS === "ios" ? Platform.isPad : Device.deviceType === Device.DeviceType.TABLET
        || (Device.deviceType === null && Math.min(width, height) >= 600);
    const current = deviceClass(Platform.OS, width, tablet, isDesktop);
    const device = mobile && current === "webDesktop" ? "webMobile" : current;
    const config: CaptureConfig = {
        device, theme, locale: i18n.locale === "it" ? "it" : "en", revision: buildInfo.revision || null, version: buildInfo.version,
    };
    const displayed = task?.features[task.index] ?? feature;
    const busy = !!task || sharing;
    const wide = device !== "webMobile" && width >= 820;
    const targets = captureGroup(scope, feature, config, captures.map(item => item.details));

    useEffect(() => {
        if (!task) return;
        const controller = new AbortController();
        const { signal } = controller;
        const run = async () => {
            if (task.config.device !== device) throw new Error("Viewport changed during capture.");
            const capture = await capturePreview(view, displayed, task.config, signal);
            if (signal.aborted) return;
            setCaptures(previous => [capture, ...previous.filter(item => item.details.file !== capture.details.file)]);
            const index = task.index + 1;
            setTask(index < task.features.length ? { ...task, index } : undefined);
        };
        void run().catch(() => {
            if (!signal.aborted) {
                setMessage(t("failure"));
                setTask(undefined);
            }
        });
        return () => controller.abort();
    }, [task, displayed, device]);

    const share = async (item?: Capture) => {
        setSharing(true);
        setMessage("");
        try {
            if (item) await exportCapture(item);
            else await exportCaptures(captures);
        } catch {
            setMessage(i18n.t("commonActions.error"));
        } finally {
            setSharing(false);
        }
    };
    return (
        <>
            <Section>
                <Choice value={feature} title={t("feature")} options={options(sampleFeatures)} change={setFeature} disabled={busy} />
                <Disclosure title={t("preview")} icon="options-outline" detail={t(device) + " · " + t(theme)}>
                    {current === "webDesktop" && (
                        <Choice<DeviceClass> title={t("device")} value={device}
                            change={value => setMobile(value === "webMobile")} disabled={busy}
                            options={options(["webMobile", "webDesktop"] as const)} />
                    )}
                    <Choice title={t("theme")} value={theme} options={options(["light", "dark"] as const)}
                        disabled={busy} change={setTheme} />
                    <Choice title={t("scope")} value={scope} options={options(["current", "all", "latest", "outdated"] as const)}
                        disabled={busy} change={setScope} />
                </Disclosure>
                {task ? <>
                    <Note>{i18n.t("samples.progress", { current: task.index + 1, total: task.features.length })}</Note>
                    <Action label={i18n.t("commonActions.cancel")} onPress={() => setTask(undefined)} />
                </> : targets.length ? (
                    <Action primary label={t("render") + " · " + targets.length}
                        icon="camera-outline" disabled={busy} onPress={() => {
                            setMessage("");
                            setTask({ config, features: targets, index: 0 });
                        }} />
                ) : <Note>{t("complete")}</Note>}
                {!!message && <Note alert>{message}</Note>}
            </Section>
            <View style={{ overflow: "hidden", borderRadius: 16, alignSelf: "center", width: "100%",
                maxWidth: device === "webMobile" ? 390 : 1120 }}>
                <View ref={view} testID={"sample-" + displayed + "-" + theme} collapsable={false} pointerEvents="none">
                    <SampleScreen key={displayed + theme} feature={displayed} wide={wide} theme={theme} />
                </View>
            </View>
            {!!captures.length && <Section title={t("captures") + " · " + captures.length} icon="images-outline">
                <Row>
                    <Action label={t("zip")} icon="archive-outline" onPress={() => share()} disabled={busy} />
                    <Action label={t("clear")} icon="close-outline" disabled={busy} onPress={() => setCaptures([])} />
                </Row>
                {captures.map(item => {
                    const { details } = item;
                    return (
                        <Disclosure key={details.file} title={t(details.feature)}
                            detail={[t(details.device), t(details.theme), details.width + " × " + details.height].join(" · ")}>
                            <Image accessibilityRole="image" accessibilityLabel={t(details.feature)} source={{ uri: item.image }}
                                style={{ width: "100%", aspectRatio: details.width / details.height }} resizeMode="contain" />
                            <Action label={t("save")} icon="download-outline" onPress={() => share(item)} disabled={busy} />
                            <Action label={t("refresh")} icon="refresh-outline" disabled={busy || device !== details.device}
                                onPress={() => {
                                    setTheme(details.theme);
                                    setFeature(details.feature);
                                    setTask({ config: { ...config, theme: details.theme }, features: [details.feature], index: 0 });
                                }} />
                        </Disclosure>
                    );
                })}
            </Section>}
        </>
    );
}

export default function ScreenshotStudio() {
    const active = useSamples();
    return (
        <Page title={t("title")} wide>
            <Section title={t("title")} icon="camera-outline">
                <SampleOptions inStudio />
                {!active && <Note>{t("help")}</Note>}
            </Section>
            {active && <Renderer />}
        </Page>
    );
}
