import { useState } from "react";
import { Pressable, View } from "react-native";
import { Text } from "@/components/Typography";
import { useIsFocused } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { accentColor, accents, activeTheme, palette, Preference, publicThemes } from "@/constants/appearance";
import { colors } from "@/constants/colors";
import i18n, { translations } from "@/constants/i18n";
import { useLanguage } from "@/constants/LanguageContext";
import { useTheme } from "@/constants/useThemes";
import { optionKeys } from "@/utils/optionKeys";
import { UserSettings } from "@/data/datamanager";
import { useAccountData } from "@/data/AccountDataContext";
import { useUserData } from "@/data/UserDataContext";
import { Action, Field, Note, Page, Section } from "./SchoolControls";
import { Choice, Disclosure, OptionLine } from "./OptionList";
import { useAlert } from "./alert/AlertContext";
import { DeveloperEntry } from "./DeveloperOptions";
import SavedThemes from "./SavedThemes";
import { LauncherStatus } from "./LauncherIcons";

const t = (key: string) => i18n.t("profile.settings.appearance." + key);

function usePreferences() {
    const user = useUserData();
    const current = activeTheme(user.data.settings?.theme, user.data.themeGrant);
    const [saving, setSaving] = useState(false);
    const [failed, setFailed] = useState(false);
    const save = async (patch: Partial<UserSettings>) => {
        if (saving || user.loading) return;
        setSaving(true);
        setFailed(false);
        try {
            const switching = patch.theme !== undefined;
            if (switching && current === "rainbow") return false;
            const leaving = switching && current === "redgradient";
            const settings = { ...user.data.settings, ...patch };
            const saved = await user.save({
                ...user.data, settings,
                ...(leaving && { themeGrant: null, pendingThemeExit: user.data.themeGrant.id }),
            });
            if (saved && leaving) await user.load(true);
            setFailed(!saved);
            return Boolean(saved);
        } catch {
            setFailed(true);
            return false;
        } finally {
            setSaving(false);
        }
    };
    return { current, settings: user.data.settings as UserSettings, busy: saving || user.loading, save, failed };
}

export function LanguageSettings() {
    const { settings, busy, save, failed } = usePreferences();
    const { setAppLocale } = useLanguage();
    return (
        <Page title={i18n.t("profile.settings.language.stack.title")}>
            <Section title={i18n.t("profile.settings.language.header.text")} icon="language-outline">
                <View accessibilityRole="radiogroup">
                    {["system", ...Object.keys(translations)].map(value => (
                        <OptionLine key={value} checked={(settings.language || "system") === value} radio disabled={busy}
                            title={i18n.t(value === "system" ? "profile.settings.language.system.text" : "languages." + value)}
                            onPress={async () => {
                                if (await save({ language: value })) setAppLocale(value);
                            }} />
                    ))}
                </View>
                {failed && <Note alert>{i18n.t("commonActions.error")}</Note>}
            </Section>
        </Page>
    );
}

