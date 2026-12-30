import { useEffect, useSyncExternalStore } from "react";
import { AppState, Platform, View } from "react-native";
import { Text } from "@/components/Typography";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import { isDesktop } from "@/utils/desktop";
import { buildInfo } from "@/data/buildInfo";
import { supportsAutomaticDownload } from "@/data/updateClient";
import * as updates from "@/data/updates";
import type { ChangeNote } from "@/data/distribution";
import type { Delivery, Progress } from "@/data/updatePolicy";
import { Action, ConfirmAction, Note, Page, Section } from "./SchoolControls";
import { Disclosure, OptionLine } from "./OptionList";
import PwaInstallPrompt from "./PwaInstallPrompt";

const t = (id: string) => i18n.t("updates." + id);
const useUpdates = () => useSyncExternalStore(updates.subscribe, updates.snapshot, updates.snapshot);
const megabytes = (bytes: number) => (bytes / 1e6).toLocaleString(i18n.locale, { maximumFractionDigits: 1 }) + " MB";

export function UpdateChecks() {
    useEffect(() => {
        if (isDesktop) return;
        const stop = updates.watch();
        void updates.check();
        const listener = AppState.addEventListener("change", stage => {
            if (stage === "active") {
                const last = updates.snapshot().installation;
                void updates.check(false, last === "pending" || last === "requested" || last === "permission");
            }
        });
        return () => { stop(); listener.remove(); };
    }, []);
    return null;
}

function Change({ item }: { item: ChangeNote }) {
    const theme = useTheme();
    const name = Object.hasOwn(Ionicons.glyphMap, item.icon) ? item.icon as keyof typeof Ionicons.glyphMap : "sparkles-outline";
    return (
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
            <Ionicons accessible={false} name={name} color={theme.link} size={23} />
            <View style={{ flex: 1, gap: 4 }}>
                <Note strong>{item.title}</Note>
                <Note>{item.description}</Note>
            </View>
        </View>
    );
}

function Transfer({ progress }: { progress: Progress }) {
    const theme = useTheme();
    const percent = Math.floor(progress.saved / progress.total * 100);
    return (
        <View style={{ gap: 8 }}>
            <View accessibilityRole="progressbar" accessibilityLabel={t("downloading")}
                accessibilityValue={{ now: percent, min: 0, max: 100 }} style={{
                    height: 8, borderRadius: 4, backgroundColor: theme.disabled, overflow: "hidden",
                }}>
                <View style={{ height: 8, width: (percent + "%") as `${number}%`, backgroundColor: theme.link }} />
            </View>
            <Text style={{ color: theme.text, fontSize: 15, fontVariant: ["tabular-nums"] }}>
                {percent}% · {i18n.t("updates.remaining", { size: megabytes(progress.total - progress.saved) })}
                {progress.speed > 0 && " · " + megabytes(progress.speed) + "/s"}
            </Text>
        </View>
    );
}

function Status() {
    const { issue, installation, stale } = useUpdates();
    if (issue) return <Note alert>{t("error." + issue)}</Note>;
    if (stale) return <Note alert>{t("stale")}</Note>;
    if (installation) return <Note alert={installation === "failed"}>{t("result." + installation)}</Note>;
    return null;
}

