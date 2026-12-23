import { useState } from "react";
import { Platform } from "react-native";
import { useAppLockContext } from "@/constants/AuthContext";
import i18n from "@/constants/i18n";
import type { DeviceLock } from "@/utils/deviceLock";
import { Note, Page, Section } from "./SchoolControls";
import { OptionLine } from "./OptionList";

export default function LockSettings() {
    const { change, settings } = useAppLockContext();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const update = async (next: DeviceLock) => {
        setBusy(true);
        setError("");
        try {
            if (!await change(next)) setError(i18n.t("lock.cancelled"));
        } catch {
            setError(i18n.t("lock.required"));
        } finally {
            setBusy(false);
        }
    };
    return (
        <Page title={i18n.t("profile.settings.applock.stack.title")}>
            <Section>
                {Platform.OS === "web" ? <Note>{i18n.t("lock.native")}</Note> : (
                    <>
                        <OptionLine title={i18n.t("profile.settings.applock.switch")} icon="lock-closed-outline"
                            disabled={busy} checked={settings.enabled}
                            onPress={() => update({ enabled: !settings.enabled, background: settings.background })} />
                        <Note>{i18n.t("lock.explanation")}</Note>
                        {settings.enabled && <OptionLine title={i18n.t("lock.background")} icon="phone-portrait-outline"
                            disabled={busy} checked={settings.background}
                            onPress={() => update({ ...settings, background: !settings.background })} />}
                        {!!error && <Note alert>{error}</Note>}
                    </>
                )}
            </Section>
        </Page>
    );
}