export default function AppearanceSettings() {
    const { current, settings, busy, save, failed } = usePreferences();
    const theme = useTheme();
    const { data: account } = useAccountData();
    const supportsPresets = !account.active || (account.xcenter && settings.savedThemes !== undefined);
    const alert = useAlert();
    const focused = useIsFocused();
    const [custom, setCustom] = useState<string>();
    const themes: Preference[] = [...publicThemes];
    const special = current === "exams" || current === "redgradient";
    if (special) themes.push(current);
    const choose = (value: Preference) => {
        if (value !== current && publicThemes.some(key => key === value)) void save({ theme: value });
    };
    const reveal = async () => {
        if (busy || (current !== "exams" && !await save({ theme: "exams" }))) return;
        // The easter egg only opens the local menu. Its version gesture and
        // server-side permissions are identical to the Settings entry.
        alert.show({
            title: "Interrogazioni programmate", message: t("exams.message"),
            children: (
                <View>
                    <Note strong>{i18n.t("developer.title")}</Note>
                    <DeveloperEntry onOpen={alert.hide} />
                </View>
            ),
        });
    };
    const saved = accentColor(settings.accent) || accents.blue;
    const valid = accentColor(custom ?? saved);
    const preview = palette(colors[theme.type], { accent: valid });

    if (current === "rainbow") return (
        <Page title={t("stack.title")}>
            <Section icon="color-palette-outline" title={t("header.text")}>
                <Note>{t("assigned")}</Note>
                <LauncherStatus />
            </Section>
        </Page>
    );
    return (
        <View style={{ flex: 1 }}>
            <Page title={t("stack.title")}>
                <Section>
                    <Choice value={current} title={t("header.text")} icon="contrast-outline"
                        options={themes.map(value => ({ value, title: t(value + ".text") }))}
                        change={choose} disabled={busy} />
                    {current === "redgradient" && <Note>{t("redExit")}</Note>}
                    {!special && <Disclosure title={t("accent")} icon="color-palette-outline"
                        detail={t(Object.entries(accents).find(([, hex]) => hex === saved)?.[0] || "custom")}>
                        <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
                            {Object.entries(accents).map(([name, value]) => (
                                <Pressable key={name} accessibilityRole="radio" accessibilityLabel={t(name)} {...optionKeys}
                                    aria-checked={saved === value} accessibilityState={{ checked: saved === value, disabled: busy }} disabled={busy}
                                    onPress={async () => { if (await save({ accent: value })) setCustom(undefined); }}
                                    style={({ pressed }) => ({
                                        minWidth: 48, minHeight: 48, justifyContent: "center", alignItems: "center",
                                        opacity: pressed ? 0.7 : 1,
                                    })}>
                                    <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: value,
                                        alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.disabled }}>
                                        {saved === value && <Ionicons accessible={false} name="checkmark" size={23} color="#fff" />}
                                    </View>
                                </Pressable>
                            ))}
                        </View>
                        <Field label={t("colorValue")} value={custom ?? saved} onChangeText={setCustom} maxLength={7}
                            autoCapitalize="none" autoCorrect={false} placeholder={accents.blue} />
                        {!valid ? <Note alert>{t("invalid")}</Note> : valid !== saved && <>
                            <Text style={{ color: preview.link, fontWeight: "600", fontSize: 16 }}>{t("preview")}</Text>
                            <Pressable accessibilityRole="button" disabled={busy}
                                onPress={async () => { if (await save({ accent: valid })) setCustom(undefined); }}
                                style={({ pressed }) => ({ minHeight: 48, borderRadius: 12, justifyContent: "center",
                                    backgroundColor: preview.primary, padding: 12, opacity: pressed ? 0.75 : 1 })}>
                                <Text style={{ color: "#fff", textAlign: "center", fontSize: 16 }}>{t("apply")}</Text>
                            </Pressable>
                        </>}
                    </Disclosure>}
                    {["system", "light", "dark"].includes(current) && (
                        <OptionLine checked={!!settings.tintBackground} title={t("tint")} icon="water-outline" disabled={busy}
                            onPress={() => save({ tintBackground: !settings.tintBackground })} />
                    )}
                    {!special && supportsPresets && (
                        <Disclosure title={i18n.t("savedThemes.title")} icon="bookmarks-outline">
                            <SavedThemes settings={settings} save={save} busy={busy} onApply={() => setCustom(undefined)} />
                        </Disclosure>
                    )}
                    <LauncherStatus />
                    {failed && <Note alert>{i18n.t("commonActions.error")}</Note>}
                </Section>
                {(current !== "system" || saved !== accents.blue || settings.tintBackground) && (
                    <Action label={t("restore")} icon="refresh-outline" disabled={busy} onPress={async () => {
                        if (await save({ theme: "system", accent: "", tintBackground: false })) setCustom(undefined);
                    }} />
                )}
            </Page>
            {focused && (
                <Pressable testID="appearance-corner" accessibilityRole="button"
                    accessibilityLabel="Interrogazioni programmate" disabled={busy} onPress={reveal}
                    style={{ position: "absolute", top: 0, left: 0, width: 30, height: 30 }} />
            )}
        </View>
    );
}