function Review({ target }: { target: Delivery }) {
    const { progress, task, paused, stale, issue } = useUpdates();
    const notes = target.notes[i18n.locale === "it" ? "it" : "en"];
    const downloading = task === "download";
    const canDownload = target.download && !target.ready;
    return (
        <>
            {target.notes.critical && <Note strong alert>{t("critical")}</Note>}
            <Note>{t("kind." + target.kind)}{target.size ? " · " + megabytes(target.size) : ""}</Note>
            {notes.highlights.map((item, index) => <Change key={index} item={item} />)}
            <Disclosure title={i18n.t("releaseNotes.full")} icon="reader-outline">
                {notes.details.map((item, index) => <Change key={index} item={item} />)}
            </Disclosure>
            {progress && <Transfer progress={progress} />}
            <Status />
            {stale ? (
                <Action label={t("check")} icon="refresh-outline" primary busy={task === "check"}
                    disabled={!!task} onPress={() => void updates.check(true)} />
            ) : canDownload ? (
                <Action icon="cloud-download-outline" primary disabled={!!task} busy={downloading}
                    label={downloading ? t("downloading") : paused ? t("resume") : issue === "download"
                        ? i18n.t("commonActions.retry") : t("download")} onPress={() => void updates.download()} />
            ) : (
                <ConfirmAction icon="arrow-up-circle-outline" primary disabled={!!task} busy={task === "apply"}
                    prompt={t("confirm." + target.kind)} label={t("action." + target.kind)}
                    onPress={() => void updates.apply()} />
            )}
            {target.discard && downloading && <Action label={t("pause")} onPress={updates.pause} icon="pause-outline" />}
            {target.discard && !task && (progress || target.ready || paused) && (
                <Action label={t("discard")} icon="trash-outline" onPress={() => void updates.discard()} />
            )}
        </>
    );
}

export function useUpdateOffer() {
    const { pending, later, stale, options } = useUpdates();
    return !stale && options.automatic && later !== pending?.id ? pending : undefined;
}

export function UpdateOffer({ target }: { target: Delivery }) {
    return (
        <>
            <Note strong>{t("available")} · {target.version}</Note>
            <Review target={target} />
            <Action label={i18n.t("releaseNotes.later")} onPress={updates.later} />
        </>
    );
}

export default function UpdateSettings() {
    const { loaded, pending, checked, task, options, stale, unsupported, issue } = useUpdates();
    const check = () => void updates.check(true);
    const channel = i18n.t("releaseNotes." + buildInfo.channel);
    const installed = [buildInfo.version, buildInfo.number && t("build") + " " + buildInfo.number, channel].filter(Boolean).join(" · ");
    return (
        <Page title={t("title")}>
            <Section title="School Manager" icon="school-outline">
                <Note strong>{installed}</Note>
                {!!checked && (
                    <Note>{i18n.t("updates.checked", { time: new Date(checked).toLocaleString(i18n.locale) })}</Note>
                )}
                {!pending && (
                    <>
                        <Status />
                        {unsupported && <Note>{t("unsupported")}</Note>}
                        {!stale && !unsupported && !issue && checked && !task && <Note>{t("current")}</Note>}
                    </>
                )}
                {!isDesktop && <Action icon="refresh-outline" label={t("check")} disabled={!!task || !loaded}
                    busy={task === "check"} primary={!pending} onPress={check} />}
            </Section>
            {pending && (
                <Section title={t("available") + " · " + pending.version} icon="arrow-up-circle-outline">
                    <Review target={pending} />
                </Section>
            )}
            {!isDesktop && (
                <Section title={t("preferences")} icon="options-outline">
                    <OptionLine icon="time-outline" title={t("automatic")} disabled={!loaded}
                        checked={options.automatic} onPress={() => updates.configure({ automatic: !options.automatic })} />
                    {supportsAutomaticDownload && options.automatic && (
                        <OptionLine icon="cloud-download-outline" title={t("automaticDownload")}
                            detail={t("automaticDetail")} checked={options.download}
                            onPress={() => updates.configure({ download: !options.download })} />
                    )}
                    {supportsAutomaticDownload && options.download && (
                        <OptionLine icon="wifi-outline" title={t("wifi")} checked={options.wifi}
                            onPress={() => updates.configure({ wifi: !options.wifi })} />
                    )}
                    {Platform.OS === "web" && <PwaInstallPrompt />}
                </Section>
            )}
            <Section>
                <OptionLine title={t("latest")} icon="sparkles-outline" onPress={() => router.push({
                    pathname: "/profile/settings/[page]", params: { page: "changelog-" + buildInfo.identity },
                })} />
                <OptionLine title={i18n.t("releaseNotes.history")} icon="newspaper-outline"
                    onPress={() => router.push("/profile/settings/changelog")} />
            </Section>
        </Page>
    );
}
