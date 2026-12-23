import { useEffect, useState } from "react";
import { AppState, Image, Platform, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { isExpoGo } from "@/data/datamanager";
import i18n from "@/constants/i18n";
import { useTheme } from "@/constants/useThemes";
import { Disclosure } from "./OptionList";
import { ConfirmAction, Note } from "./SchoolControls";

type Icons = typeof import("expo-alternate-app-icons");
const options = [
    { name: null, key: "defaultIcon", image: require("@/assets/icons/icon-default/icon-default-light.png") },
    { name: "IconExams", key: "exams", image: require("@/assets/icons/icon-exams/icon-exams-light.png") },
    { name: "IconRainbow", key: "rainbow", image: require("@/assets/icons/icon-rainbow/icon-rainbow-light.png") },
    { name: "IconRedgradient", key: "redgradient", image: require("@/assets/icons/icon-redgradient/icon-redgradient-light.png") },
];
const t = (key: string) => i18n.t("profile.settings.appearance." + key);

async function launcher() {
    if (isExpoGo || Platform.OS === "web") return;
    try {
        const icons: Icons = await import("expo-alternate-app-icons");
        if (!icons.supportsAlternateIcons) return;
        const icon = icons.getAppIconName();
        return { icons, current: icon === "IconDefault" ? null : icon };
    } catch {
        // A runtime without the native module can still change its theme.
        return;
    }
}

type Available = NonNullable<Awaited<ReturnType<typeof launcher>>>;
let pendingIcon: string | null | undefined;

export default function LauncherIcons() {
    const [available, setAvailable] = useState<Available>();
    useEffect(() => {
        let active = true;
        void launcher().then(value => {
            if (active && value) {
                if (value.current === pendingIcon) pendingIcon = undefined;
                setAvailable(value);
            }
        });
        return () => { active = false; };
    }, []);
    return available ? <IconPicker available={available} /> : null;
}

function IconPicker({ available }: { available: Available }) {
    const theme = useTheme();
    const [current, setCurrent] = useState(pendingIcon !== undefined ? pendingIcon : available.current);
    const [selected, setSelected] = useState(current);
    const [error, setError] = useState(false);
    const [busy, setBusy] = useState(false);
    const [changed, setChanged] = useState(pendingIcon !== undefined);

    // Android identifies the active icon by the launch Activity's alias.
    // After a switch the current Activity still has the old component name.
    const reopen = changed && Platform.OS === "android";
    const apply = async () => {
        if (busy || selected === undefined || reopen) return;
        setBusy(true);
        setError(false);
        try {
            if (AppState.currentState !== "active") throw new Error("Inactive");
            const applied = await available.icons.setAlternateAppIcon(selected);
            if (applied !== selected) throw new Error("Launcher rejected icon");
            if (Platform.OS === "android") pendingIcon = selected;
            setCurrent(selected);
            setChanged(true);
        } catch {
            setError(true);
        } finally {
            setBusy(false);
        }
    };
    return (
        <Disclosure title={t("appIcon")} icon="apps-outline">
            <Note>{t("iconDevice")}</Note>
            <View accessibilityRole="radiogroup">
                {options.map(option => {
                    const active = selected === option.name;
                    const label = t(option.key + ".text");
                    return (
                        <Pressable key={option.key} accessibilityRole="radio" accessibilityLabel={label}
                            accessibilityState={{ checked: active, disabled: busy || reopen }} disabled={busy || reopen}
                            onPress={() => setSelected(option.name)} style={({ pressed }) => ({
                                flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, opacity: pressed ? 0.7 : 1,
                            })}>
                            <Image source={option.image} style={{ width: 44, height: 44, borderRadius: 11 }} />
                            <Text style={{ flex: 1, color: theme.text, fontSize: 16 }}>{label}</Text>
                            {active && <Ionicons accessible={false} name="checkmark-circle" size={23} color={theme.link} />}
                        </Pressable>
                    );
                })}
            </View>
            {reopen && <Note>{t("reopen")}</Note>}
            {error && <Note alert>{t("iconError")}</Note>}
            {selected !== current && !reopen && (
                <ConfirmAction key={selected} prompt={t("iconPrompt")} label={t("setIcon")} onPress={apply} busy={busy} />
            )}
        </Disclosure>
    );
}
