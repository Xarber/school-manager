// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type ComponentProps } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@/components/Typography";
import { useTheme } from "@/constants/useThemes";
import i18n from "@/constants/i18n";
import { schoolAddress, type School } from "@/data/school";
import { Action, Field, Note, Section } from "./SchoolControls";
import Reveal from "./Reveal";

const t = (key: string) => i18n.t("school." + key);

type LinkProps = {
    icon: ComponentProps<typeof Ionicons>["name"];
    title: string;
    detail?: string;
    onPress: () => void;
};

function Link({ icon, title, detail, onPress }: LinkProps) {
    const theme = useTheme();
    const reduced = useReducedMotion();
    return (
        // The browser reads the two visible lines together. Adding a comma
        // changes the name used by voice control. Native readers pause here.
        <Pressable accessibilityRole="button" onPress={onPress}
            accessibilityLabel={Platform.OS === "web" ? undefined : detail ? title + ", " + detail : title}
            style={({ pressed }) => [styles.link, {
                backgroundColor: pressed ? theme.background : "transparent",
                transform: [{ scale: pressed && !reduced ? .985 : 1 }],
            }]}>
            <Ionicons aria-hidden accessible={false} color={theme.link} name={icon} size={23} />
            <View style={styles.label}>
                <Text style={[styles.name, { color: theme.text }]}>{title}</Text>
                {!!detail && <Text style={{ color: theme.type === "dark" ? "#bec6d4" : "#49546a", fontSize: 15 }}>{detail}</Text>}
            </View>
            <Ionicons aria-hidden accessible={false} color={theme.link} name="chevron-forward" size={18} />
        </Pressable>
    );
}

export function SchoolList({ schools, open }: { schools: School[]; open: (id: string) => void }) {
    const theme = useTheme();
    return (
        <View>
            {schools.map(({ id, name, city, domain, joined }, index) => (
                <View key={id}>
                    {index > 0 && <View style={[styles.line, { backgroundColor: theme.fieldBorder }]} />}
                    <Link title={name} detail={[city, domain].filter(Boolean).join(" · ")}
                        icon={joined ? "checkmark-circle" : "school-outline"} onPress={() => open(id)} />
                </View>
            ))}
        </View>
    );
}

type AddressProps = {
    email: string;
    domain?: string;
    busy?: boolean;
    error?: string;
    missing?: string;
    onChange: (email: string) => void;
    send: (address: string) => void;
};

// This field never looks up partial addresses. The user submits the full
// address once, either with the keyboard or with the visible action.
function SchoolAddressField({ title, email, domain, busy, error, missing, onChange, send }: AddressProps & { title: string }) {
    const theme = useTheme();
    // Let the native editor own the caret. A render during quick typing
    // must not push an earlier value back into the middle of the address.
    const [initialAddress] = useState(email);
    const [touched, setTouched] = useState(false);
    const valid = schoolAddress(email, domain);
    const invalid = touched && !!email.trim() && !valid;
    return (
        <Section icon="mail-outline" title={title}>
            <Field testID="school-address" label={t("address")} defaultValue={initialAddress} onChangeText={value => {
                setTouched(false);
                onChange(value);
            }}
                onBlur={() => setTouched(true)} placeholder={t("addressExample")}
                editable={!busy} maxLength={254} returnKeyType="send" onSubmitEditing={({ nativeEvent }) => {
                    // Return and the last character can arrive in one batch.
                    if (schoolAddress(nativeEvent.text, domain) && !missing && !busy) send(nativeEvent.text);
                    else setTouched(true);
                }}
                keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false} />
            {missing ? (
                <Reveal duration={150} style={[styles.warning, {
                    backgroundColor: theme.type === "dark" ? "#302514" : "#fff3d9",
                }]}>
                    <Ionicons aria-hidden accessible={false} name="alert-circle-outline" size={21}
                        color={theme.type === "dark" ? "#ffd386" : "#795000"} />
                    <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.message, {
                        color: theme.type === "dark" ? "#ffe8b9" : "#5c3a04",
                    }]}>{i18n.t("school.reported", { domain: missing })}</Text>
                </Reveal>
            ) : (
                <>
                    <Note>{domain ? i18n.t("school.explain", { domain }) : t("discover")}</Note>
                    {(invalid || !!error) && <Note alert>{error || t("invalidAddress")}</Note>}
                    <Action label={t("send")} icon="paper-plane-outline" primary busy={busy}
                        onPress={() => send(email)} disabled={!valid} />
                </>
            )}
        </Section>
    );
}

export type SchoolNavigation = {
    schools: School[];
    open: (id: string) => void;
    checkBadge: () => void;
    manage?: () => void;
};

export function SchoolEntry({ navigation, ...props }: AddressProps & { navigation?: SchoolNavigation }) {
    const theme = useTheme();
    if (!navigation) return <SchoolAddressField {...props} title={i18n.t("badge.title")} />;

    const { schools, open, checkBadge, manage } = navigation;
    // Older servers can still return their whole directory during a rollout.
    const mine = schools.filter(school => school.joined && !school.suspended)
        .sort((a, b) => a.name.localeCompare(b.name));
    return (
        <>
            {!!mine.length && (
                <Section title={t("mySchools")}>
                    <SchoolList schools={mine} open={open} />
                </Section>
            )}
            <SchoolAddressField {...props} title={mine.length ? t("addAnother") : i18n.t("badge.title")} />
            <View style={[styles.tools, { backgroundColor: theme.card }]}>
                <Link title={t("checkBadge")} icon="scan-outline" onPress={checkBadge} />
                {manage && (
                    <>
                        <View style={[styles.line, { backgroundColor: theme.fieldBorder }]} />
                        <Link title={t("manage")} icon="settings-outline" onPress={manage} />
                    </>
                )}
            </View>
        </>
    );
}

const styles = StyleSheet.create({
    warning: { flexDirection: "row", alignItems: "flex-start", gap: 9, padding: 12, borderRadius: 12 },
    message: { flex: 1, fontSize: 15, lineHeight: 21 },
    tools: { paddingHorizontal: 16, paddingVertical: 5, borderRadius: 16 },
    link: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50, paddingVertical: 11,
        marginHorizontal: -6, paddingHorizontal: 6, borderRadius: 11 },
    label: { flex: 1, minWidth: 0, gap: 4 },
    name: { fontSize: 17, fontWeight: "600", letterSpacing: -.2 },
    line: { marginLeft: 35, height: StyleSheet.hairlineWidth },
});
