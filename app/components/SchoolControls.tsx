import Loading from "@/components/Loading";
import { ComponentProps, ReactNode, useState } from "react";
import {
    Pressable, RefreshControl, ScrollView, StyleSheet, TextInputProps, View,
} from "react-native";
import { Text, TextInput } from "@/components/Typography";
import { router, Stack } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useReducedMotion } from "react-native-reanimated";
import Reveal from "./Reveal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/constants/useThemes";
import i18n from "@/constants/i18n";
import { useAccountData } from "@/data/AccountDataContext";

type Icon = ComponentProps<typeof Ionicons>["name"];
type Children = { children: ReactNode };

type PageProps = Children & {
    title: string;
    managed?: boolean;
    wide?: boolean;
    refresh?: { refreshing: boolean; reload: () => void };
};

export function Page({ title, children, managed, wide, refresh }: PageProps) {
    const account = useAccountData();
    const { bottom, left, right } = useSafeAreaInsets();
    const allowed = account.data.active && account.data.xcenter;
    return (
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
            refreshControl={refresh && <RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.reload} />}
            contentContainerStyle={{ paddingBottom: bottom + 32, paddingLeft: left, paddingRight: right }}>
            <Stack.Screen options={{ title }} />
            <View key={account.data.userid || "guest"} style={[styles.page, { maxWidth: wide ? 1120 : 740 }]}>
                {managed && !allowed ? (
                    account.loading ? <Loading /> : (
                        <Section title={i18n.t("commonActions.signInRequired")} icon="lock-closed-outline">
                            <Action label={i18n.t("commonActions.signIn")} icon="person-circle-outline"
                                primary onPress={() => router.push("/welcome/account/login")} />
                        </Section>
                    )
                ) : children}
            </View>
        </ScrollView>
    );
}

export function Section({ title, icon, children }: Children & { title?: string; icon?: Icon }) {
    const theme = useTheme();
    return (
        <View style={[styles.section, { backgroundColor: theme.card }]}>
            {!!title && (
                <View style={styles.row}>
                    {icon && <Ionicons aria-hidden accessible={false} name={icon} color={theme.text} size={22} />}
                    <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{title}</Text>
                </View>
            )}
            {children}
        </View>
    );
}

export function Row({ children }: Children) {
    return <View style={styles.row}>{children}</View>;
}

export function Note({ children, alert, strong }: Children & { alert?: boolean; strong?: boolean }) {
    const theme = useTheme();
    return (
        <Text selectable accessibilityRole={alert ? "alert" : undefined} accessibilityLiveRegion={alert ? "polite" : undefined}
            style={[styles.body, { color: theme.text, fontWeight: strong ? "600" : "400" }]}>
            {children}
        </Text>
    );
}

export function Field({ label, style, onFocus, onBlur, ...props }: TextInputProps & { label: string }) {
    const theme = useTheme();
    const [focused, setFocused] = useState(false);
    return (
        <View style={styles.field}>
            <Text style={{ color: theme.text, fontSize: 15, fontWeight: "500" }}>{label}</Text>
            <TextInput accessibilityLabel={label} placeholderTextColor={theme.type === "dark" ? "#b9c3d6" : "#596376"}
                onFocus={event => { setFocused(true); onFocus?.(event); }}
                onBlur={event => { setFocused(false); onBlur?.(event); }}
                style={[styles.input, {
                    color: theme.text, backgroundColor: theme.background, borderColor: focused ? theme.link : theme.fieldBorder,
                }, props.multiline && styles.multiline, style]} {...props} />
        </View>
    );
}

type ActionProps = {
    label: string;
    onPress: () => void;
    icon?: Icon;
    primary?: boolean;
    plain?: boolean;
    danger?: boolean;
    disabled?: boolean;
    selected?: boolean;
    busy?: boolean;
    iconOnly?: boolean;
};

export function Action({ label, onPress, icon, primary, plain, danger, disabled, selected, busy, iconOnly }: ActionProps) {
    const theme = useTheme();
    const reduced = useReducedMotion();
    const accent = theme.link;
    const warning = theme.type === "dark" ? "#ffb9b1" : "#98262a";
    const foreground = disabled ? theme.text : primary ? "#fff" : danger ? warning : selected || plain ? accent : theme.text;
    const backgroundColor = primary && !disabled ? (danger ? "#a42c32" : theme.primary) : theme.card;
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={label}
            accessibilityState={{ disabled: disabled || busy, busy, selected }} aria-pressed={selected} aria-busy={busy}
            disabled={disabled || busy} onPress={onPress} pressRetentionOffset={10}
            style={({ pressed }) => [styles.action, {
                backgroundColor: plain && !pressed ? "transparent" : backgroundColor,
                borderColor: selected ? accent : "transparent",
                opacity: pressed ? 0.75 : disabled ? 0.62 : 1,
                transform: [{ scale: pressed && !reduced ? 0.97 : 1 }],
            }]}>
            {busy ? <Loading size="small" color={foreground} /> : icon && (
                <Ionicons aria-hidden accessible={false} name={icon} size={20} color={foreground} />
            )}
            {(!iconOnly || !icon) && <Text style={[styles.actionText, { color: foreground }]}>{label}</Text>}
        </Pressable>
    );
}

type ConfirmProps = ActionProps & {
    prompt: string;
    beside?: { content: ReactNode; label: string };
    dismissReview?: () => void;
};

export function ConfirmAction({ prompt, beside, dismissReview, ...props }: ConfirmProps) {
    const [confirm, setConfirm] = useState(false);
    // Keep an inline action separate from the row's own touch target.
    // Confirmation replaces the row so the full prompt has room to wrap.
    if (!confirm && beside) {
        return (
            <Row>
                <View style={{ flex: 1, minWidth: 0 }}>{beside.content}</View>
                <Action {...props} iconOnly label={beside.label} onPress={() => setConfirm(true)} />
            </Row>
        );
    }
    if (!confirm) {
        const action = <Action {...props} onPress={() => setConfirm(true)} />;
        if (!dismissReview) return action;
        return (
            <Row>
                <Action label={i18n.t("commonActions.cancel")} disabled={props.busy} onPress={dismissReview} />
                {action}
            </Row>
        );
    }
    return (
        <Reveal style={styles.confirm} accessibilityLiveRegion="polite">
            <Note strong>{prompt}</Note>
            <Row>
                <Action label={i18n.t("commonActions.cancel")} disabled={props.busy} onPress={() => setConfirm(false)} />
                <Action {...props} primary onPress={() => { setConfirm(false); props.onPress(); }} />
            </Row>
        </Reveal>
    );
}

export function QueryStatus({ query }: { query: { loading: boolean; error?: string; reload: () => void } }) {
    if (query.loading) return <Loading />;
    if (!query.error) return null;
    return (
        <View style={{ gap: 8 }}>
            <Note alert>{query.error}</Note>
            <Action label={i18n.t("commonActions.retry")} onPress={query.reload} icon="refresh-outline" />
        </View>
    );
}

const styles = StyleSheet.create({
    page: { width: "100%", alignSelf: "center", padding: 16, gap: 16 },
    section: { padding: 16, gap: 12, borderRadius: 16 },
    row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
    title: { flexShrink: 1, fontSize: 19, fontWeight: "600", letterSpacing: -0.3 },
    body: { fontSize: 16, lineHeight: 23, flexShrink: 1 },
    field: { gap: 6, minWidth: 0 },
    input: { minHeight: 48, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 10, fontSize: 16, borderWidth: 1 },
    multiline: { minHeight: 96, textAlignVertical: "top" },
    action: {
        minHeight: 48, minWidth: 48, maxWidth: "100%", paddingVertical: 10, paddingHorizontal: 14, gap: 8,
        flexDirection: "row", alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderRadius: 12,
    },
    actionText: { flexShrink: 1, textAlign: "center", fontSize: 16, fontWeight: "600" },
    confirm: { gap: 10, width: "100%" },
});
